"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Book } from "@/lib/types/database.types";
import { createClient } from "@/lib/supabase/client";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { usePageText, type ExtractionMode } from "@/hooks/usePageText";
import { useReadAloud } from "@/hooks/useReadAloud";
import { useNotes } from "@/hooks/useNotes";
import PdfCanvas from "./PdfCanvas";
import TextPanel from "./TextPanel";
import ExtractionModeToggle from "./ExtractionModeToggle";
import ReadAloudControls from "@/components/read-aloud/ReadAloudControls";
import NotesPanel from "@/components/notes/NotesPanel";
import FocusMode from "@/components/focus/FocusMode";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { useFlashcards } from "@/hooks/useFlashcards";
import { cn } from "@/lib/utils";

export default function ReaderShell({ book, fileUrl }: { book: Book; fileUrl: string | null }) {
  const supabase = createClient();
  const { pdf, isLoading, error } = usePdfDocument(fileUrl);
  const [pageNumber, setPageNumber] = useState(book.last_page || 1);
  const [extractionMode, setExtractionMode] = useState<ExtractionMode>("standard");
  const pageState = usePageText(book.id, pdf, pageNumber, extractionMode);
  const readAloud = useReadAloud(pageState.text ?? "");
  const notes = useNotes(book.id);
  const notesEditorRef = useRef<HTMLDivElement>(null);
  const flashcards = useFlashcards(`flashcards:${book.id}`);

  const [notesModeActive, setNotesModeActive] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [highlightColor, setHighlightColor] = useState("#fde68a");
  const [lastCapturedSelection, setLastCapturedSelection] = useState<string | null>(null);
  const sessionPages = useRef(new Map<number, string>());

  useEffect(() => {
    const savedColor = localStorage.getItem(`highlight-color:${book.id}`);
    if (savedColor) setHighlightColor(savedColor);
    const savedMode = localStorage.getItem(`extraction-mode:${book.id}`);
    if (savedMode === "gemini" || savedMode === "standard") setExtractionMode(savedMode);
  }, [book.id]);

  useEffect(() => {
    localStorage.setItem(`highlight-color:${book.id}`, highlightColor);
  }, [book.id, highlightColor]);

  function handleExtractionModeChange(mode: ExtractionMode) {
    setExtractionMode(mode);
    localStorage.setItem(`extraction-mode:${book.id}`, mode);
  }

  // Persist last_page + reading_progress on page change.
  useEffect(() => {
    if (pageState.status !== "ready") return;
    sessionPages.current.set(pageNumber, pageState.text ?? "");

    supabase.from("books").update({ last_page: pageNumber }).eq("id", book.id).then(() => {});

    const pagesCompleted = Math.max(pageNumber, sessionPages.current.size);
    const percentage = Math.min(100, Math.round((pageNumber / book.page_count) * 100 * 100) / 100);
    supabase
      .from("reading_progress")
      .upsert(
        { book_id: book.id, user_id: book.user_id, pages_completed: pagesCompleted, percentage },
        { onConflict: "book_id" }
      )
      .then(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageNumber, pageState.status]);

  function handleSentencesSelected(paragraphs: string[]) {
    notes.insertCapturedText(paragraphs, notesEditorRef.current);
    setLastCapturedSelection(paragraphs.join("\n\n"));
    flashcards.addFromNoteBlocks(paragraphs);
  }

  function goToPage(next: number) {
    if (next < 1 || next > book.page_count) return;
    readAloud.stop();
    setPageNumber(next);
  }

  /** Notes Mode off closes the floating notes box; turning it back on reopens it. */
  function toggleNotesMode() {
    setNotesModeActive((v) => !v);
  }

  if (error) {
    return <div className="p-10 text-center text-red-600 dark:text-red-400">Couldn&apos;t load this PDF: {error}</div>;
  }
  if (isLoading || !pdf) {
    return <div className="p-10 text-center text-ink/50 dark:text-neutral-500">Loading PDF…</div>;
  }

  // Book page and transcript panel always split the available width evenly
  // (50/50) — this grid is unaffected by whether the AI Assistant is open,
  // since that's a floating overlay now rather than a docked column.
  const readingSurface = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ReadAloudControls
          isPlaying={readAloud.isPlaying}
          isPaused={readAloud.isPaused}
          speed={readAloud.speed}
          highlightColor={highlightColor}
          onPlay={readAloud.play}
          onPause={readAloud.pause}
          onResume={readAloud.resume}
          onStop={readAloud.stop}
          onRewind={() => readAloud.rewind(10)}
          onSkipForward={() => readAloud.skipForward(10)}
          onSpeedChange={readAloud.setSpeed}
          onColorChange={setHighlightColor}
        />
      </div>
      <ExtractionModeToggle mode={extractionMode} onChange={handleExtractionModeChange} />
      <div className="grid grid-cols-2 gap-3">
        <PdfCanvas pdf={pdf} pageNumber={pageNumber} />
        <div className="overflow-auto rounded-lg border border-line bg-white dark:border-neutral-700 dark:bg-neutral-900">
          <TextPanel
            pageState={pageState}
            activeSentenceIndex={readAloud.sentenceIndex}
            isSpeaking={readAloud.isPlaying}
            wordHighlight={readAloud.wordHighlight}
            supportsWordBoundary={readAloud.supportsWordBoundary}
            notesModeActive={notesModeActive}
            highlightColor={highlightColor}
            onSentencesSelected={handleSentencesSelected}
          />
        </div>
      </div>
      <div className="flex items-center justify-between">
        <button
          onClick={() => goToPage(pageNumber - 1)}
          disabled={pageNumber <= 1}
          className="focus-ring rounded-md border border-line px-3 py-1.5 text-sm text-ink/70 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300"
        >
          ← Previous
        </button>
        <span className="text-sm text-ink/50 dark:text-neutral-500">
          Page {pageNumber} of {book.page_count}
        </span>
        <button
          onClick={() => goToPage(pageNumber + 1)}
          disabled={pageNumber >= book.page_count}
          className="focus-ring rounded-md border border-line px-3 py-1.5 text-sm text-ink/70 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300"
        >
          Next →
        </button>
      </div>
    </div>
  );

  const toolbar = (
    <div className="mx-auto flex max-w-6xl items-center justify-between px-6 pt-6">
      <Link href="/library" className="focus-ring text-sm text-ink/60 hover:text-ink dark:text-neutral-400 dark:hover:text-neutral-100">
        ← Library
      </Link>
      <h1 className="line-clamp-1 font-serif text-lg text-ink dark:text-neutral-100">{book.title}</h1>
      <div className="flex items-center gap-2">
        <button
          onClick={toggleNotesMode}
          className={cn(
            "focus-ring rounded-md border px-3 py-1.5 text-sm",
            notesModeActive
              ? "border-accent bg-accent/10 text-accent dark:border-accent-dark dark:bg-accent-dark/10 dark:text-accent-dark"
              : "border-line text-ink/60 dark:border-neutral-700 dark:text-neutral-400"
          )}
        >
          Notes Mode {notesModeActive ? "On" : "Off"}
        </button>
        <button
          onClick={() => setFocusMode((v) => !v)}
          className={cn(
            "focus-ring rounded-md border px-3 py-1.5 text-sm",
            focusMode
              ? "border-accent bg-accent/10 text-accent dark:border-accent-dark dark:bg-accent-dark/10 dark:text-accent-dark"
              : "border-line text-ink/60 dark:border-neutral-700 dark:text-neutral-400"
          )}
        >
          {focusMode ? "Exit Focus Mode" : "Focus Mode"}
        </button>
        <ThemeToggle />
      </div>
    </div>
  );

  const quizSources = Array.from(sessionPages.current.entries()).map(([n, text]) => ({ pageNumber: n, text }));

  if (focusMode) {
    return (
      <div>
        {toolbar}
        <FocusMode
          readingSurface={readingSurface}
          bookId={book.id}
          pageNumber={pageNumber}
          pageText={pageState.text ?? ""}
          notesHtml={notes.html}
          notesStatus={notes.status}
          onNotesChange={notes.updateHtml}
          notesEditorRef={notesEditorRef}
          lastCapturedSelection={lastCapturedSelection}
          quizSources={quizSources}
        />
      </div>
    );
  }

  return (
    <div>
      {toolbar}
      <div className="mx-auto max-w-6xl px-6 py-6">{readingSurface}</div>

      {notesModeActive && (
        <NotesPanel
          title="Notes"
          html={notes.html}
          status={notes.status}
          onChange={notes.updateHtml}
          editorRef={notesEditorRef}
          onClose={() => setNotesModeActive(false)}
        />
      )}
    </div>
  );
}
