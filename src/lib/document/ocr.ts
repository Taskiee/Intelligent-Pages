"use client";

import type { DocElement } from "./model";
import { isCaptionText, linkElements } from "./model";

type Worker = Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>>;
let workerPromise: Promise<Worker> | null = null;
let onProgress: ((fraction: number) => void) | null = null;

async function getWorker() {
  workerPromise ??= import("tesseract.js").then(async ({ createWorker, PSM }) => {
    const worker = await createWorker("eng", 1, {
      logger: (m: { status: string; progress: number }) => m.status === "recognizing text" && onProgress?.(m.progress),
    });
    // The default treats the page as one block, which merges columns and paragraphs.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    return worker;
  });
  workerPromise.catch(() => (workerPromise = null));
  return workerPromise;
}

/** Below this, a paragraph is flagged as uncertain instead of trusted. */
const LOW_CONFIDENCE = 72;

/** Reads a scanned page in the browser. `confidence` is 0 to 100, and `lines` keeps the printed line breaks. */
export async function ocrPage(canvas: HTMLCanvasElement, pageNumber: number, progress?: (f: number) => void): Promise<{ elements: DocElement[]; confidence: number; lines: string }> {
  const worker = await getWorker();
  onProgress = progress ?? null;
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
  const elements: DocElement[] = [];
  const lineHeights = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.bbox.y1 - l.bbox.y0))).sort((a, b) => a - b);
  const typical = lineHeights[Math.floor(lineHeights.length / 2)] ?? 20;

  (data.blocks ?? []).forEach((block) =>
    block.paragraphs.forEach((p) => {
      const text = p.lines.map((l) => l.text.trim()).join(" ").replace(/([a-z])- (?=[a-z])/g, "$1").replace(/\s+/g, " ").trim();
      // Stray marks from pictures and page edges.
      if (!/[A-Za-z0-9]{2,}/.test(text) || p.confidence < 25) return;
      const height = Math.max(...p.lines.map((l) => l.bbox.y1 - l.bbox.y0));
      const top = p.bbox.y0 / canvas.height;
      const bottom = p.bbox.y1 / canvas.height;
      const type =
        (bottom < 0.065 || top > 0.93) && text.length < 90 ? "furniture"
        : isCaptionText(text) && text.length < 300 ? "caption"
        : p.lines.length <= 2 && height > typical * 1.35 && text.length < 140 ? "heading"
        : "paragraph";
      elements.push({
        id: `p${pageNumber}_o${elements.length + 1}`, type, text,
        ...(type === "heading" ? { level: 2 } : {}),
        bbox: [p.bbox.x0 / canvas.width, top, p.bbox.x1 / canvas.width, bottom],
        ...(p.confidence < LOW_CONFIDENCE ? { uncertain: true } : {}),
      });
    })
  );
  return { elements: linkElements(elements), confidence: data.confidence ?? 0, lines: data.text ?? "" };
}
