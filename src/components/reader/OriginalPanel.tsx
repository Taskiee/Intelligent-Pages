"use client";

import { useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import type { BookDocument, LoadedPage } from "@/lib/document/book";
import type { DocElement } from "@/lib/document/model";
import { useFollow } from "@/hooks/useFollow";
import { cn } from "@/lib/utils";

type Props = {
  doc: BookDocument;
  pageNumber: number;
  page: LoadedPage | null;
  activeId: string | null;
  focusIds: string[];
  speaking: boolean;
  onListen: (elementId: string) => void;
};
const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];

export default function OriginalPanel({ doc, pageNumber, page, activeId, focusIds, speaking, onListen }: Props) {
  const [zoom, setZoom] = useState(1);
  // A figure being discussed takes priority over the sentence discussing it.
  const target = focusIds[0] ?? activeId;
  const scroller = useFollow<HTMLDivElement>(target ? `[data-box="${target}"]` : null, speaking);
  useEffect(() => void scroller.current?.scrollTo({ top: 0 }), [pageNumber, scroller]);
  const step = (d: number) => setZoom((z) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + d))]);

  return (
    <section aria-label="Original page" className="relative flex h-full min-h-0 flex-col bg-raised">
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto p-3 sm:p-4">
        {doc.pdf ? (
          <PdfPage doc={doc} pageNumber={pageNumber} page={page} zoom={zoom} activeId={activeId} focusIds={focusIds} onListen={onListen} />
        ) : (
          <article className="paper flow-page mx-auto min-h-full rounded-sm px-[8%] py-[7%] font-serif leading-relaxed shadow-md" style={{ fontSize: 15 * zoom, maxWidth: 720 * zoom }}>
            {page?.elements.map((e) => (
              <div
                key={e.id}
                data-box={e.id}
                onClick={() => onListen(e.id)}
                className={cn("mb-[0.8em] cursor-pointer", (e.id === activeId || focusIds.includes(e.id)) && "reading-bar bg-mark/20")}
                // Sanitized when the file was read (lib/document/flow.ts).
                dangerouslySetInnerHTML={{ __html: e.html ?? "" }}
              />
            ))}
          </article>
        )}
      </div>
      <div className="absolute bottom-3 right-3 flex rounded-md border border-line bg-panel/95 shadow">
        <button className="btn btn-quiet btn-icon" onClick={() => step(-1)} disabled={zoom === ZOOMS[0]} aria-label="Zoom out"><ZoomOut size={17} /></button>
        <span className="flex w-12 items-center justify-center text-xs tabular-nums text-muted">{Math.round(zoom * 100)}%</span>
        <button className="btn btn-quiet btn-icon" onClick={() => step(1)} disabled={zoom === ZOOMS[ZOOMS.length - 1]} aria-label="Zoom in"><ZoomIn size={17} /></button>
      </div>
    </section>
  );
}

function PdfPage({ doc, pageNumber, page, zoom, activeId, focusIds, onListen }: Omit<Props, "speaking"> & { zoom: number }) {
  const holder = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState(1.414);
  const [error, setError] = useState(false);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!width || !doc.pdf) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    setError(false);
    (async () => {
      const p = await doc.pdf!.getPage(pageNumber);
      const base = p.getViewport({ scale: 1 });
      if (cancelled) return;
      setRatio(base.height / base.width);
      // Drawn at the screen's real resolution, so text is sharp on phones and laptops.
      const density = Math.min(3, window.devicePixelRatio || 1);
      const viewport = p.getViewport({ scale: Math.min((width * zoom * density) / base.width, 5000 / Math.max(base.width, base.height)) });
      // Draw off screen first, so the page doesn't flash blank while zooming.
      const buffer = document.createElement("canvas");
      buffer.width = Math.floor(viewport.width);
      buffer.height = Math.floor(viewport.height);
      const render = p.render({ canvasContext: buffer.getContext("2d")!, viewport });
      task = render;
      await render.promise;
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      canvas.width = buffer.width;
      canvas.height = buffer.height;
      canvas.getContext("2d")!.drawImage(buffer, 0, 0);
    })().catch((err: Error) => !cancelled && err.name !== "RenderingCancelledException" && setError(true));
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageNumber, width, zoom]);

  const boxes = (page?.elements ?? []).filter((e): e is DocElement & { bbox: NonNullable<DocElement["bbox"]> } => !!e.bbox && e.type !== "furniture");
  return (
    <div ref={holder} className="w-full">
      {error && <p role="alert" className="note mb-3">This page couldn&apos;t be drawn. Go to another page and back to try again.</p>}
      <div className="paper relative shadow-md" style={{ width: width ? width * zoom : "100%", aspectRatio: `1 / ${ratio}` }}>
        <canvas ref={canvasRef} className="block h-full w-full" role="img" aria-label={`Page ${pageNumber} as printed`} />
        {boxes.map((e) => {
          const on = e.id === activeId;
          const focus = focusIds.includes(e.id);
          return (
            <div
              key={e.id}
              data-box={e.id}
              onClick={() => onListen(e.linkedId && e.type === "figure" ? e.linkedId : e.id)}
              title="Listen from here"
              className={cn(
                "absolute cursor-pointer rounded-sm transition-colors",
                on ? "reading-bar bg-mark/25 mix-blend-multiply" : focus ? "outline outline-[3px] outline-offset-4 outline-mark" : "hover:bg-accent/10"
              )}
              style={{ left: `${e.bbox[0] * 100}%`, top: `${e.bbox[1] * 100}%`, width: `${(e.bbox[2] - e.bbox[0]) * 100}%`, height: `${(e.bbox[3] - e.bbox[1]) * 100}%` }}
            />
          );
        })}
      </div>
    </div>
  );
}
