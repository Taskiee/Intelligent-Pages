"use client";

import { useEffect, useRef, useState } from "react";
import { List } from "lucide-react";
import type { OutlineItem } from "@/lib/document/model";
import { cn } from "@/lib/utils";

export default function ContentsMenu({ outline, pageNumber, onGo }: { outline: OutlineItem[]; pageNumber: number; onGo: (page: number) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    box.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  if (!outline.length) return null;
  const here = outline.reduce((best, o, i) => (o.page <= pageNumber ? i : best), -1);
  return (
    <div ref={box} className="relative">
      <button className="btn btn-quiet" aria-expanded={open} onClick={() => setOpen(!open)}><List size={18} /><span className="hidden lg:inline">Contents</span></button>
      {open && (
        <nav aria-label="Contents" className="absolute left-0 top-11 z-40 max-h-[70vh] w-80 max-w-[85vw] overflow-auto rounded-md border border-line bg-raised p-1.5 shadow-lg">
          {outline.map((o, i) => (
            <button key={i} aria-current={i === here || undefined} onClick={() => (onGo(o.page), setOpen(false))} className={cn("flex w-full justify-between gap-3 rounded px-2.5 py-1.5 text-left text-sm hover:bg-panel", i === here && "bg-panel font-semibold")} style={{ paddingLeft: 10 + (o.level - 1) * 14 }}>
              <span className="line-clamp-2">{o.title}</span><span className="tabular-nums text-muted">{o.page}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
