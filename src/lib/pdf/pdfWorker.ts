import { GlobalWorkerOptions } from "pdfjs-dist";

// Served from /public — copied there at build/postinstall time (see package.json
// "postinstall" script). Keeping the worker same-origin avoids CORS issues and
// version drift against a CDN copy.
let configured = false;

export function ensurePdfWorker() {
  if (configured) return;
  GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  configured = true;
}
