"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import type { BBox } from "@/lib/document/model";
import { renderPdfPage } from "@/lib/document/pdf";

// One render per page is shared by all of its figures.
const renders = new WeakMap<PDFDocumentProxy, Map<number, Promise<HTMLCanvasElement>>>();
function pageCanvas(pdf: PDFDocumentProxy, page: number) {
  const cache = renders.get(pdf) ?? new Map<number, Promise<HTMLCanvasElement>>();
  renders.set(pdf, cache);
  let job = cache.get(page);
  if (!job) {
    job = renderPdfPage(pdf, page, 2);
    cache.set(page, job);
    if (cache.size > 3) cache.delete(cache.keys().next().value!);
  }
  return job;
}

/** A piece of the original page, shown as printed. Visuals are never redrawn. */
export default function FigureCrop({ pdf, page, bbox, label }: { pdf: PDFDocumentProxy; page: number; bbox: BBox; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    pageCanvas(pdf, page).then((source) => {
      const canvas = ref.current;
      if (cancelled || !canvas) return;
      const pad = 0.008;
      const x = Math.max(0, bbox[0] - pad) * source.width;
      const y = Math.max(0, bbox[1] - pad) * source.height;
      canvas.width = Math.max(1, Math.min(1, bbox[2] + pad) * source.width - x);
      canvas.height = Math.max(1, Math.min(1, bbox[3] + pad) * source.height - y);
      canvas.getContext("2d")!.drawImage(source, x, y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    }, () => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [pdf, page, bbox]);
  if (failed) return <p className="text-sm text-muted">This picture couldn&apos;t be drawn here. It&apos;s on the original page.</p>;
  return <canvas ref={ref} role="img" aria-label={label} className="paper mx-auto max-h-[420px] max-w-full rounded-md object-contain p-1" />;
}
