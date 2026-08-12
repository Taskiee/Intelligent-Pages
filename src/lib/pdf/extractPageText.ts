import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy, TextItem } from "pdfjs-dist/types/src/display/api";
import { ensurePdfWorker } from "./pdfWorker";

export const MIN_MEANINGFUL_CHARS = 20;

/**
 * Extracts text from a single page, preserving paragraph structure.
 * PDF.js text items carry `hasEOL` for items that end a line in the
 * original layout; we use runs of short/EOL-terminated lines to rebuild
 * paragraph breaks instead of flattening everything to one line, since
 * downstream note-capture depends on real paragraph boundaries.
 */
export async function extractNativeText(pdf: PDFDocumentProxy, pageNumber: number) {
  const page = await pdf.getPage(pageNumber);
  const textContent = await page.getTextContent();

  let content = "";
  let lineBuffer = "";

  for (const raw of textContent.items) {
    const item = raw as TextItem;
    if (!("str" in item)) continue;
    lineBuffer += item.str;

    if (item.hasEOL) {
      const trimmed = lineBuffer.trim();
      // A short line (or one ending in sentence punctuation) reads as a
      // paragraph end in most book layouts; otherwise treat the EOL as a
      // soft wrap and keep joining with a space.
      const looksLikeParagraphEnd = /[.!?:"')]\s*$/.test(trimmed) || trimmed.length < 60;
      content += trimmed + (looksLikeParagraphEnd ? "\n\n" : " ");
      lineBuffer = "";
    } else {
      lineBuffer += " ";
    }
  }
  if (lineBuffer.trim()) content += lineBuffer.trim();

  return content.replace(/\n{3,}/g, "\n\n").trim();
}

export async function loadPdfDocument(fileUrl: string): Promise<PDFDocumentProxy> {
  ensurePdfWorker();
  const loadingTask = pdfjsLib.getDocument(fileUrl);
  return loadingTask.promise;
}

/** Renders a page to an off-screen canvas at the given scale, for OCR or thumbnails. */
export async function renderPageToCanvas(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  scale = 2
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext("2d")!;
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

/** Strips the data-URL prefix, returning just the base64 payload Gemini expects. */
export function canvasToBase64Png(canvas: HTMLCanvasElement): string {
  const dataUrl = canvas.toDataURL("image/png");
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}
