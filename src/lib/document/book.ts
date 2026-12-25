"use client";

import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import type { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";
import type { FlowBook } from "./flow";
import { PageError, type AiMethod, type ImproverSource } from "./improver";
import type { BookFormat, DocElement, DocPage, ExtractionMethod, OutlineItem } from "./model";
import { pageToText } from "./model";
import { applyTidy, isTextual, tidyLines, type TidyBlock } from "./tidy";

type Supabase = ReturnType<typeof createClient>;
export type PageProgress = { stage: "reading" | "ocr"; fraction: number };
export type LoadedPage = DocPage & {
  /** OCR confidence, 0 to 100. */
  confidence?: number;
  /** The page's own text, shown while AI works on a better version. */
  improving?: boolean;
  /** The page has no text of its own and OCR found none. */
  empty?: boolean;
};

export const FORMAT_BY_EXTENSION: Record<string, BookFormat> = { pdf: "pdf", doc: "doc", docx: "docx", epub: "epub" };
/** Below this many characters a PDF page is treated as a scan. */
const SCAN_CHARS = 20;

// Shared by every open copy of a book, so two of them never ask for the same page.
const asking = new Map<string, Promise<void>>();

/** Opens any supported file. Used for uploads (to count pages) and for reading. */
export async function openDocument(format: BookFormat, file: Blob, docText?: () => Promise<string>): Promise<{ pdf?: PDFDocumentProxy; flow?: FlowBook; pageCount: number }> {
  if (format === "pdf") {
    const { openPdf } = await import("./pdf");
    const pdf = await openPdf(await file.arrayBuffer()).catch((err: Error) => {
      throw new Error(err.name === "PasswordException" ? "This PDF is password-protected. Remove the password, then upload it again." : "This PDF is damaged and can't be opened.");
    });
    return { pdf, pageCount: pdf.numPages };
  }
  const { readDocx, readEpub, readPlainText } = await import("./flow");
  const flow = format === "docx" ? await readDocx(await file.arrayBuffer()) : format === "epub" ? await readEpub(await file.arrayBuffer()) : readPlainText(await docText!());
  return { flow, pageCount: flow.pages.length };
}

export async function fetchDocText(path: string): Promise<string> {
  const res = await fetch("/api/document-text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "This .doc file couldn't be read.");
  return data.text;
}

async function ask<T>(url: string, body: unknown, busy: string): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw new PageError("You seem to be offline.", "offline");
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data as T;
  throw new PageError(data.code === "limit" ? "The free AI limit is used up for the moment." : data.code === "failed" || !data.error ? busy : data.error, data.code);
}

/** An open book: hands out structured pages, reading and caching each one once per method. */
export class BookDocument implements ImproverSource {
  readonly pageCount: number;
  outline: OutlineItem[] = [];
  private cache = new Map<string, Promise<LoadedPage>>();
  private native = new Map<number, Promise<{ elements: DocElement[]; charCount: number }>>();
  /** Pages AI has finished, by method and number. Null means none is saved. */
  private improved = new Map<string, Promise<LoadedPage | null>>();
  /** Pages already shown with their own text. They stay that way until `adopt`, so nothing changes mid-sentence. */
  private held = new Map<string, LoadedPage>();
  private listeners = new Set<(method: AiMethod, page: LoadedPage) => void>();

  private constructor(readonly book: Book, readonly pdf: PDFDocumentProxy | undefined, readonly flow: FlowBook | undefined, pageCount: number, private supabase: Supabase) {
    this.pageCount = pageCount;
    if (flow) this.outline = flow.outline;
  }

  /** `file` skips the download when the book was uploaded a moment ago. */
  static async open(book: Book, supabase: Supabase, file?: Blob): Promise<BookDocument> {
    const { data, error } = file ? { data: file, error: null } : await supabase.storage.from("books").download(book.storage_path);
    if (error || !data) throw new Error("The book file couldn't be downloaded. Check your connection and try again.");
    const { pdf, flow, pageCount } = await openDocument(book.format ?? "pdf", data, () => fetchDocText(book.storage_path));
    return new BookDocument(book, pdf, flow, pageCount, supabase);
  }

  get notices() {
    return this.flow?.notices ?? [];
  }

  async loadOutline(): Promise<OutlineItem[]> {
    if (this.pdf && !this.outline.length) this.outline = await (await import("./pdf")).readPdfOutline(this.pdf).catch(() => []);
    return this.outline;
  }

  page(n: number, method: ExtractionMethod, onProgress?: (p: PageProgress) => void): Promise<LoadedPage> {
    if (this.flow) return Promise.resolve(this.flow.pages[n - 1] ?? { pageNumber: n, elements: [], source: "native" });
    if (method !== "standard") return this.best(n, method, onProgress);
    const key = `${method}:${n}`;
    let job = this.cache.get(key);
    if (!job) {
      job = this.read(n, onProgress);
      this.cache.set(key, job);
      // Failures are retried next time instead of being remembered.
      job.catch(() => this.cache.delete(key));
    }
    return job;
  }

  /** Reads the page again from the original file, replacing the saved copy. */
  forget(n: number, method: ExtractionMethod) {
    this.cache.delete(`${method}:${n}`);
    this.held.delete(`${method}:${n}`);
  }

  /** The best version available now. AI's version arrives later, through `onImproved`. */
  private async best(n: number, method: AiMethod, onProgress?: (p: PageProgress) => void): Promise<LoadedPage> {
    const key = `${method}:${n}`;
    const ready = async () => this.held.get(key) ?? (await this.savedVersion(n, method));
    onProgress?.({ stage: "reading", fraction: 0 });
    const now = await ready();
    if (now) return now;
    const own = await this.page(n, "standard", onProgress);
    // Reading a scan takes a while, and AI may have finished first.
    const meanwhile = await ready();
    if (meanwhile) return meanwhile;
    const page = { ...own, improving: !!this.pdf };
    this.held.set(key, page);
    return page;
  }

  /** Lets a page change from its own text to AI's version. */
  adopt(n: number, method: ExtractionMethod) {
    this.held.delete(`${method}:${n}`);
  }

  onImproved(l: (method: AiMethod, page: LoadedPage) => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }

  /** AI's version of a page if there is one. Never asks for it. */
  savedVersion(n: number, method: AiMethod): Promise<LoadedPage | null> {
    const key = `${method}:${n}`;
    let job = this.improved.get(key);
    if (!job) {
      job = (method === "gemini" ? this.saved(n, "gemini") : this.savedEbook(n)).catch(() => null);
      this.improved.set(key, job);
    }
    return job;
  }

  private async saved(n: number, method: "standard" | "gemini"): Promise<LoadedPage | null> {
    const { data: row } = await this.supabase.from("page_text").select("elements, source").eq("book_id", this.book.id).eq("page_number", n).eq("method", method).maybeSingle();
    // Native text is re-read from the file: it is instant, and picks up reader improvements.
    return row?.elements?.length && row.source !== "native" ? { pageNumber: n, elements: row.elements, source: row.source } : null;
  }
  private async savedEbook(n: number): Promise<LoadedPage | null> {
    const { data: row } = await this.supabase.from("study_state").select("value").eq("scope", this.book.id).eq("key", `ebook:${n}`).maybeSingle();
    const page = row?.value as unknown as DocPage | undefined;
    return page?.elements?.length ? { pageNumber: n, elements: page.elements, source: page.source } : null;
  }

  // ── For the background worker ──────────────────────────────────────────────

  async finished(method: AiMethod): Promise<Set<number>> {
    if (method === "gemini") {
      const { data } = await this.supabase.from("page_text").select("page_number").eq("book_id", this.book.id).eq("method", "gemini");
      return new Set((data ?? []).map((r) => r.page_number));
    }
    const { data } = await this.supabase.from("study_state").select("key").eq("scope", this.book.id).like("key", "ebook:%");
    return new Set((data ?? []).map((r) => Number(r.key.slice(6))));
  }

  async readStandard(n: number): Promise<number> {
    const { elements } = await this.page(n, "standard");
    return elements.reduce((sum, e) => sum + (isTextual(e) ? e.text.length : 0), 0);
  }

  /** Gets AI's version of these pages, saves it and tells whoever is showing them. */
  async improve(pages: number[], method: AiMethod): Promise<void> {
    const id = (n: number) => `${this.book.id}:${method}:${n}`;
    // Another open copy may be on some of these already.
    await Promise.all(Array.from(new Set(pages.map((n) => asking.get(id(n))).filter(Boolean))).map((job) => job!.catch(() => {})));
    pages.forEach((n) => this.improved.delete(`${method}:${n}`));
    const missing: number[] = [];
    for (const n of pages) {
      const done = await this.savedVersion(n, method);
      if (done) this.tell(method, done);
      else missing.push(n);
    }
    if (!missing.length) return;
    const job = method === "gemini" ? this.readPictures(missing) : this.tidyText(missing);
    missing.forEach((n) => asking.set(id(n), job));
    await job.finally(() => missing.forEach((n) => asking.delete(id(n))));
  }
  private tell(method: AiMethod, page: LoadedPage) {
    this.improved.set(`${method}:${page.pageNumber}`, Promise.resolve(page));
    this.listeners.forEach((l) => l(method, page));
  }

  private async readPictures(pages: number[]) {
    for (const n of pages) {
      const { pageToJpeg } = await import("./pdf");
      const { elements } = await ask<{ elements: DocElement[] }>("/api/extract-page", { bookId: this.book.id, pageNumber: n, image: await pageToJpeg(this.pdf!, n) }, "AI is busy right now.");
      this.store(n, "gemini", "gemini", elements);
      this.tell("gemini", { pageNumber: n, elements, source: "gemini", empty: !elements.length });
    }
  }

  private async tidyText(pages: number[]) {
    const own = await Promise.all(pages.map((n) => this.page(n, "standard")));
    const asked = own.map((p) => ({ page: p.pageNumber, scanned: p.source === "ocr", elements: p.elements }));
    const { pages: changes } = await ask<{ pages: Record<number, TidyBlock[]> }>("/api/tidy", { bookId: this.book.id, pages: asked.map((p) => ({ page: p.page, lines: tidyLines(p) })) }, "AI is busy right now.");
    const done = own.map((p, i): LoadedPage => ({ ...p, elements: applyTidy(asked[i], changes[p.pageNumber] ?? []) }));
    const { error } = await this.supabase.from("study_state").upsert(
      done.map((p) => ({ user_id: this.book.user_id, scope: this.book.id, key: `ebook:${p.pageNumber}`, book_id: this.book.id, value: { pageNumber: p.pageNumber, source: p.source, elements: p.elements } as never, updated_at: new Date().toISOString() })),
      { onConflict: "user_id,scope,key" }
    );
    if (error) console.warn("[pages] not saved:", error.message);
    done.forEach((p) => this.tell("ebook", p));
  }

  private nativeText(n: number) {
    let job = this.native.get(n);
    if (!job) {
      job = import("./pdf").then(({ readPdfPage }) => readPdfPage(this.pdf!, n));
      this.native.set(n, job);
      job.catch(() => this.native.delete(n));
    }
    return job;
  }

  /** True when the page is a picture of text, with no text of its own. */
  async isScan(n: number): Promise<boolean> {
    return !!this.pdf && (await this.nativeText(n)).charCount < SCAN_CHARS;
  }

  private async read(n: number, onProgress?: (p: PageProgress) => void): Promise<LoadedPage> {
    onProgress?.({ stage: "reading", fraction: 0 });
    const { elements, charCount } = await this.nativeText(n);
    if (charCount >= SCAN_CHARS) {
      this.store(n, "standard", "native", elements);
      return { pageNumber: n, elements, source: "native" };
    }
    const saved = await this.saved(n, "standard");
    if (saved) return saved;
    onProgress?.({ stage: "ocr", fraction: 0 });
    const [{ ocrPage }, { renderPdfPage }] = await Promise.all([import("./ocr"), import("./pdf")]);
    const width = (await this.pdf!.getPage(n)).getViewport({ scale: 1 }).width;
    const result = await ocrPage(await renderPdfPage(this.pdf!, n, Math.min(4, 1800 / width)), n, (fraction) => onProgress?.({ stage: "ocr", fraction }));
    if (result.elements.length) this.store(n, "standard", "ocr", result.elements);
    return { pageNumber: n, elements: result.elements, source: "ocr", confidence: result.confidence, empty: !result.elements.length };
  }

  private store(n: number, method: "standard" | "gemini", source: DocPage["source"], elements: DocElement[]) {
    const content = pageToText(elements);
    void this.supabase
      .from("page_text")
      .upsert({ book_id: this.book.id, page_number: n, method, source, content, char_count: content.length, elements }, { onConflict: "book_id,page_number,method" })
      .then(({ error }) => error && console.warn("[pages] not cached:", error.message));
  }

  close() {

    this.flow?.dispose();
    void this.pdf?.destroy();
  }
}
