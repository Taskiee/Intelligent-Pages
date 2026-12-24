"use client";

import { useState } from "react";
import { askForQuiz, recentPages } from "@/components/study/recentPages";
import type { Concepts, QuizQuestion } from "@/lib/ai/quiz";
import { generateFallbackQuiz } from "@/lib/quiz/fallbackGenerator";
import { quizPageRange } from "@/lib/study/rules";
import { useStudyReady, useStudyState } from "@/lib/study/store";
import type { Book } from "@/lib/types/database.types";
import { pageSpan } from "@/lib/when";
import { useCards } from "./useCards";
import type { GetDoc } from "./useLazyDoc";

/** "one": each answer is marked straight away. "full": nothing is marked until the end. */
export type QuizMode = "one" | "full";

export type SavedQuiz = {
  /** Missing on quizzes made before there was a choice; those are marked at the end. */
  mode?: QuizMode;
  questions: QuizQuestion[];
  concepts: Concepts | null;
  range: { from: number; to: number };
  answers: Record<string, number>;
  at: number;
  submitted: boolean;
  /** Put away for now. It can be opened again until a new one is made. */
  closed?: boolean;
  conceptsSaved?: boolean;
  provider?: string;
};

/** One quiz per book, shared by the Quiz page and the reader's side panel. */
export function useQuiz(book: Book, pageNumber: number, getDoc: GetDoc) {
  const [quiz, setQuiz] = useStudyState<SavedQuiz | null>(book.id, "quiz", null);
  const ready = useStudyReady(book.id, "quiz");
  const [mode, setMode] = useStudyState<QuizMode>("global", "quizMode", "full");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { add } = useCards(book.id);
  const range = quizPageRange(pageNumber);

  async function make(basic = false) {
    setBusy(true);
    setError(null);
    try {
      const recent = await recentPages(await getDoc(), pageNumber);
      if (basic) {
        const questions = generateFallbackQuiz(recent.pages.map((p) => p.text), 5);
        if (!questions.length) throw new Error("These pages don't have enough text for practice questions.");
        setQuiz({ mode, questions, concepts: null, range: { from: recent.from, to: recent.to }, answers: {}, at: 0, submitted: false });
      } else {
        const data = await askForQuiz({ bookId: book.id, currentPage: pageNumber, pages: recent.pages, avoid: quiz?.questions.map((q) => q.prompt) });
        setQuiz({ mode, questions: data.questions, concepts: data.concepts, range: data.range, provider: data.provider, answers: {}, at: 0, submitted: false });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The quiz couldn't be made. Try again.");
    } finally {
      setBusy(false);
    }
  }

  /** Results open only once every question has an answer. */
  function submit() {
    if (!quiz || quiz.submitted || quiz.questions.some((q) => quiz.answers[q.id] === undefined)) return;
    setQuiz({ ...quiz, submitted: true });
    const missed = quiz.questions.filter((q) => quiz.answers[q.id] !== q.correctIndex);
    if (missed.length)
      add({ kind: "missed", title: `Review: ${pageSpan(quiz.range)}`, ...quiz.range, points: missed.map((q) => ({ text: q.prompt.replace(/\s*\n+\s*/g, " "), answer: q.options[q.correctIndex] })) });
  }

  function answer(id: string, option: number) {
    if (!quiz || quiz.submitted) return;
    // The right answer is already showing, so a One shot answer is final.
    if (quiz.mode === "one" && quiz.answers[id] !== undefined) return;
    setQuiz({ ...quiz, answers: { ...quiz.answers, [id]: option } });
  }

  const at = quiz ? Math.min(quiz.at, quiz.questions.length - 1) : 0;
  return {
    quiz, ready, busy, error, range, mode, setMode, make, submit, answer, at,
    question: quiz?.questions[at] ?? null,
    score: quiz ? quiz.questions.filter((q) => quiz.answers[q.id] === q.correctIndex).length : 0,
    /** The first question still waiting for an answer, or -1. */
    nextOpen: quiz ? quiz.questions.findIndex((q) => quiz.answers[q.id] === undefined) : -1,
    unanswered: quiz ? quiz.questions.filter((q) => quiz.answers[q.id] === undefined).length : 0,
    clearError: () => setError(null),
    goTo: (n: number) => quiz && setQuiz({ ...quiz, at: Math.max(0, Math.min(quiz.questions.length - 1, n)) }),
    restart: () => quiz && setQuiz({ ...quiz, mode, answers: {}, at: 0, submitted: false, closed: false }),
    close: () => quiz && setQuiz({ ...quiz, closed: true }),
    /** Opens it again. The answer choice can still change if nothing has been answered. */
    reopen: () => quiz && setQuiz({ ...quiz, closed: false, mode: Object.keys(quiz.answers).length ? quiz.mode : mode }),
    saveConcepts: () => quiz?.concepts && add({ kind: "concepts", title: quiz.concepts.title, ...quiz.range, points: quiz.concepts.points }) && setQuiz({ ...quiz, conceptsSaved: true }),
  };
}
export type Quiz = ReturnType<typeof useQuiz>;
