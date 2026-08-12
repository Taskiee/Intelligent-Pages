"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import { createClient } from "@/lib/supabase/client";
import {
  extractNativeText,
  renderPageToCanvas,
  canvasToBase64Png,
  MIN_MEANINGFUL_CHARS,
} from "@/lib/pdf/extractPageText";
import { ocrCanvas } from "@/lib/ocr/ocrPage";

export type ExtractionMode = "standard" | "gemini";
export type PageSource = "native" | "ocr" | "gemini";

export type PageTextState = {
  text: string | null;
  source: PageSource | null;
  status: "idle" | "extracting" | "ocr" | "ready" | "error";
  ocrProgress: number;
  error: string | null;
  /** Set when Gemini extraction was requested but fell back to the standard
   * pipeline for this page (no key configured, or the request failed). */
  geminiFallbackReason: string | null;
};

type Resolved = { text: string; source: PageSource };

const memoryCache = new Map<string, Resolved>();

function cacheKey(bookId: string, page: number, mode: ExtractionMode) {
  return `${bookId}:${page}:${mode}`;
}

async function extractViaGemini(
  pdf: PDFDocumentProxy,
  page: number,
  bookId: string
): Promise<{ text: string; fallbackReason: string | null }> {
  const canvas = await renderPageToCanvas(pdf, page, 2.5);
  const imageBase64 = canvasToBase64Png(canvas);

  const res = await fetch("/api/extract-page", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bookId, pageNumber: page, imageBase64 }),
  });
  const data = await res.json();

  if (data.configured && typeof data.text === "string" && data.text.trim().length > 0) {
    return { text: data.text.trim(), fallbackReason: null };
  }

  const reason =
    data.reason === "missing_key"
      ? "Gemini extraction is on, but GEMINI_API_KEY isn't set — used standard extraction for this page instead."
      : `Gemini extraction failed for this page (${data.message ?? "unknown error"}) — used standard extraction instead.`;
  return { text: "", fallbackReason: reason };
}

/**
 * Resolves a page's text via: in-memory cache -> Supabase cache (scoped to
 * the current extraction mode, so switching modes re-extracts rather than
 * serving a stale source) -> the selected extraction pipeline -> persist to
 * Supabase so the page is never reprocessed under that mode again.
 *
 * Two pipelines:
 *  - "standard" (default, free): PDF.js native text layer, falling back to
 *    client-side Tesseract OCR only when the native layer is too sparse.
 *  - "gemini" (opt-in, costs an API call per page): rasterizes the page and
 *    sends it to Gemini's vision input for a full transcription — usually
 *    much higher quality than OCR on scanned/stylized pages, at the cost of
 *    a network round trip per page.
 */
export function usePageText(
  bookId: string,
  pdf: PDFDocumentProxy | null,
  pageNumber: number,
  extractionMode: ExtractionMode = "standard"
) {
  const [state, setState] = useState<PageTextState>({
    text: null,
    source: null,
    status: "idle",
    ocrProgress: 0,
    error: null,
    geminiFallbackReason: null,
  });
  const supabase = createClient();
  const requestId = useRef(0);

  const resolvePage = useCallback(
    async (page: number, mode: ExtractionMode, opts?: { silent?: boolean }) => {
      if (!pdf) return null;
      const key = cacheKey(bookId, page, mode);
      const cached = memoryCache.get(key);
      if (cached) return { ...cached, fallbackReason: null as string | null };

      // A cached row only counts for the mode it was extracted under —
      // switching from Standard to Gemini (or back) re-extracts instead of
      // silently reusing a lower-quality cached pass.
      const wantSource: PageSource[] = mode === "gemini" ? ["gemini"] : ["native", "ocr"];
      const { data: row } = await supabase
        .from("page_text")
        .select("content, source")
        .eq("book_id", bookId)
        .eq("page_number", page)
        .in("source", wantSource)
        .maybeSingle();

      if (row) {
        const result = { text: row.content, source: row.source };
        memoryCache.set(key, result);
        return { ...result, fallbackReason: null as string | null };
      }

      if (mode === "gemini") {
        if (!opts?.silent) setState((s) => ({ ...s, status: "extracting" }));
        const { text: geminiText, fallbackReason } = await extractViaGemini(pdf, page, bookId);

        if (!fallbackReason) {
          await supabase.from("page_text").upsert(
            { book_id: bookId, page_number: page, content: geminiText, source: "gemini", char_count: geminiText.length },
            { onConflict: "book_id,page_number" }
          );
          const result: Resolved = { text: geminiText, source: "gemini" };
          memoryCache.set(key, result);
          return { ...result, fallbackReason: null as string | null };
        }
        // Fell back to standard extraction for this page — fall through.
        const standard = await resolveStandard(pdf, page, bookId, supabase, opts, setState);
        memoryCache.set(cacheKey(bookId, page, "standard"), standard);
        return { ...standard, fallbackReason };
      }

      const standard = await resolveStandard(pdf, page, bookId, supabase, opts, setState);
      memoryCache.set(key, standard);
      return { ...standard, fallbackReason: null as string | null };
    },
    [pdf, bookId, supabase]
  );

  useEffect(() => {
    if (!pdf) return;
    const myRequest = ++requestId.current;
    setState({ text: null, source: null, status: "extracting", ocrProgress: 0, error: null, geminiFallbackReason: null });

    resolvePage(pageNumber, extractionMode)
      .then((result) => {
        if (requestId.current !== myRequest || !result) return;
        setState({
          text: result.text,
          source: result.source,
          status: "ready",
          ocrProgress: 1,
          error: null,
          geminiFallbackReason: result.fallbackReason,
        });
      })
      .catch((err) => {
        if (requestId.current !== myRequest) return;
        setState({
          text: null,
          source: null,
          status: "error",
          ocrProgress: 0,
          error: err instanceof Error ? err.message : "Failed to extract page text",
          geminiFallbackReason: null,
        });
      });

    // Prefetch next page silently once this page resolves.
    if (pdf.numPages > pageNumber) {
      resolvePage(pageNumber + 1, extractionMode, { silent: true }).catch(() => {
        /* best-effort prefetch */
      });
    }
  }, [pdf, pageNumber, extractionMode, resolvePage]);

  return state;
}

async function resolveStandard(
  pdf: PDFDocumentProxy,
  page: number,
  bookId: string,
  supabase: ReturnType<typeof createClient>,
  opts: { silent?: boolean } | undefined,
  setState: React.Dispatch<React.SetStateAction<PageTextState>>
): Promise<Resolved> {
  if (!opts?.silent) setState((s) => ({ ...s, status: "extracting" }));
  const native = await extractNativeText(pdf, page);

  let text = native;
  let source: PageSource = "native";

  if (native.length < MIN_MEANINGFUL_CHARS) {
    if (!opts?.silent) setState((s) => ({ ...s, status: "ocr", ocrProgress: 0 }));
    const canvas = await renderPageToCanvas(pdf, page, 2);
    text = await ocrCanvas(canvas, (fraction) => setState((s) => (opts?.silent ? s : { ...s, ocrProgress: fraction })));
    source = "ocr";
  }

  await supabase.from("page_text").upsert(
    { book_id: bookId, page_number: page, content: text, source, char_count: text.length },
    { onConflict: "book_id,page_number" }
  );

  return { text, source };
}
