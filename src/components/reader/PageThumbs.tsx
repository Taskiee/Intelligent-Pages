"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark } from "lucide-react";
import type { BookDocument } from "@/lib/document/book";
import { cn } from "@/lib/utils";

// Drawn one at a time, newest request first, so scrolling fast shows what's in view.
let waiting: { run: () => Promise<void> }[] = [];
let drawing = false;
async function drawNext() {
  if (drawing) return;
  drawing = true;
  for (let job = waiting.pop(); job; job = waiting.pop()) await job.run().catch(() => {});
  drawing = false;
}

type Props = { doc: BookDocument; pageNumber: number; marked: Set<number>; onGo: (page: number) => void };
/** Small pictures of every page. */
export default function PageThumbs({ doc, pageNumber, marked, onGo }: Props) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const box = list.current?.closest<HTMLElement>("[data-scroll]");
    const here = list.current?.children[pageNumber - 1] as HTMLElement | undefined;
    if (!box || !here) return;
    const [b, h] = [box.getBoundingClientRect(), here.getBoundingClientRect()];
    // Partly in view is enough. Otherwise opening a book would scroll its contents list away.
    if (h.bottom < b.top + 40 || h.top > b.bottom - 40) box.scrollTo({ top: box.scrollTop + h.top - b.top - b.height / 3 });
  }, [pageNumber]);
  return (
    <ul ref={list} className="grid grid-cols-2 gap-x-3 gap-y-4">
      {Array.from({ length: doc.pageCount }, (_, i) => (
        <li key={i}>
          <button onClick={() => onGo(i + 1)} aria-label={`Page ${i + 1}${marked.has(i + 1) ? ", bookmarked" : ""}`} aria-current={i + 1 === pageNumber ? "page" : undefined} className="group block w-full rounded text-center">
            <span className={cn("relative block overflow-hidden rounded border-2 bg-white transition-colors", i + 1 === pageNumber ? "border-mark" : "border-transparent opacity-80 group-hover:opacity-100")}>
              <Thumb doc={doc} page={i + 1} />
              {marked.has(i + 1) && <Bookmark size={18} className="absolute -top-0.5 right-1 fill-mark text-mark" />}
            </span>
            <span className={cn("mt-1 block text-xs tabular-nums", i + 1 === pageNumber ? "font-semibold text-ink" : "text-muted")}>{i + 1}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Thumb({ doc, page }: { doc: BookDocument; page: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const { pdf, flow } = doc;
  useEffect(() => {
    const el = ref.current;
    if (!pdf || src || !el) return;
    const job = {
      run: async () => {
        const { renderPdfPage } = await import("@/lib/document/pdf");
        const width = (await pdf.getPage(page)).getViewport({ scale: 1 }).width;
        const canvas = await renderPdfPage(pdf, page, 220 / width);
        if (ref.current) setSrc(canvas.toDataURL("image/jpeg", 0.75));
      },
    };
    const drop = () => void (waiting = waiting.filter((j) => j !== job));
    const watch = new IntersectionObserver(([e]) => {
      drop();
      if (!e.isIntersecting) return;
      waiting.push(job);
      void drawNext();
    }, { rootMargin: "200px" });
    watch.observe(el);
    return () => {
      watch.disconnect();
      drop();
    };
  }, [pdf, page, src]);
  return (
    <span ref={ref} className="block aspect-[3/4] w-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" className="h-full w-full object-cover object-top" />}
      {flow && <span aria-hidden className="block h-full overflow-hidden p-2 text-left font-serif text-[5px] leading-[7px] text-neutral-700">{flow.pages[page - 1]?.elements.slice(0, 8).map((e) => e.text).join(" ").slice(0, 420)}</span>}
    </span>
  );
}
