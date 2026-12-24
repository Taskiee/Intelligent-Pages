"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Download, X } from "lucide-react";
import type { Notes } from "@/hooks/useNotes";
import { toast } from "@/components/ui/Toasts";
import { cn } from "@/lib/utils";

const NotesEditor = dynamic(() => import("./NotesEditor"), { ssr: false, loading: () => <p className="p-4 text-sm text-muted">Opening your notes</p> });
const STATUS: Partial<Record<Notes["status"], string>> = { saving: "Saving", saved: "Saved" };

export default function NotesPanel({ title, notes, floating, onClose }: { title: string; notes: Notes; floating?: boolean; onClose?: () => void }) {
  const [box, setBox] = useState({ x: 0, y: 72, w: 460, h: 520 });
  const [placed, setPlaced] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!floating) return;
    const w = Math.min(460, window.innerWidth - 32);
    // Over the original page, not over the text people select from. Phones get the lower half.
    const phone = window.innerWidth < 768;
    const h = phone ? Math.round(window.innerHeight * 0.4) : Math.min(520, window.innerHeight - 220);
    setBox({ w, h, x: phone ? 16 : 24, y: phone ? Math.round(window.innerHeight * 0.36) : 72 });
    setPlaced(true);
  }, [floating]);

  /** Moves or resizes with mouse, touch or pen. */
  const drag = (kind: "move" | "size") => (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const from = { px: e.clientX, py: e.clientY, ...box };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - from.px;
      const dy = ev.clientY - from.py;
      setBox(kind === "move"
        ? { ...from, x: Math.max(8 - from.w / 2, Math.min(window.innerWidth - 80, from.x + dx)), y: Math.max(8, Math.min(window.innerHeight - 60, from.y + dy)) }
        : { ...from, w: Math.max(300, from.w + dx), h: Math.max(240, from.h + dy) });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  if (floating && !placed) return null;
  return (
    <div
      ref={root}
      role={floating ? "dialog" : undefined}
      aria-label={floating ? "Notes" : undefined}
      className={cn("flex flex-col overflow-hidden bg-panel", floating ? "fixed z-40 rounded-lg border border-line shadow-2xl" : "h-full")}
      style={floating ? { left: box.x, top: box.y, width: box.w, height: box.h } : undefined}
    >
      <div onPointerDown={floating ? drag("move") : undefined} className={cn("flex items-center gap-1 border-b border-line bg-raised py-1 pl-3 pr-1 text-sm", floating && "cursor-move touch-none select-none")}>
        <span className="font-semibold">Notes</span>
        <span role="status" className="ml-1.5 flex-1 text-muted">{STATUS[notes.status]}</span>
        <NotesDownloads html={notes.html} title={title} compact />
        {onClose && <button className="btn btn-quiet h-8 min-h-8 w-8 px-0" onClick={onClose} aria-label="Close notes"><X size={17} /></button>}
      </div>
      {notes.status === "error" && <p role="alert" className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5 text-sm text-danger">Your last change isn&apos;t saved.<button className="btn text-ink" onClick={notes.retrySave}>Save again</button></p>}
      <div className="min-h-0 flex-1">
        {notes.status === "unavailable" ? (
          <div role="alert" className="p-4 text-sm"><p>Your notes couldn&apos;t be loaded.</p><button className="btn mt-2" onClick={notes.retryLoad}>Try again</button></div>
        ) : notes.status === "loading" ? <p className="p-4 text-sm text-muted">Opening your notes</p> : <NotesEditor html={notes.html} onChange={notes.update} />}
      </div>
      {floating && <div onPointerDown={drag("size")} aria-hidden className="absolute bottom-0 right-0 h-5 w-5 cursor-nwse-resize touch-none border-b-2 border-r-2 border-muted/60" style={{ borderBottomRightRadius: 9 }} />}
    </div>
  );
}

export function NotesDownloads({ html, title, compact }: { html: string; title: string; compact?: boolean }) {
  async function save(kind: "docx" | "txt") {
    if (!html) return toast("There's nothing in your notes to download yet.");
    try {
      const { exportNotesToDocx, exportNotesToTxt } = await import("@/lib/export/notes");
      await (kind === "docx" ? exportNotesToDocx : exportNotesToTxt)(html, title);
    } catch {
      toast("The download couldn't be made. Try again.");
    }
  }

  const look = compact ? "btn btn-quiet min-h-8 px-2" : "btn";
  return (
    <>
      <button className={look} onClick={() => save("docx")} title="Download as Word"><Download size={15} />{compact ? "DOCX" : "Download DOCX"}</button>
      <button className={look} onClick={() => save("txt")} title="Download as text"><Download size={15} />{compact ? "TXT" : "Download TXT"}</button>
    </>
  );
}
