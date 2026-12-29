"use client";

import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy, TextItem } from "pdfjs-dist/types/src/display/api";
import { damagedHindi } from "@/lib/narration/language";
import { ensurePdfWorker } from "@/lib/pdf/pdfWorker";
import type { DocElement, OutlineItem } from "./model";
import { structurePage, type Rect, type TextFragment } from "./pdfStructure";

type Matrix = [number, number, number, number, number, number];
const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
function mapRect(m: Matrix, x0: number, y0: number, x1: number, y1: number): Rect {
  const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  ensurePdfWorker();
  return pdfjsLib.getDocument({ data }).promise;
}

/** The words of a page with their places, and what's drawn on it. */
export async function readPdfParts(pdf: PDFDocumentProxy, pageNumber: number) {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const [content, graphics] = await Promise.all([page.getTextContent(), readGraphics(page, viewport.transform as Matrix)]);

  const fragments: TextFragment[] = [];
  for (const raw of content.items) {
    if (!("str" in raw) || !raw.str.trim()) continue;
    const item = raw as TextItem;
    const m = mul(viewport.transform as Matrix, item.transform as Matrix);
    const size = Math.hypot(m[2], m[3]);
    if (size < 2 || Math.abs(m[1]) > Math.abs(m[0])) continue; // sideways text, e.g. watermarks and chart axes
    fragments.push({
      // Letters the file has no code for. The database refuses them too.
      // eslint-disable-next-line no-control-regex
      str: item.str.replace(/\u0000/g, ""), x: m[4], y: m[5], w: item.width, size,
      bold: isBold(page, item.fontName),
    });
  }
  const damaged = damagedHindi(content.items.map((i) => ("str" in i ? i.str : "")).join(""));
  return { fragments, images: graphics.images, vectors: graphics.vectors, width: viewport.width, height: viewport.height, damaged };
}

/** Turns one PDF page into structured elements. `charCount` near zero means it is a scan. */
export async function readPdfPage(pdf: PDFDocumentProxy, pageNumber: number): Promise<{ elements: DocElement[]; charCount: number; damaged: boolean }> {
  const { fragments, images, vectors, width, height, damaged } = await readPdfParts(pdf, pageNumber);
  const elements = structurePage(pageNumber, fragments, images, vectors, width, height);
  return { elements, damaged, charCount: damaged ? 0 : fragments.reduce((n, f) => n + f.str.trim().length, 0) };
}

/** A page's words only, without working out its layout. Quick enough to run over a whole book. */
export async function readPdfText(pdf: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const { items } = await page.getTextContent();
  let y: number | null = null;
  const text = items.map((raw) => {
    if (!("str" in raw)) return "";
    const item = raw as TextItem;
    const gap = y !== null && Math.abs(item.transform[5] - y) > 2 ? "\n" : "";
    if (item.str.trim()) y = item.transform[5];
    return gap + item.str + (item.hasEOL ? "\n" : "");
  }).join("");
  // eslint-disable-next-line no-control-regex
  return damagedHindi(text) ? "" : text.replace(/\u0000/g, "");
}

function isBold(page: PDFPageProxy, fontName: string) {
  try {
    const font = page.commonObjs.has(fontName) ? page.commonObjs.get(fontName) : null;
    return !!font && (font.bold || font.black || /bold|black|heavy|semibold|demi/i.test(font.name ?? ""));
  } catch {
    return false;
  }
}

async function readGraphics(page: PDFPageProxy, base: Matrix): Promise<{ images: Rect[]; vectors: Rect[] }> {
  const images: Rect[] = [];
  const vectors: Rect[] = [];
  try {
    const ops = await page.getOperatorList();
    const { OPS } = pdfjsLib;
    let ctm: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: Matrix[] = [];
    ops.fnArray.forEach((fn, i) => {
      const args = ops.argsArray[i];
      if (fn === OPS.save) stack.push(ctm);
      else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
      else if (fn === OPS.transform) ctm = mul(ctm, args as Matrix);
      else if (fn === OPS.paintFormXObjectBegin) {
        stack.push(ctm);
        if (args?.[0]) ctm = mul(ctm, args[0] as Matrix);
      } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
      else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject)
        images.push(mapRect(mul(base, ctm), 0, 0, 1, 1));
      else if (fn === OPS.constructPath && Array.isArray(args?.[2])) {
        const [x0, y0, x1, y1] = args[2] as number[];
        if ([x0, x1, y0, y1].every(Number.isFinite)) vectors.push(mapRect(mul(base, ctm), x0, y0, x1, y1));
      }
    });
  } catch {
    // Graphics detection is an extra. Text still reads without it.
  }
  return { images, vectors };
}

export async function renderPdfPage(pdf: PDFDocumentProxy, pageNumber: number, scale: number): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
  return canvas;
}

/** Page image for the AI reader: about 1600px wide JPEG, well under upload limits. */
export async function pageToJpeg(pdf: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const canvas = await renderPdfPage(pdf, pageNumber, Math.min(4, 1600 / page.getViewport({ scale: 1 }).width));
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return url.slice(url.indexOf(",") + 1);
}

export async function readPdfOutline(pdf: PDFDocumentProxy): Promise<OutlineItem[]> {
  const out: OutlineItem[] = [];
  type Node = { title: string; dest: string | unknown[] | null; items: Node[] };
  async function walk(nodes: Node[], level: number) {
    for (const node of nodes) {
      if (out.length >= 400) return;
      try {
        const dest = typeof node.dest === "string" ? await pdf.getDestination(node.dest) : node.dest;
        const ref = dest?.[0];
        if (ref) {
          const index = typeof ref === "number" ? ref : await pdf.getPageIndex(ref as Parameters<typeof pdf.getPageIndex>[0]);
          out.push({ title: node.title, page: index + 1, level });
        }
      } catch {
        // A broken bookmark shouldn't hide the others.
      }
      if (level < 3) await walk(node.items ?? [], level + 1);
    }
  }
  await walk(((await pdf.getOutline()) ?? []) as Node[], 1);
  return out;
}
