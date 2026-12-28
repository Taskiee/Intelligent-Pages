"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark, BookOpen, Download, Focus, MessageCircle, NotebookPen, PanelLeft, PanelRightClose, Shapes } from "lucide-react";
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
import { useBook, useImprover, usePage, useRedo } from "@/hooks/useBook";
import { useBookLang } from "@/hooks/useBookLang";
import { useMarks } from "@/hooks/useMarks";
import { useMediaKeys } from "@/hooks/useMediaKeys";
import { useNarration } from "@/hooks/useNarration";
import { bookBoardId, useBoards } from "@/hooks/useBoards";
import { useRewards } from "@/hooks/useRewards";
import { useOpened } from "@/hooks/useOpened";
import { useNotes } from "@/hooks/useNotes";
import { readPrefs } from "@/lib/narration/prefs";
import { METHODS, pageToText, type ExtractionMethod } from "@/lib/document/model";
import type { Lang } from "@/lib/narration/language";
import { createClient } from "@/lib/supabase/client";
import type { LoadedPage } from "@/lib/document/book";
import type { Book } from "@/lib/types/database.types";
import { cn } from "@/lib/utils";
import SidePanel, { type SideTab } from "./SidePanel";
import OriginalPanel from "./OriginalPanel";
import EbookDialog from "./EbookDialog";
import TextPanel from "./TextPanel";

type Tool = "notes" | "timer" | "tasks" | "quiz" | "cards";
const TOOLS: { id: Tool; label: string }[] = [
  { id: "notes", label: "Notes" }, { id: "timer", label: "Timer" }, { id: "tasks", label: "Tasks" }, { id: "quiz", label: "Quiz" }, { id: "cards", label: "Cards" },
];

export default function ReaderShell({ book, startPage, startFocus }: { book: Book; startPage?: number; startFocus?: boolean }) {
  const { doc, outline, error, retry } = useBook(book);
  const pageCount = doc?.pageCount ?? book.page_count;
  const [pageNumber, setPageNumber] = useState(() => Math.min(Math.max(1, startPage || book.last_page || 1), book.page_count));
  // Null until this book's saved choice is known, so no other version is loaded first.
  const [chosen, setMethod] = useState<ExtractionMethod | null>(null);
  const method = chosen ?? "standard";
  const [seen, setSeen] = useState<LoadedPage | null>(null);
  const language = useBookLang(book.id, doc, seen);
  const pageState = usePage(chosen && language.ready ? doc : null, pageNumber, method, language.chosen ?? "");
  useEffect(() => setSeen(pageState.page), [pageState.page]);
  const narration = useNarration(doc, pageState.page, method, language.lang, setPageNumber);
  const redoing = useRedo(doc);
  const improving = useImprover(language.ready ? doc : null, chosen, pageNumber, narration.status === "playing", language.chosen ?? "");
  const marks = useMarks(book.id);
  const notes = useNotes(book.id, book.user_id);
  const [, setOpened] = useOpened();

  const [focus, setFocus] = useState(!!startFocus);
  const [tool, setTool] = useState<Tool | null>(startFocus ? null : "notes");
  const [sketch, setSketch] = useState(false);
  const [sketchInsert, setSketchInsert] = useState<SketchInsert | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [saving, setSaving] = useState(false);
  const [explain, setExplain] = useState<ExplainRequest | null>(null);
  const [narrowView, setNarrowView] = useState<"page" | "text">("text");

  // A page counts as read when it was open for a while and the next one follows. Skimming past earns nothing.
  const { award } = useRewards();
  const reading = useRef({ page: pageNumber, since: Date.now() });
  useEffect(() => {
    const was = reading.current;
    reading.current = { page: pageNumber, since: Date.now() };
    if (pageNumber === was.page + 1 && Date.now() - was.since > 15_000) award("page", `page:${book.id}:${was.page}`, 1, true);
  }, [pageNumber, book.id, award]);

  const go = useCallback((n: number) => setPageNumber(Math.min(Math.max(1, n), pageCount)), [pageCount]);

  // The side panel stays open beside the page on wide screens and slides over it on small ones.
  const [side, setSide] = useState(false);
  const [sideTab, setSideTab] = useState<SideTab>("contents");
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 1100px)");
    const check = () => {
      setWide(q.matches);
      if (!q.matches) setSide(false);
    };
    check();
    setSide(q.matches && !startFocus && localStorage.getItem("vbr:side") !== "closed");
    q.addEventListener("change", check);
    return () => q.removeEventListener("change", check);
  }, [startFocus]);
  const showSide = (open: boolean) => {
    setSide(open);
    if (wide && !focus) localStorage.setItem("vbr:side", open ? "open" : "closed");
  };
  const [find, setFind] = useState<{ page: number; text: string; id: number } | null>(null);
  const goFind = useCallback((n: number, text?: string) => {
    setFind(text ? { page: n, text, id: Date.now() } : null);
    if (text) setNarrowView("text");
    go(n);
    if (!window.matchMedia("(min-width: 1100px)").matches) setSide(false);
  }, [go]);
  useMediaKeys(narration.status === "playing" || narration.status === "paused", narration.status === "playing", book.title, `Page ${pageNumber} of ${pageCount}`, book.thumbnail_url, {
    play: narration.play, pause: narration.pause, skip: narration.skip, previous: () => go(pageNumber - 1), next: () => go(pageNumber + 1),
  });

  useEffect(() => {
    const saved = localStorage.getItem(`extraction-mode:${book.id}`);
    setMethod(saved && saved in METHODS ? (saved as ExtractionMethod) : readPrefs().method);
  }, [book.id]);
  function chooseMethod(m: ExtractionMethod) {
    setMethod(m);
    localStorage.setItem(`extraction-mode:${book.id}`, m);
  }

  const { put: putBoard } = useBoards();
  const onSketchSaved = useCallback((thumb: string | null) => putBoard(bookBoardId(book.id), { thumb, updatedAt: new Date().toISOString() }, { title: `${book.title} sketch`, bookId: book.id }), [putBoard, book.id, book.title]);
  const getDoc = useCallback(async () => doc!, [doc]);

  // Without a connection the page comes from this device, so its saved place is the newer one.
  useEffect(() => {
    const place = Number(localStorage.getItem(`place:${book.id}`));
    if (!navigator.onLine && place && !startPage) setPageNumber(Math.min(place, book.page_count));
  }, [book.id, book.page_count, startPage]);
  // Remember the place.
  useEffect(() => {
    if (!doc) return;
    localStorage.setItem(`place:${book.id}`, String(pageNumber));
    const id = setTimeout(() => void createClient().from("books").update({ last_page: pageNumber }).eq("id", book.id).then(({ error: e }) => e && console.warn("[reader] place not saved:", e.message)), 600);
    return () => clearTimeout(id);
  }, [doc, pageNumber, book.id]);
  useEffect(() => {
    if (doc) setOpened((prev) => ({ ...prev, [book.id]: new Date().toISOString() }));
  }, [doc, book.id, setOpened]);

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
    if (e.detail > 0) (e.target as HTMLElement).closest<HTMLElement>("button, summary")?.blur();
  }

  const pageText = useMemo(() => (pageState.page ? pageToText(pageState.page.elements) : ""), [pageState.page]);
  const current = narration.current?.page === pageNumber && narration.status !== "stopped" ? narration.current : null;
  const speaking = narration.status === "playing";

  const bookmarked = marks.bookmarks.some((b) => b.page === pageNumber);
  const bookmark = () => {
    const first = pageState.page?.elements.find((e) => e.type === "heading") ?? pageState.page?.elements.find((e) => e.type === "paragraph");
    marks.toggleBookmark(pageNumber, (first?.text ?? "").slice(0, 120));
  };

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
      doc={doc} pageNumber={pageNumber} state={pageState} method={method} improving={improving} redoing={redoing} onMethod={chooseMethod} lang={language.lang} marks={marks} find={find} current={current} speaking={speaking}
      onListen={narration.playAt} capturing={focus ? tool === "notes" && !sketch : notesOpen} onCapture={capture} onExplain={askExplain} roomy={focus}
      onSketch={focus ? (t) => (setSketch(true), setSketchInsert({ text: t, id: Date.now() })) : undefined}
    />
  );

  const panel = doc && (
    <SidePanel doc={doc} outline={outline} pageNumber={pageNumber} marks={marks} tab={sideTab} onTab={setSideTab} onGo={goFind} onBookmark={bookmark} notesHtml={notes.html} onClose={() => showSide(false)}
      onNotes={() => (focus ? (setSketch(false), setTool("notes")) : setNotesOpen(true), !wide && setSide(false))} />
  );

  return (
    <div ref={root} onClick={releaseFocus} className="flex h-dvh flex-col overflow-hidden">
      <header className="flex items-center gap-1 border-b border-line bg-panel px-2 py-1.5 sm:px-3">
        <Link href="/library" className="btn btn-quiet px-2" aria-label="Back to library"><ArrowLeft size={18} /><span className="hidden lg:inline">Library</span></Link>
        <button className={cn("btn btn-quiet px-2 sm:px-3", side && "btn-on")} aria-pressed={side} onClick={() => showSide(!side)} aria-label="Contents, search and bookmarks" title="Contents, search and bookmarks"><PanelLeft size={18} /></button>
        <h1 className="min-w-0 flex-1 truncate px-1 font-serif font-semibold sm:text-center">{book.title}</h1>
        {doc && <button className={cn("btn btn-quiet px-2 sm:px-3", bookmarked && "btn-on")} aria-pressed={bookmarked} onClick={bookmark} aria-label={bookmarked ? "Remove bookmark" : "Bookmark this page"} title={bookmarked ? "Remove bookmark" : "Bookmark this page"}><Bookmark size={18} className={bookmarked ? "fill-mark text-mark" : ""} /></button>}
        {doc && !focus && <button className="btn btn-quiet px-2 max-sm:hidden sm:px-3" onClick={() => setSaving(true)} aria-label="Save as ebook"><Download size={18} /><span className="hidden lg:inline">Ebook</span></button>}
        {!focus && <button className={cn("btn btn-quiet px-2 sm:px-3", notesOpen && "btn-on")} aria-pressed={notesOpen} onClick={() => setNotesOpen(!notesOpen)} aria-label="Notes"><NotebookPen size={18} /><span className="hidden lg:inline">Notes</span></button>}
        {focus && <button className={cn("btn btn-quiet px-2 sm:px-3", sketch && "btn-on")} aria-pressed={sketch} onClick={() => setSketch(!sketch)} aria-label="Sketch board"><Shapes size={18} /><span className="hidden lg:inline">Sketch</span></button>}
        <button className={cn("btn btn-quiet px-2 sm:px-3", assistant && "btn-on")} aria-pressed={assistant} onClick={() => setAssistant(!assistant)} aria-label="AI assistant"><MessageCircle size={18} /><span className="hidden lg:inline">Ask AI</span></button>
        <button className={cn("btn btn-quiet px-2 sm:px-3", focus && "btn-on")} aria-pressed={focus} aria-label="Focus mode" onClick={() => (setFocus(!focus), setNotesOpen(false), setSketch(false), setTool(window.innerWidth < 768 ? null : tool ?? "notes"))}><Focus size={18} /><span className="hidden lg:inline">Focus</span></button>
        <ThemeToggle />
      </header>
      {doc?.notices.map((n) => <Notice key={n} text={n} />)}

      {!doc ? (
        <div role="status" className="flex flex-1 items-center justify-center gap-2 text-muted"><BookOpen size={20} />Opening your book</div>
      ) : (
      <div className="flex min-h-0 flex-1">
      {side && wide && <aside aria-label="Document panel" className="w-[264px] shrink-0 border-r border-line">{panel}</aside>}
      {focus ? (
        <main className={cn("flex min-h-0 min-w-0 flex-1", !sketch && !tool ? "flex-col-reverse" : "flex-col md:flex-row")}>
          <div className={cn("min-h-0 min-w-0 flex-1", sketch && "md:max-w-[42%]", (sketch || tool) && "max-md:max-h-[45%]")}>{text}</div>
          {sketch ? (
            <div className="min-h-0 min-w-0 flex-1 border-line max-md:border-t md:border-l"><SketchBoard boardId={bookBoardId(book.id)} insert={sketchInsert} onSaved={onSketchSaved} onClose={() => setSketch(false)} /></div>
          ) : (
            <div className={cn("flex min-h-0 flex-col border-line bg-panel", tool ? "max-md:flex-1 max-md:border-t md:w-[380px] md:border-l" : "shrink-0")}>
              <div role="tablist" aria-label="Study tools" className={cn("flex shrink-0 border-b border-line bg-raised p-1", !tool && "sm:justify-center")}>
                {TOOLS.map((t) => (
                  <button key={t.id} role="tab" aria-selected={tool === t.id} onClick={() => setTool(t.id)} className={cn("min-h-9 flex-1 rounded px-2 text-sm font-medium", !tool && "sm:max-w-28", tool === t.id ? "bg-panel text-ink " : "text-muted hover:text-ink")}>{t.label}</button>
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
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div role="tablist" aria-label="View" className="flex shrink-0 border-b border-line bg-raised p-1 md:hidden">
            {(["page", "text"] as const).map((v) => <button key={v} role="tab" aria-selected={narrowView === v} onClick={() => setNarrowView(v)} className={cn("min-h-9 flex-1 rounded text-sm font-medium", narrowView === v ? "bg-panel " : "text-muted")}>{v === "page" ? "Original page" : "Text"}</button>)}
          </div>
          <div className="grid grid-cols-1 min-h-0 flex-1 md:grid-cols-2">
            <div className={cn("min-h-0 min-w-0", narrowView !== "page" && "max-md:hidden")}>
              <OriginalPanel doc={doc} pageNumber={pageNumber} page={pageState.page} activeId={current?.elementId ?? null} focusIds={current?.focusIds ?? NO_IDS} speaking={speaking} onListen={(id) => narration.playAt(id, 0)} />
            </div>
            <div className={cn("min-h-0 min-w-0 border-line md:border-l", narrowView !== "text" && "max-md:hidden")}>{text}</div>
          </div>
        </main>
      )}
      </div>
      )}
      {side && !wide && panel && (
        <div className="fixed inset-0 z-50">
          <button className="absolute inset-0 bg-black/70" aria-label="Close side panel" onClick={() => setSide(false)} />
          <aside aria-label="Document panel" className="relative h-full w-[300px] max-w-[86vw] border-r border-line">{panel}</aside>
        </div>
      )}

      <PlayerBar narration={narration} pageNumber={pageNumber} pageCount={pageCount} onGo={go} language={{ lang: language.lang, chosen: language.chosen, onChange: (l: Lang | null) => language.setLang(l) }} />
      {!focus && notesOpen && <NotesPanel title={book.title} notes={notes} floating onClose={() => setNotesOpen(false)} />}
      {saving && doc && <EbookDialog doc={doc} method={method} improving={improving} onClose={() => setSaving(false)} />}
      {assistant && <AssistantPanel doc={doc} outline={outline} onGo={goFind} bookId={book.id} pageNumber={pageNumber} pageText={pageText} explain={explain} onClose={() => setAssistant(false)} />}
    </div>
  );
}
const NO_IDS: string[] = [];

function Notice({ text }: { text: string }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return <p className="flex items-center justify-between gap-3 border-b border-line bg-raised px-4 py-1.5 text-sm">{text}<button className="btn btn-quiet min-h-8" onClick={() => setOpen(false)}>Dismiss</button></p>;
}
