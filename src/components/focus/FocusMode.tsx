"use client";

import { useState } from "react";
import NotesPanel from "@/components/notes/NotesPanel";
import FloatingAssistant from "@/components/assistant/FloatingAssistant";
import CountdownTimer from "@/components/timer/CountdownTimer";
import TaskSequencer from "@/components/tasks/TaskSequencer";
import QuizPanel from "@/components/quiz/QuizPanel";
import FlashcardsPanel from "@/components/flashcards/FlashcardsPanel";
import type { QuizSource } from "@/hooks/useQuiz";
import { cn } from "@/lib/utils";

type Tab = "notes" | "timer" | "tasks" | "quiz" | "flashcards";

const TABS: { id: Tab; label: string }[] = [
  { id: "notes", label: "Notes" },
  { id: "timer", label: "Timer" },
  { id: "tasks", label: "Tasks" },
  { id: "quiz", label: "Quiz" },
  { id: "flashcards", label: "Cards" },
];

type Props = {
  readingSurface: React.ReactNode;
  bookId: string;
  pageNumber: number;
  pageText: string;
  notesHtml: string;
  notesStatus: string;
  onNotesChange: (html: string) => void;
  notesEditorRef: React.RefObject<HTMLDivElement>;
  lastCapturedSelection: string | null;
  quizSources: QuizSource[];
};

/**
 * Distraction-free layout: reading surface on the left (book page + text
 * panel each get their natural share of the width — see ReaderShell),
 * study tools (Notes/Timer/Tasks/Quiz/Flashcards) docked on the right.
 * The AI Assistant is deliberately NOT one of these docked tabs — it's a
 * floating chat bubble (see FloatingAssistant) so it never competes for
 * layout width with the reading surface, and only takes over the screen
 * when the reader actually opens it.
 */
export default function FocusMode({
  readingSurface,
  bookId,
  pageNumber,
  pageText,
  notesHtml,
  notesStatus,
  onNotesChange,
  notesEditorRef,
  lastCapturedSelection,
  quizSources,
}: Props) {
  const [tab, setTab] = useState<Tab>("notes");

  return (
    <div className="grid h-[calc(100vh-73px)] grid-cols-[1fr_340px] gap-4 p-4">
      <div className="min-h-0 overflow-auto">{readingSurface}</div>

      <div className="flex min-h-0 flex-col">
        <div className="mb-2 grid grid-cols-5 gap-1 rounded-md bg-line/60 p-1 dark:bg-neutral-800">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "focus-ring rounded px-1.5 py-1.5 text-xs font-medium",
                tab === t.id
                  ? "bg-white text-ink shadow-sm dark:bg-neutral-700 dark:text-neutral-100"
                  : "text-ink/50 dark:text-neutral-400"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {tab === "notes" && (
            <NotesPanel
              title="Notes"
              html={notesHtml}
              status={notesStatus}
              onChange={onNotesChange}
              editorRef={notesEditorRef}
              docked
            />
          )}
          {tab === "timer" && <CountdownTimer storageKey={`timer:${bookId}`} />}
          {tab === "tasks" && <TaskSequencer storageKey={`tasks:${bookId}`} />}
          {tab === "quiz" && <QuizPanel bookId={bookId} sources={quizSources} notesText={notesHtml} />}
          {tab === "flashcards" && <FlashcardsPanel bookId={bookId} />}
        </div>
      </div>

      <FloatingAssistant
        bookId={bookId}
        pageNumber={pageNumber}
        pageText={pageText}
        lastCapturedSelection={lastCapturedSelection}
      />
    </div>
  );
}
