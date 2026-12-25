"use client";

import { saveAs } from "file-saver";
import type { BookDocument } from "@/lib/document/book";
import type { ExtractionMethod } from "@/lib/document/model";
import { renderPdfPage } from "@/lib/document/pdf";
import { epubFiles, zipEpub, type EbookPage, type Pictures } from "./epub";
import { fileName } from "./notes";

/** Builds an EPUB from the best text ready for each page, and saves it. */
export async function saveEbook(doc: BookDocument, method: ExtractionMethod, onPage: (n: number) => void, signal: AbortSignal) {
  const pages: EbookPage[] = [];
  const pictures: Pictures = new Map();
  for (let n = 1; n <= doc.pageCount; n++) {
    signal.throwIfAborted();
    onPage(n);
    const improved = method === "standard" || !doc.pdf ? null : ((await doc.savedVersion(n, method)) ?? (await doc.savedVersion(n, method === "gemini" ? "ebook" : "gemini")));
    const page = improved ?? (await doc.page(n, "standard"));
    pages.push({ page: n, elements: page.elements });
    const visual = page.elements.filter((e) => (e.type === "figure" || e.type === "equation") && e.bbox);
    if (!doc.pdf || !visual.length) continue;
    const canvas = await renderPdfPage(doc.pdf, n, 2);
    visual.forEach((e, i) => {
      const [x0, y0, x1, y1] = e.bbox!;
      const pad = 0.006;
      const x = Math.max(0, x0 - pad) * canvas.width;
      const y = Math.max(0, y0 - pad) * canvas.height;
      const cut = document.createElement("canvas");
      cut.width = Math.max(1, Math.round(Math.min(1, x1 + pad) * canvas.width - x));
      cut.height = Math.max(1, Math.round(Math.min(1, y1 + pad) * canvas.height - y));
      const g = cut.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, cut.width, cut.height);
      g.drawImage(canvas, x, y, cut.width, cut.height, 0, 0, cut.width, cut.height);
      pictures.set(`${n}:${e.id}`, { name: `page-${n}-${i + 1}.jpg`, data: cut.toDataURL("image/jpeg", 0.88).split(",")[1], base64: true });
    });
  }
  const { book } = doc;
  const cover = /^data:image\/(jpeg|png);base64,(.+)$/.exec(book.thumbnail_url ?? "");
  const outline = await doc.loadOutline();
  const files = epubFiles({ title: book.title, id: book.id, ...(cover ? { cover: { name: `cover.${cover[1] === "png" ? "png" : "jpg"}`, data: cover[2], base64: true } } : {}) }, pages, outline, pictures);
  signal.throwIfAborted();
  saveAs(await zipEpub(files), `${fileName(book.title)}.epub`);
}
