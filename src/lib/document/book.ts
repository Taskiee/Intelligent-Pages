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
  /** The page has no text of its own and OCR found none. */
  empty?: boolean;
};

export const FORMAT_BY_EXTENSION: Record<string, BookFormat> = { pdf: "pdf", doc: "doc", docx: "docx", epub: "epub" };
/** Below this many characters a PDF page is treated as a scan. */
const SCAN_CHARS = 20;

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
    const key = `${method}:${n}`;
    let job = this.cache.get(key);
    if (!job) {
      job = this.read(n, method, onProgress);
      this.cache.set(key, job);
      // Failures and fallbacks are retried next time instead of being remembered.
      job.then((p) => p.fallbackReason && this.cache.delete(key), () => this.cache.delete(key));
    }
    return job;
  }

  /** Reads the page again from the original file, replacing the saved copy. */
  forget(n: number, method: ExtractionMethod) {
    this.cache.delete(`${method}:${n}`);
  }

  private async read(n: number, method: ExtractionMethod, onProgress?: (p: PageProgress) => void): Promise<LoadedPage> {
    onProgress?.({ stage: "reading", fraction: 0 });
    const { data: row } = await this.supabase.from("page_text").select("elements, source").eq("book_id", this.book.id).eq("page_number", n).eq("method", method).maybeSingle();
    // Native text is re-read from the file: it is instant, and picks up reader improvements.
    if (row?.elements?.length && row.source !== "native") return { pageNumber: n, elements: row.elements, source: row.source };

    if (method === "gemini") {
      onProgress?.({ stage: "gemini", fraction: 0 });
      try {
        const elements = await this.askGemini(n);
        this.store(n, "gemini", "gemini", elements);
        return { pageNumber: n, elements, source: "gemini", empty: !elements.length };
      } catch (err) {
        const standard = await this.page(n, "standard", onProgress);
        return { ...standard, fallbackReason: err instanceof Error ? err.message : "Gemini couldn't read this page." };
      }
    }

    const { readPdfPage, renderPdfPage } = await import("./pdf");
    const { elements, charCount } = await readPdfPage(this.pdf!, n);
    if (charCount >= SCAN_CHARS) {
      this.store(n, "standard", "native", elements);
      return { pageNumber: n, elements, source: "native" };
    }
    onProgress?.({ stage: "ocr", fraction: 0 });
    const { ocrPage } = await import("./ocr");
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
    if (!res.ok) throw new Error(data.error ?? "Gemini couldn't read this page.");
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
