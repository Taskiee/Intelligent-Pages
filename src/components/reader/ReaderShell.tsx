"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Focus, MessageCircle, NotebookPen, PanelRightClose, Shapes } from "lucide-react";
import AssistantPanel, { type ExplainRequest } from "@/components/assistant/AssistantPanel";
import NotesPanel from "@/components/notes/NotesPanel";
import PlayerBar from "@/components/player/PlayerBar";
import SketchBoard from "@/components/sketch/lazy";
import type { SketchInsert } from "@/components/sketch/SketchBoard";
import CardsPanel from "@/components/study/CardsPanel";
import QuizPanel from "@/components/study/QuizPanel";
import TasksPanel from "@/components/study/TasksPanel";
import TimersPanel from "@/components/study/TimersPanel";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { toast } from "@/components/ui/Toasts";
import { useBook, usePage } from "@/hooks/useBook";
import { useNarration } from "@/hooks/useNarration";
import { bookBoardId, useBoards } from "@/hooks/useBoards";
import { useNotes } from "@/hooks/useNotes";
import { makeCover } from "@/components/library/uploadBook";
import { readPrefs } from "@/lib/narration/prefs";
import { pageToText, type ExtractionMethod } from "@/lib/document/model";
import { useStudyState } from "@/lib/study/store";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";
import { cn } from "@/lib/utils";
import ContentsMenu from "./ContentsMenu";
import OriginalPanel from "./OriginalPanel";
import TextPanel from "./TextPanel";

type Tool = "notes" | "timer" | "tasks" | "quiz" | "cards";
const TOOLS: { id: Tool; label: string }[] = [
  { id: "notes", label: "Notes" }, { id: "timer", label: "Timer" }, { id: "tasks", label: "Tasks" }, { id: "quiz", label: "Quiz" }, { id: "cards", label: "Cards" },
];
const NO_PAGES: number[] = [];
/** A page counts as read after this long, so flicking past doesn't count. */
const READ_AFTER_MS = 4000;

export default function ReaderShell({ book, startPage, startFocus }: { book: Book; startPage?: number; startFocus?: boolean }) {
  const { doc, outline, error, retry } = useBook(book);
  const pageCount = doc?.pageCount ?? book.page_count;
  const [pageNumber, setPageNumber] = useState(() => Math.min(Math.max(1, startPage || book.last_page || 1), book.page_count));
  const [method, setMethod] = useState<ExtractionMethod>("standard");
  const pageState = usePage(doc, pageNumber, method);
  const narration = useNarration(doc, pageState.page, method, setPageNumber);
  const notes = useNotes(book.id, book.user_id);
  const [pagesRead, setPagesRead] = useStudyState<number[]>(book.id, "pagesRead", NO_PAGES);

  const [focus, setFocus] = useState(!!startFocus);
  const [tool, setTool] = useState<Tool | null>("notes");
  const [sketch, setSketch] = useState(false);
  const [sketchInsert, setSketchInsert] = useState<SketchInsert | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [explain, setExplain] = useState<ExplainRequest | null>(null);
  const [narrowView, setNarrowView] = useState<"page" | "text">("text");

  const go = useCallback((n: number) => setPageNumber(Math.min(Math.max(1, n), pageCount)), [pageCount]);

  useEffect(() => {
    const chosen = localStorage.getItem(`extraction-mode:${book.id}`) ?? readPrefs().method;
    if (chosen === "gemini") setMethod("gemini");
  }, [book.id]);
  function chooseMethod(m: ExtractionMethod) {
    setMethod(m);
    localStorage.setItem(`extraction-mode:${book.id}`, m);
  }

  // Books added before covers existed get one the first time they're opened.
  useEffect(() => {
    if (!doc?.pdf || book.thumbnail_url) return;
    void makeCover(doc.pdf).then(async (cover) => {
      if (cover) await createClient().from("books").update({ thumbnail_url: cover }).eq("id", book.id);
    });
  }, [doc, book.id, book.thumbnail_url]);
  const { put: putBoard } = useBoards();
  const onSketchSaved = useCallback((thumb: string | null) => putBoard(bookBoardId(book.id), { thumb, updatedAt: new Date().toISOString() }, { title: `${book.title} sketch`, bookId: book.id }), [putBoard, book.id, book.title]);
  const getDoc = useCallback(async () => doc!, [doc]);

  // Remember the place, and which pages have actually been read.
  useEffect(() => {
    if (!doc) return;
    const id = setTimeout(() => void createClient().from("books").update({ last_page: pageNumber }).eq("id", book.id).then(({ error: e }) => e && console.warn("[reader] place not saved:", e.message)), 600);
    return () => clearTimeout(id);
  }, [doc, pageNumber, book.id]);
  const pageReady = !!pageState.page;
  useEffect(() => {
    if (!pageReady) return;
    const id = setTimeout(() => setPagesRead((prev) => (prev.includes(pageNumber) ? prev : [...prev, pageNumber].sort((a, b) => a - b))), READ_AFTER_MS);
    return () => clearTimeout(id);
  }, [pageReady, pageNumber, setPagesRead]);
  useEffect(() => {
    if (!pagesRead.length) return;
    void createClient().from("reading_progress")
      .upsert({ book_id: book.id, user_id: book.user_id, pages_completed: pagesRead.length, percentage: Math.min(100, Math.round((pagesRead.length / pageCount) * 10000) / 100) }, { onConflict: "book_id" })
      .then(({ error: e }) => e && console.warn("[reader] progress not saved:", e.message));
  }, [pagesRead, pageCount, book.id, book.user_id]);

  // Space plays and pauses, except where it means something else.
  const toggle = narration.toggle;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.isContentEditable || t.closest("input, textarea, select, button, a, summary, .excalidraw, [role=textbox]")) return;
      e.preventDefault();
      if (!e.repeat) toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  /** After a mouse or touch click, give up focus so Space goes back to the player. */
  function releaseFocus(e: React.MouseEvent) {
    if (e.detail > 0) (e.target as HTMLElement).closest<HTMLElement>("button")?.blur();
  }

  const pageText = useMemo(() => (pageState.page ? pageToText(pageState.page.elements) : ""), [pageState.page]);
  const current = narration.current?.page === pageNumber && narration.status !== "stopped" ? narration.current : null;
  const speaking = narration.status === "playing";

  const capture = (text: string) => toast(notes.capture(text) ? "Added to your notes." : "Your notes aren't available right now.", 2500);
  const askExplain = (text: string) => {
    setExplain({ text, id: Date.now() });
    setAssistant(true);
  };

  if (error)
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="font-serif text-2xl font-semibold">{book.title} couldn&apos;t be opened</h1>
        <p role="alert" className="max-w-md text-muted">{error}</p>
        <div className="flex gap-2"><button className="btn btn-primary" onClick={retry}>Try again</button><Link href="/library" className="btn">Back to library</Link></div>
      </main>
    );

  const text = doc && (
    <TextPanel
      doc={doc} pageNumber={pageNumber} state={pageState} method={method} onMethod={chooseMethod} current={current} speaking={speaking}
      onListen={narration.playAt} capturing={focus ? tool === "notes" && !sketch : notesOpen} onCapture={capture} onExplain={askExplain} roomy={focus}
      onSketch={focus ? (t) => (setSketch(true), setSketchInsert({ text: t, id: Date.now() })) : undefined}
    />
  );

  return (
    <div ref={root} onClick={releaseFocus} className="flex h-dvh flex-col overflow-hidden">
      <header className="flex items-center gap-1 border-b border-line bg-panel px-2 py-1.5 sm:px-3">
        <Link href="/library" className="btn btn-quiet px-2" aria-label="Back to library"><ArrowLeft size={18} /><span className="hidden lg:inline">Library</span></Link>
        <ContentsMenu outline={outline} pageNumber={pageNumber} onGo={go} />
        <h1 className="min-w-0 flex-1 truncate px-1 font-serif font-semibold sm:text-center">{book.title}</h1>
        {!focus && <button className={cn("btn btn-quiet px-2 sm:px-3", notesOpen && "btn-on")} aria-pressed={notesOpen} onClick={() => setNotesOpen(!notesOpen)} aria-label="Notes"><NotebookPen size={18} /><span className="hidden lg:inline">Notes</span></button>}
        {focus && <button className={cn("btn btn-quiet px-2 sm:px-3", sketch && "btn-on")} aria-pressed={sketch} onClick={() => setSketch(!sketch)} aria-label="Sketch board"><Shapes size={18} /><span className="hidden lg:inline">Sketch</span></button>}
        <button className={cn("btn btn-quiet px-2 sm:px-3", assistant && "btn-on")} aria-pressed={assistant} onClick={() => setAssistant(!assistant)} aria-label="AI assistant"><MessageCircle size={18} /><span className="hidden lg:inline">Ask AI</span></button>
        <button className={cn("btn btn-quiet px-2 sm:px-3", focus && "btn-on")} aria-pressed={focus} aria-label="Focus mode" onClick={() => (setFocus(!focus), setNotesOpen(false), setSketch(false), setTool(window.innerWidth < 768 ? null : tool ?? "notes"))}><Focus size={18} /><span className="hidden lg:inline">Focus</span></button>
        <ThemeToggle />
      </header>
      {doc?.notices.map((n) => <Notice key={n} text={n} />)}

      {!doc ? (
        <div role="status" className="flex flex-1 items-center justify-center gap-2 text-muted"><BookOpen size={20} />Opening your book</div>
      ) : focus ? (
        <main className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className={cn("min-h-0 min-w-0 flex-1", sketch && "md:max-w-[42%]", (sketch || tool) && "max-md:max-h-[45%]")}>{text}</div>
          {sketch ? (
            <div className="min-h-0 min-w-0 flex-1 border-line max-md:border-t md:border-l"><SketchBoard boardId={bookBoardId(book.id)} insert={sketchInsert} onSaved={onSketchSaved} onClose={() => setSketch(false)} /></div>
          ) : (
            <div className={cn("flex min-h-0 flex-col border-line bg-panel max-md:border-t md:w-[380px] md:border-l", tool ? "max-md:flex-1" : "md:w-auto")}>
              <div role="tablist" aria-label="Study tools" className="flex shrink-0 border-b border-line bg-raised p-1">
                {TOOLS.map((t) => (
                  <button key={t.id} role="tab" aria-selected={tool === t.id} onClick={() => setTool(t.id)} className={cn("min-h-9 flex-1 rounded px-2 text-sm font-medium", tool === t.id ? "bg-panel text-ink " : "text-muted hover:text-ink")}>{t.label}</button>
                ))}
                {tool && <button className="btn btn-quiet btn-icon" onClick={() => setTool(null)} aria-label="Hide study tools"><PanelRightClose size={17} /></button>}
              </div>
              {tool && (
                <div role="tabpanel" className={cn("min-h-0 flex-1", tool !== "notes" && "overflow-auto")}>
                  {tool === "notes" && <NotesPanel title={book.title} notes={notes} />}
                  {tool === "timer" && <TimersPanel />}
                  {tool === "tasks" && <TasksPanel />}
                  {tool === "quiz" && <QuizPanel doc={doc} pageNumber={pageNumber} onGo={go} />}
                  {tool === "cards" && <CardsPanel book={book} getDoc={getDoc} pageNumber={pageNumber} onGo={go} />}
                </div>
              )}
            </div>
          )}
        </main>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col">
          <div role="tablist" aria-label="View" className="flex shrink-0 border-b border-line bg-raised p-1 md:hidden">
            {(["page", "text"] as const).map((v) => <button key={v} role="tab" aria-selected={narrowView === v} onClick={() => setNarrowView(v)} className={cn("min-h-9 flex-1 rounded text-sm font-medium", narrowView === v ? "bg-panel " : "text-muted")}>{v === "page" ? "Original page" : "Text"}</button>)}
          </div>
          <div className="grid min-h-0 flex-1 md:grid-cols-2">
            <div className={cn("min-h-0 min-w-0", narrowView !== "page" && "max-md:hidden")}>
              <OriginalPanel doc={doc} pageNumber={pageNumber} page={pageState.page} activeId={current?.elementId ?? null} focusIds={current?.focusIds ?? NO_IDS} speaking={speaking} onListen={(id) => narration.playAt(id, 0)} />
            </div>
            <div className={cn("min-h-0 min-w-0 border-line md:border-l", narrowView !== "text" && "max-md:hidden")}>{text}</div>
          </div>
        </main>
      )}

      <PlayerBar narration={narration} pageNumber={pageNumber} pageCount={pageCount} onGo={go} />
      {!focus && notesOpen && <NotesPanel title={book.title} notes={notes} floating onClose={() => setNotesOpen(false)} />}
      {assistant && <AssistantPanel bookId={book.id} pageNumber={pageNumber} pageText={pageText} explain={explain} onClose={() => setAssistant(false)} />}
    </div>
  );
}
const NO_IDS: string[] = [];

function Notice({ text }: { text: string }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return <p className="flex items-center justify-between gap-3 border-b border-line bg-raised px-4 py-1.5 text-sm">{text}<button className="btn btn-quiet min-h-8" onClick={() => setOpen(false)}>Dismiss</button></p>;
}
