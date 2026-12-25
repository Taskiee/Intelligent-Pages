"use client";

import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import type { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";
import type { FlowBook } from "./flow";
import type { BookFormat, DocElement, DocPage, ExtractionMethod, OutlineItem } from "./model";
import { pageToText } from "./model";

type Supabase = ReturnType<typeof createClient>;
export type PageProgress = { stage: "reading" | "ocr" | "gemini"; fraction: number };
export type LoadedPage = DocPage & {
  /** OCR confidence, 0 to 100. */
  confidence?: number;
  /** Set when Gemini was asked for but standard extraction was used. */
  fallbackReason?: string;
  /** The file's own text, shown while Gemini works on a better version. */
  improving?: boolean;
  /** The page has no text of its own and OCR found none. */
  empty?: boolean;
};

export const FORMAT_BY_EXTENSION: Record<string, BookFormat> = { pdf: "pdf", doc: "doc", docx: "docx", epub: "epub" };
/** Below this many characters a PDF page is treated as a scan. */
const SCAN_CHARS = 20;

/** After Gemini fails on a page, how long before it is asked again without being told to. */
const REST_MS = 3 * 60_000;
type Failure = { at: number; reason: string };
// Shared by every open copy of a book, so the reader joins work that the upload screen started.
const asking = new Map<string, Promise<LoadedPage>>();
const failures = new Map<string, Failure>();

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

/** An open book: hands out structured pages, reading and caching each one once per method. */
export class BookDocument {
  readonly pageCount: number;
  outline: OutlineItem[] = [];
  private cache = new Map<string, Promise<LoadedPage>>();
  private native = new Map<number, Promise<{ elements: DocElement[]; charCount: number }>>();
  /** Gemini's finished pages. Null means none is saved. */
  private gemini = new Map<number, Promise<LoadedPage | null>>();
  /** Pages already shown with the file's own text. They stay that way until `adopt`, so nothing changes mid-sentence. */
  private held = new Map<number, LoadedPage>();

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
    if (method === "gemini") return this.best(n, onProgress);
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
    this.held.delete(n);
    failures.delete(this.key(n));
  }

  private key = (n: number) => `${this.book.id}:${n}`;

  /** The best version available now. Only a scan, which has no text of its own, waits for Gemini. */
  private async best(n: number, onProgress?: (p: PageProgress) => void): Promise<LoadedPage> {
    const held = this.held.get(n);
    if (held) return held;
    onProgress?.({ stage: "reading", fraction: 0 });
    const saved = await this.savedGemini(n);
    if (saved) return saved;
    if (!(await this.isScan(n))) {
      const page = { ...(await this.page(n, "standard")), improving: true };
      this.held.set(n, page);
      return page;
    }
    onProgress?.({ stage: "gemini", fraction: 0 });
    try {
      return await this.upgrade(n);
    } catch (err) {
      return { ...(await this.page(n, "standard", onProgress)), fallbackReason: (err as Error).message };
    }
  }

  /** Gemini's version of a page, asking for it if there isn't one. A page it just failed on is left alone for a while. */
  async upgrade(n: number): Promise<LoadedPage> {
    const saved = await this.savedGemini(n);
    if (saved) return saved;
    const key = this.key(n);
    const failed = failures.get(key);
    if (failed && Date.now() - failed.at < REST_MS) throw new Error(failed.reason);
    let job = asking.get(key);
    if (!job) {
      job = this.askGemini(n)
        .then(
          (elements): LoadedPage => {
            this.store(n, "gemini", "gemini", elements);
            // It's answering again, so pages it missed are worth another try.
            Array.from(failures.keys()).filter((k) => k.startsWith(`${this.book.id}:`)).forEach((k) => failures.delete(k));
            return { pageNumber: n, elements, source: "gemini", empty: !elements.length };
          },
          (err) => {
            const reason = err instanceof Error ? err.message : "Gemini couldn't read this page.";
            failures.set(key, { at: Date.now(), reason });
            throw new Error(reason);
          }
        )
        .finally(() => asking.delete(key));
      asking.set(key, job);
    }
    const page = await job;
    this.gemini.set(n, Promise.resolve(page));
    return page;
  }

  /** Lets a page change from the file's own text to Gemini's version. */
  adopt(n: number) {
    this.held.delete(n);
  }

  /** False while Gemini is struggling, so reading ahead doesn't spend the daily allowance on failures. */
  geminiIsWell() {
    return !Array.from(failures).some(([k, f]) => k.startsWith(`${this.book.id}:`) && Date.now() - f.at < REST_MS);
  }

  private savedGemini(n: number): Promise<LoadedPage | null> {
    let job = this.gemini.get(n);
    if (!job) {
      job = this.saved(n, "gemini").catch(() => null);
      this.gemini.set(n, job);
    }
    return job;
  }

  private async saved(n: number, method: ExtractionMethod): Promise<LoadedPage | null> {
    const { data: row } = await this.supabase.from("page_text").select("elements, source").eq("book_id", this.book.id).eq("page_number", n).eq("method", method).maybeSingle();
    // Native text is re-read from the file: it is instant, and picks up reader improvements.
    return row?.elements?.length && row.source !== "native" ? { pageNumber: n, elements: row.elements, source: row.source } : null;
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

  private async askGemini(n: number): Promise<DocElement[]> {
    const { pageToJpeg } = await import("./pdf");
    const res = await fetch("/api/extract-page", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookId: this.book.id, pageNumber: n, image: await pageToJpeg(this.pdf!, n) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.code !== "failed" && data.error) || "Gemini is busy and couldn't read this page just now.");
    return data.elements;
  }

  private store(n: number, method: ExtractionMethod, source: DocPage["source"], elements: DocElement[]) {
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
