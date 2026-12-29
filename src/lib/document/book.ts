"use client";

import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import type { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";
import type { FlowBook } from "./flow";
import { PageError, type AiMethod, type ImproverSource } from "./improver";
import type { BookFormat, DocElement, DocPage, ExtractionMethod, OutlineItem } from "./model";
import type { Lang } from "@/lib/narration/language";
import { keepBook, keepText, keptBook, keptText } from "@/lib/offline";
import { pageToText } from "./model";
import { asked, unsaved } from "./pending";
import { cleanText, type PageText } from "./search";
import { applyTidy, isTextual, tidyLines, type TidyBlock } from "./tidy";

type Supabase = ReturnType<typeof createClient>;
export type PageProgress = { stage: "reading" | "ocr"; fraction: number };
export type LoadedPage = DocPage & {
  /** OCR confidence, 0 to 100. */
  confidence?: number;
  /** The page's own text, shown while AI works on a better version. */
  improving?: boolean;
  /** Which version this is. Missing means the page's own text. */
  version?: ExtractionMethod;
  /** The reader asked for it again. */
  redone?: boolean;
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
  /** The language scanned pages are read in. */
  lang: Lang = "en";
  outline: OutlineItem[] = [];
  private cache = new Map<string, Promise<LoadedPage>>();
  private native = new Map<number, Promise<{ elements: DocElement[]; charCount: number; damaged: boolean }>>();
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
    // A copy on this device opens at once, and without a connection.
    const kept = file ?? (await keptBook(book.storage_path));
    const { data, error } = kept ? { data: kept, error: null } : await supabase.storage.from("books").download(book.storage_path);
    if (data && !file) void keepBook(book.storage_path, data);
    if (error || !data) throw new Error(typeof navigator !== "undefined" && !navigator.onLine ? "You're offline, and this book isn't saved on this device yet. Open it once while you're connected." : "The book file couldn't be downloaded. Check your connection and try again.");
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
    const ready = async () => this.held.get(key) ?? (await this.latest(n, method));
    onProgress?.({ stage: "reading", fraction: 0 });
    const now = await ready();
    if (now) return this.hold(key, now);
    const own = await this.page(n, "standard", onProgress);
    // Reading a scan takes a while, and AI may have finished first.
    const meanwhile = await ready();
    if (meanwhile) return this.hold(key, meanwhile);
    return this.hold(key, { ...own, version: "standard", improving: !!this.pdf });
  }
  /** A version that may still be bettered stays put once shown. */
  private hold(key: string, page: LoadedPage) {
    if (page.improving) this.held.set(key, page);
    return page;
  }
  /** The best finished version for a method: Gemini's, or the Ebook one while Gemini's isn't there. */
  async latest(n: number, method: AiMethod): Promise<LoadedPage | null> {
    const own = await this.savedVersion(n, method);
    if (own) return { ...own, version: method };
    const ebook = method === "gemini" ? await this.savedVersion(n, "ebook") : null;
    return ebook && { ...ebook, version: "ebook", improving: true };
  }
  /** On coming back to a method, every page starts from its best version again. */
  release(method: ExtractionMethod) {
    Array.from(this.held.keys()).filter((k) => k.startsWith(`${method}:`)).forEach((k) => this.held.delete(k));
  }

  /** Lets a page change from its own text to AI's version. */
  adopt(n: number, method: ExtractionMethod) {
    this.held.delete(`${method}:${n}`);
  }

  private langChosen = false;
  /** Reads scanned pages in another language from now on. Null is automatic: English, or Hindi where the page shows it. */
  setLang(choice: Lang | null): boolean {
    this.langChosen = choice !== null;
    const lang = choice ?? "en";
    if (lang === this.lang) return false;
    this.lang = lang;
    this.cache.clear();
    this.held.clear();
    Array.from(this.improved.keys()).filter((k) => k.startsWith("ebook:")).forEach((k) => this.improved.delete(k));
    this.texts = null;
    return true;
  }
  /** Whether saved scanned text was read in the right language. */
  private rightLang = (elements: DocElement[] | undefined, source: string) => this.langFits(elements?.find((e) => e.lang)?.lang, source);
  private langFits = (read: string | null | undefined, source: string) => source !== "ocr" || (read ?? "en") === this.lang || (!this.langChosen && read === "hi");

  // ── The whole book, for search and questions ───────────────────────────────

  private texts: Promise<{ pages: PageText[]; unread: number }> | null = null;
  private textsAt = 0;
  /** Every page's words. Scanned pages count once they've been read; `unread` says how many haven't. */
  allText(onProgress?: (done: number) => void): Promise<{ pages: PageText[]; unread: number }> {
    // Scans are read while the book is open, so an old answer may be missing some.
    if (this.texts && Date.now() - this.textsAt > 15_000) {
      const old = this.texts;
      this.texts = old.then((t) => (t.unread ? this.gather(onProgress) : t));
      this.textsAt = Date.now();
    }
    if (!this.texts) {
      this.textsAt = Date.now();
      this.texts = this.gather(onProgress);
      this.texts.catch(() => (this.texts = null));
    }
    return this.texts;
  }
  private printed = new Map<number, string>();
  private async gather(onProgress?: (done: number) => void) {
    if (this.flow) return { pages: this.flow.pages.map((p) => ({ page: p.pageNumber, text: cleanText(pageToText(p.elements)) })), unread: 0 };
    const scans: number[] = [];
    const { readPdfText } = await import("./pdf");
    for (let n = 1; n <= this.pageCount; n++) {
      if (!this.printed.has(n)) this.printed.set(n, await readPdfText(this.pdf!, n).catch(() => ""));
      if (this.printed.get(n)!.replace(/\s/g, "").length < SCAN_CHARS) scans.push(n);
      if (n % 5 === 0) onProgress?.(n);
    }
    const found = new Map<number, string>();
    if (scans.length) {
      const { data } = await this.supabase.from("page_text").select("page_number, content, method").eq("book_id", this.book.id).neq("source", "native");
      data?.forEach((r) => (r.method === "gemini" || !found.has(r.page_number)) && r.content.trim() && found.set(r.page_number, r.content));
      // Read a moment ago and not saved, for example without a connection.
      for (const n of scans) {
        const now = !found.has(n) && this.cache.has(`standard:${n}`) ? await Promise.race([this.cache.get(`standard:${n}`)!.catch(() => null), Promise.resolve(null)]) : null;
        if (now) found.set(n, pageToText(now.elements));
      }
    }
    const pages = Array.from({ length: this.pageCount }, (_, i) => ({ page: i + 1, text: cleanText(found.get(i + 1) ?? this.printed.get(i + 1) ?? "") }));
    return { pages, unread: scans.filter((n) => !found.has(n)).length };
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

  /** A page AI finished here that the account doesn't have yet. */
  private async waiting(n: number, method: AiMethod): Promise<DocPage | null> {
    return unsaved.has(this.book.id, `${method}:${n}`) ? keptText<DocPage>(`${this.book.id}/${method}/${n}`) : null;
  }
  private async saved(n: number, method: "standard" | "gemini"): Promise<LoadedPage | null> {
    const own = method === "gemini" ? await this.waiting(n, method) : null;
    if (own?.elements.length) return { pageNumber: n, elements: own.elements, source: own.source };
    const { data, error } = await this.supabase.from("page_text").select("elements, source").eq("book_id", this.book.id).eq("page_number", n).eq("method", method).maybeSingle();
    const row = await this.orKept(n, method, data, error);
    // Native text is re-read from the file: it is instant, and picks up reader improvements.
    return row?.elements?.length && row.source !== "native" && this.rightLang(row.elements, row.source) ? { pageNumber: n, elements: row.elements, source: row.source } : null;
  }
  private async savedEbook(n: number): Promise<LoadedPage | null> {
    const own = await this.waiting(n, "ebook");
    if (own?.elements.length && this.rightLang(own.elements, own.source)) return { pageNumber: n, elements: own.elements, source: own.source };
    const { data, error } = await this.supabase.from("study_state").select("value").eq("scope", this.book.id).eq("key", `ebook:${n}`).maybeSingle();
    const page = await this.orKept(n, "ebook", data?.value as unknown as DocPage | null, error);
    return page?.elements?.length && this.rightLang(page.elements, page.source) ? { pageNumber: n, elements: page.elements, source: page.source } : null;
  }

  /** The saved row, or this device's copy of it when the account can't be reached. */
  private async orKept<T extends { source: string }>(n: number, method: ExtractionMethod, row: T | null, error: unknown): Promise<T | null> {
    const key = `${this.book.id}/${method}/${n}`;
    if (error) return keptText<T>(key);
    if (row && row.source !== "native") void keepText(key, row);
    return row;
  }

  // ── For the background worker ──────────────────────────────────────────────

  async finished(method: AiMethod): Promise<Set<number>> {
    const done = await this.inAccount(method);
    // Pages kept here count too, and are sent again now.
    for (const id of unsaved.list(this.book.id)) {
      const [m, n] = [id.split(":")[0], Number(id.split(":")[1])];
      if (m === method && (await this.savedVersion(n, method))) done.add(n);
    }
    void this.sendUnsaved();
    if (method === "gemini") asked.tidy(this.book.id, (id) => done.has(Number(id.split(":")[1])));
    return done;
  }
  private async inAccount(method: AiMethod): Promise<Set<number>> {
    if (method === "gemini") {
      const { data } = await this.supabase.from("page_text").select("page_number").eq("book_id", this.book.id).eq("method", "gemini");
      return new Set((data ?? []).map((r) => r.page_number));
    }
    const { data } = await this.supabase.from("study_state").select("key, source:value->>source, lang:value->>lang" as string).eq("scope", this.book.id).like("key", "ebook:%");
    return new Set(((data ?? []) as unknown as { key: string; source: string; lang: string | null }[]).filter((r) => this.langFits(r.lang, r.source)).map((r) => Number(r.key.slice(6))));
  }

  async readStandard(n: number): Promise<number> {
    const { elements } = await this.page(n, "standard");
    return elements.reduce((sum, e) => sum + (isTextual(e) ? e.text.length : 0), 0);
  }

  /** Gets AI's version of these pages, saves it and tells whoever is showing them. */
  async improve(pages: number[], method: AiMethod, spare = false): Promise<void> {
    const id = (n: number) => `${this.book.id}:${method}:${n}`;
    // Another open copy may be on some of these already. The rest are claimed before anything waits.
    const others = pages.filter((n) => asking.has(id(n)));
    const mine = pages.filter((n) => !asking.has(id(n)));
    const theirs = Array.from(new Set(others.map((n) => asking.get(id(n))!)));
    const job = this.fetchPages(mine, method, spare);
    mine.forEach((n) => asking.set(id(n), job));
    try {
      await job;
    } finally {
      mine.forEach((n) => asking.get(id(n)) === job && asking.delete(id(n)));
    }
    if (!others.length) return;
    await Promise.all(theirs.map((j) => j.catch(() => {})));
    // They're saved by now, unless the other copy failed.
    await this.improve(others, method, spare);
  }
  private async fetchPages(pages: number[], method: AiMethod, spare: boolean) {
    const missing: number[] = [];
    for (const n of pages) {
      this.improved.delete(`${method}:${n}`);
      const done = (await this.savedVersion(n, method)) ?? (method === "gemini" ? await this.stillComing(n) : null);
      if (done) this.tell(method, done);
      else missing.push(n);
    }
    if (missing.length) await (method === "gemini" ? this.readPictures(missing) : this.tidyText(missing, spare));
  }
  /** The server finishes a page even after the book is closed, so it's given time before asking again. */
  private async stillComing(n: number): Promise<LoadedPage | null> {
    while (!this.closed && asked.left(this.book.id, `gemini:${n}`) > 0) {
      await new Promise((r) => setTimeout(r, 2500));
      this.improved.delete(`gemini:${n}`);
      const done = await this.savedVersion(n, "gemini");
      // A page with nothing on it is saved too, but has no version to show.
      const blank = !done && (await this.inAccount("gemini")).has(n);
      if (done || blank) asked.remove(this.book.id, `gemini:${n}`);
      if (done) return done;
      if (blank) return { pageNumber: n, elements: [], source: "gemini", empty: true };
    }
    if (this.closed) throw new PageError("This book was closed.", "closed");
    return null;
  }
  private tell(method: AiMethod, page: LoadedPage, redone = false) {
    this.improved.set(`${method}:${page.pageNumber}`, Promise.resolve(page));
    this.listeners.forEach((l) => l(method, { ...page, version: method, ...(redone ? { redone } : {}) }));
  }

  private async readPictures(pages: number[]) {
    for (const n of pages) {
      try {
        await this.readPicture(n, false);
      } catch (err) {
        if ((err as PageError).code === "blocked") this.rememberBlocked(n, true);
        throw err;
      }
    }
  }
  private async readPicture(n: number, redo: boolean) {
    const { pageToJpeg } = await import("./pdf");
    const image = await pageToJpeg(this.pdf!, n);
    if (this.closed) throw new PageError("This book was closed.", "closed");
    asked.add(this.book.id, `gemini:${n}`);
    // The mark stays if the reader leaves or the connection drops, because the server carries on.
    const { elements, saved } = await ask<{ elements: DocElement[]; saved?: boolean }>("/api/extract-page", { bookId: this.book.id, pageNumber: n, image, ...(redo ? { redo } : {}) }, "Gemini is busy right now.").catch((err: PageError) => {
      if (err.code !== "offline") asked.remove(this.book.id, `gemini:${n}`);
      throw err;
    });
    asked.remove(this.book.id, `gemini:${n}`);
    // An empty answer never replaces a page that has words.
    if (redo && !elements.length) throw new PageError("Gemini found nothing on this page.", "blocked");
    await this.keepAi(n, "gemini", { pageNumber: n, source: "gemini", elements }, saved === true);
    this.rememberBlocked(n, false);
    this.tell("gemini", { pageNumber: n, elements, source: "gemini", empty: !elements.length }, redo);
  }
  /** Has Gemini read one page again. The saved version stays until the new one arrives. */
  redo(n: number) {
    return this.readPicture(n, true);
  }

  /** Pages Gemini won't copy, remembered on this device so they aren't asked for on every visit. */
  blocked(): number[] {
    try {
      const list = JSON.parse(localStorage.getItem(`gemini-refused:${this.book.id}`) ?? "[]");
      return Array.isArray(list) ? list.filter(Number.isInteger) : [];
    } catch {
      return [];
    }
  }
  private rememberBlocked(n: number, on: boolean) {
    const now = this.blocked();
    if (now.includes(n) === on) return;
    try {
      localStorage.setItem(`gemini-refused:${this.book.id}`, JSON.stringify(on ? [...now, n] : now.filter((x) => x !== n)));
    } catch {
      // Storage is off, so it's asked again next time.
    }
  }

  private async tidyText(pages: number[], spare: boolean) {
    const own = await Promise.all(pages.map((n) => this.page(n, "standard")));
    const asked = own.map((p) => ({ page: p.pageNumber, scanned: p.source === "ocr", elements: p.elements }));
    const { pages: changes } = await ask<{ pages: Record<number, TidyBlock[]> }>("/api/tidy", { bookId: this.book.id, pages: asked.map((p) => ({ page: p.page, lines: tidyLines(p) })), ...(spare ? { spare } : {}) }, "AI is busy right now.");
    const done = own.map((p, i): LoadedPage => ({ ...p, elements: applyTidy(asked[i], changes[p.pageNumber] ?? []) }));
    await Promise.all(done.map((p) => this.keepAi(p.pageNumber, "ebook", { pageNumber: p.pageNumber, source: p.source, elements: p.elements }, false)));
    done.forEach((p) => this.tell("ebook", p));
  }

  /** Keeps AI's version on this device first, then in the account. If that fails, it's sent again later. */
  private async keepAi(n: number, method: AiMethod, page: DocPage, inAccount: boolean) {
    const id = `${method}:${n}`;
    await keepText(`${this.book.id}/${method}/${n}`, page);
    if (inAccount || (await this.send(n, method, page))) return unsaved.remove(this.book.id, id);
    unsaved.add(this.book.id, id);
    this.sendLater();
  }
  private async send(n: number, method: AiMethod, page: DocPage): Promise<boolean> {
    const at = new Date().toISOString();
    const lang = page.source === "ocr" ? page.elements.find((e) => e.lang)?.lang : undefined;
    const content = pageToText(page.elements);
    const { error } = method === "gemini"
      ? await this.supabase.from("page_text").upsert({ book_id: this.book.id, page_number: n, method, source: page.source, content, char_count: content.length, elements: page.elements }, { onConflict: "book_id,page_number,method" })
      : await this.supabase.from("study_state").upsert({ user_id: this.book.user_id, scope: this.book.id, key: `ebook:${n}`, book_id: this.book.id, value: { ...page, ...(lang ? { lang } : {}) } as never, updated_at: at }, { onConflict: "user_id,scope,key" });
    if (error) console.warn("[pages] not saved yet:", error.message);
    return !error;
  }
  private closed = false;
  private sending: Promise<void> | null = null;
  private resend: ReturnType<typeof setTimeout> | null = null;
  private sendLater() {
    if (this.closed || this.resend) return;
    this.resend = setTimeout(() => ((this.resend = null), void this.sendUnsaved()), 20_000);
  }
  /** Sends pages the account missed, for example while the connection was down. */
  private sendUnsaved(): Promise<void> {
    return (this.sending ??= (async () => {
      for (const id of unsaved.list(this.book.id)) {
        const [method, n] = [id.split(":")[0] as AiMethod, Number(id.split(":")[1])];
        const page = await keptText<DocPage>(`${this.book.id}/${method}/${n}`);
        // Its copy is gone, so there's nothing left to send.
        if (!page || (await this.send(n, method, page))) unsaved.remove(this.book.id, id);
        else return this.sendLater();
      }
    })().finally(() => (this.sending = null)));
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
    const { elements, charCount, damaged } = await this.nativeText(n);
    if (charCount >= SCAN_CHARS) {
      this.store(n, "standard", "native", elements);
      return { pageNumber: n, elements, source: "native" };
    }
    const saved = await this.saved(n, "standard");
    if (saved) return saved;
    onProgress?.({ stage: "ocr", fraction: 0 });
    const [{ ocrPage }, { renderPdfPage }] = await Promise.all([import("./ocr"), import("./pdf")]);
    const width = (await this.pdf!.getPage(n)).getViewport({ scale: 1 }).width;
    const result = await ocrPage(await renderPdfPage(this.pdf!, n, Math.min(4, 1800 / width)), n, (fraction) => onProgress?.({ stage: "ocr", fraction }), damaged && !this.langChosen ? "hi" : this.lang);
    if (result.elements.length) this.store(n, "standard", "ocr", result.elements);
    return { pageNumber: n, elements: result.elements, source: "ocr", confidence: result.confidence, empty: !result.elements.length };
  }

  private store(n: number, method: "standard", source: DocPage["source"], elements: DocElement[]) {
    const content = pageToText(elements);
    if (source !== "native") void keepText(`${this.book.id}/${method}/${n}`, { source, elements });
    void this.supabase
      .from("page_text")
      .upsert({ book_id: this.book.id, page_number: n, method, source, content, char_count: content.length, elements }, { onConflict: "book_id,page_number,method" })
      .then(({ error }) => error && console.warn("[pages] not cached:", error.message));
  }

  close() {
    this.closed = true;
    if (this.resend) clearTimeout(this.resend);
    this.flow?.dispose();
    void this.pdf?.destroy();
  }
}
