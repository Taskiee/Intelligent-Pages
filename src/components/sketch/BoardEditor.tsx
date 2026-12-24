"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen, PenTool, Plus } from "lucide-react";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { useBoards } from "@/hooks/useBoards";
import { useBook, usePage } from "@/hooks/useBook";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";
import { cn } from "@/lib/utils";
import SketchBoard from "./lazy";
import type { SketchInsert } from "./SketchBoard";

type BookChoice = Pick<Book, "id" | "title">;

export default function BoardEditor({ id, books }: { id: string; books: BookChoice[] }) {
  const { boards, ready, put } = useBoards();
  const board = boards.find((b) => b.id === id);
  const [title, setTitle] = useState<string | null>(null);
  const [pen, setPen] = useState(false);
  const [panel, setPanel] = useState(true);
  const [insert, setInsert] = useState<SketchInsert | null>(null);
  const [beside, setBeside] = useState<Book | null>(null);
  const bookId = board?.bookId ?? null;
  useEffect(() => {
    setPanel(window.innerWidth >= 900);
  }, []);
  useEffect(() => {
    let cancelled = false;
    setBeside(null);
    if (bookId) void createClient().from("books").select("*").eq("id", bookId).maybeSingle().then(({ data }) => !cancelled && setBeside(data));
    return () => {
      cancelled = true;
    };
  }, [bookId]);
  const onSaved = useCallback((thumb: string | null) => put(id, { thumb, updatedAt: new Date().toISOString(), seed: undefined }), [id, put]);

  if (!ready) return <main className="flex h-dvh items-center justify-center text-muted" role="status">Opening the whiteboard</main>;
  if (!board)
    return <main className="flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center"><h1 className="text-2xl font-semibold">This whiteboard isn&apos;t here</h1><p className="text-muted">It may have been deleted.</p><Link href="/sketch" className="btn btn-primary">See your whiteboards</Link></main>;

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-16 shrink-0 items-center gap-2 border-b border-line bg-panel px-3 sm:px-5">
        <Link href="/sketch" className="btn btn-quiet px-2" aria-label="Back to whiteboards"><ArrowLeft size={18} /><span className="hidden sm:inline">Whiteboards</span></Link>
        <input aria-label="Whiteboard name" value={title ?? board.title} maxLength={120} onChange={(e) => setTitle(e.target.value)} onBlur={() => (title?.trim() && put(id, { title: title.trim() }), setTitle(null))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="min-w-0 flex-1 truncate rounded-md border border-transparent bg-transparent px-2 py-1.5 font-semibold hover:border-line sm:text-center" />
        <button className={cn("btn btn-quiet px-2.5", pen && "btn-on")} aria-pressed={pen} onClick={() => setPen(!pen)} title="Draw with the pen only, so a resting hand leaves no marks"><PenTool size={17} /><span className="hidden sm:inline">Pencil only</span></button>
        <ThemeToggle />
      </header>
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        {panel ? (
          <aside aria-label="Book text" className="flex min-h-0 shrink-0 flex-col border-line bg-panel max-md:h-[38%] max-md:border-b md:w-[300px] md:border-r">
            <div className="flex items-center gap-1 border-b border-line py-1.5 pl-3 pr-1.5">
              <select aria-label="Book beside the board" className="field min-w-0 flex-1 truncate" value={bookId ?? ""} onChange={(e) => put(id, { bookId: e.target.value || null })}><option value="">No book</option>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select>
              <button className="btn btn-quiet btn-icon" onClick={() => setPanel(false)} aria-label="Hide book text"><PanelLeftClose size={18} /></button>
            </div>
            {beside ? <BookText key={beside.id} book={beside} onAdd={(text) => setInsert({ text, id: Date.now() })} /> : <p className="p-4 text-sm text-muted">{bookId ? "Opening the book" : "Choose a book to read it here while you draw."}</p>}
          </aside>
        ) : <div className="shrink-0 border-line bg-panel p-1.5 max-md:border-b md:border-r"><button className="btn btn-quiet btn-icon" onClick={() => setPanel(true)} aria-label="Show book text" title="Show book text"><PanelLeftOpen size={18} /></button></div>}
        <div className="min-h-0 min-w-0 flex-1">
          <SketchBoard boardId={id} insert={insert} seed={board.seed} pen={pen} onSaved={onSaved} />
        </div>
      </div>
    </div>
  );
}

function BookText({ book, onAdd }: { book: Book; onAdd: (text: string) => void }) {
  const { doc, error, retry } = useBook(book);
  const [n, setN] = useState(Math.max(1, Math.min(book.last_page, book.page_count)));
  const { page } = usePage(doc, n, "standard");
  if (error) return <div role="alert" className="p-4 text-sm"><p>{error}</p><button className="btn mt-3" onClick={retry}>Try again</button></div>;
  const parts = page?.elements.filter((e) => e.type !== "furniture" && e.type !== "figure" && e.text) ?? [];
  return (
    <>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-[15px] leading-relaxed">
        {!page && <p className="text-muted" role="status">Opening page {n}</p>}
        {page && !parts.length && <p className="text-muted">There&apos;s no text on this page.</p>}
        {parts.map((e) => (
          <div key={e.id} className={cn("group relative break-words pr-7", e.type === "heading" ? "font-semibold" : e.type === "equation" ? "rounded-lg border border-line p-3 font-serif text-lg" : "text-muted")}>
            {e.rows ? <table className="w-full text-xs"><tbody>{e.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border border-line px-1.5 py-1">{c}</td>)}</tr>)}</tbody></table> : e.text}
            <button onClick={() => onAdd(e.text)} aria-label={`Add to board: ${e.text.slice(0, 50)}`} title="Add to board" className="absolute right-0 top-0 rounded p-1 text-muted hover:bg-raised hover:text-ink"><Plus size={15} /></button>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-line px-2 py-1.5 text-sm">
        <button className="btn btn-quiet btn-icon" disabled={n <= 1} onClick={() => setN(n - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button>
        <span className="tabular-nums">Page {n} of {book.page_count}</span>
        <button className="btn btn-quiet btn-icon" disabled={n >= book.page_count} onClick={() => setN(n + 1)} aria-label="Next page"><ChevronRight size={18} /></button>
      </div>
    </>
  );
}
