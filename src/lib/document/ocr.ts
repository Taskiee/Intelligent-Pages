"use client";

import type { DocElement } from "./model";
import { isCaptionText, linkElements } from "./model";
import { LANGS, type Lang } from "@/lib/narration/language";

type Worker = Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>>;
let workerPromise: Promise<Worker> | null = null;
let workerLang: Lang = "en";
let onProgress: ((fraction: number) => void) | null = null;

async function getWorker(lang: Lang) {
  if (lang !== workerLang) {
    void workerPromise?.then((w) => w.terminate(), () => {});
    workerPromise = null;
    workerLang = lang;
  }
  workerPromise ??= import("tesseract.js").then(async ({ createWorker, PSM }) => {
    const worker = await createWorker(LANGS[lang].ocr, 1, {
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

let queue: Promise<unknown> = Promise.resolve();
/** Reads a scanned page in the browser, one page at a time. `confidence` is 0 to 100, and `lines` keeps the printed line breaks. */
export function ocrPage(...args: Parameters<typeof read>): ReturnType<typeof read> {
  const job = queue.then(() => read(...args));
  queue = job.catch(() => {});
  return job;
}
async function read(canvas: HTMLCanvasElement, pageNumber: number, progress?: (f: number) => void, lang: Lang = "en"): Promise<{ elements: DocElement[]; confidence: number; lines: string }> {
  const worker = await getWorker(lang);
  onProgress = progress ?? null;
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
  const elements: DocElement[] = [];
  const lineHeights = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.bbox.y1 - l.bbox.y0))).sort((a, b) => a - b);
  const typical = lineHeights[Math.floor(lineHeights.length / 2)] ?? 20;

  (data.blocks ?? []).forEach((block) =>
    block.paragraphs.forEach((p) => {
      const text = p.lines.map((l) => l.text.trim()).join(" ").replace(/(\p{Ll})- (?=\p{Ll})/gu, "$1").replace(/\s+/g, " ").trim();
      // Stray marks from pictures and page edges.
      if (!/[\p{L}\p{M}\p{N}]{2,}/u.test(text) || p.confidence < 25) return;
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
  // Remembered, so changing the book's language reads its scans again.
  if (elements[0] && lang !== "en") elements[0].lang = lang;
  return { elements: linkElements(elements), confidence: data.confidence ?? 0, lines: data.text ?? "" };
}
