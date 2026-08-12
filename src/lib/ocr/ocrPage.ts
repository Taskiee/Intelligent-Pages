import { createWorker } from "tesseract.js";

let workerPromise: ReturnType<typeof createWorker> | null = null;

/**
 * Lazily creates and reuses a single Tesseract worker for the browser tab.
 * OCR only ever runs client-side — see architecture note in README —
 * because it's CPU-heavy enough to blow past Vercel's serverless limits.
 */
async function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker("eng");
  }
  return workerPromise;
}

export async function ocrCanvas(
  canvas: HTMLCanvasElement,
  onProgress?: (fraction: number) => void
): Promise<string> {
  const worker = await getWorker();

  const { data } = await worker.recognize(canvas, {}, {});
  // tesseract.js v5's recognize() resolves once; progress is surfaced via
  // the worker's logger during createWorker() in a fuller implementation.
  // Here we report coarse progress since recognize() is effectively atomic
  // per call from the caller's point of view.
  onProgress?.(1);

  return data.text
    .split(/\n\s*\n/)
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

export async function terminateOcrWorker() {
  if (workerPromise) {
    const worker = await workerPromise;
    await worker.terminate();
    workerPromise = null;
  }
}
