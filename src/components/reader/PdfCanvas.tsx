"use client";

import { useEffect, useRef } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

export default function PdfCanvas({ pdf, pageNumber }: { pdf: PDFDocumentProxy; pageNumber: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: ReturnType<typeof page.render> | null = null;
    let page: Awaited<ReturnType<typeof pdf.getPage>>;

    (async () => {
      page = await pdf.getPage(pageNumber);
      if (cancelled || !canvasRef.current) return;
      const containerWidth = canvasRef.current.parentElement?.clientWidth ?? 600;
      const unscaled = page.getViewport({ scale: 1 });
      const scale = containerWidth / unscaled.width;
      const viewport = page.getViewport({ scale });

      const canvas = canvasRef.current;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d")!;
      renderTask = page.render({ canvasContext: ctx, viewport });
      await renderTask.promise;
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, pageNumber]);

  return (
    <div className="flex justify-center overflow-auto rounded-lg border border-line bg-white p-3 dark:border-neutral-700 dark:bg-neutral-900">
      <canvas ref={canvasRef} className="max-w-full" />
    </div>
  );
}
