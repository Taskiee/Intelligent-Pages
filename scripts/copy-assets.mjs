// Copies files that must be served from this site into /public after install:
// the PDF reader's worker and the sketch board's fonts.
import { copyFileSync, cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modules = join(root, "node_modules");
mkdirSync(join(root, "public"), { recursive: true });

const worker = join(modules, "pdfjs-dist", "build", "pdf.worker.min.mjs");
if (existsSync(worker)) copyFileSync(worker, join(root, "public", "pdf.worker.min.mjs"));
else console.warn("[copy-assets] pdfjs-dist not found, skipping.");

// Pronunciation for books that aren't in English.
const espeak = join(modules, "espeak-ng", "dist");
mkdirSync(join(root, "public", "tts"), { recursive: true });
for (const f of ["espeak-ng.js", "espeak-ng.wasm"])
  if (existsSync(join(espeak, f))) copyFileSync(join(espeak, f), join(root, "public", "tts", f));

const fonts = join(modules, "@excalidraw", "excalidraw", "dist", "prod", "fonts");
if (existsSync(fonts))
  // Xiaolai is a 13 MB Chinese handwriting font. Excalidraw falls back to the system font without it.
  cpSync(fonts, join(root, "public", "excalidraw", "fonts"), { recursive: true, filter: (src) => !src.includes("Xiaolai") });
