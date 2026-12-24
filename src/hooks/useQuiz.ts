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

export type SavedQuiz = {
  questions: QuizQuestion[];
  concepts: Concepts | null;
  range: { from: number; to: number };
  answers: Record<string, number>;
  at: number;
  submitted: boolean;
  conceptsSaved?: boolean;
  provider?: string;
};

/** One quiz per book, shared by the Quiz page and the reader's side panel. */
export function useQuiz(book: Book, pageNumber: number, getDoc: GetDoc) {
  const [quiz, setQuiz] = useStudyState<SavedQuiz | null>(book.id, "quiz", null);
  const ready = useStudyReady(book.id, "quiz");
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
        setQuiz({ questions, concepts: null, range: { from: recent.from, to: recent.to }, answers: {}, at: 0, submitted: false });
      } else {
        const data = await askForQuiz({ bookId: book.id, currentPage: pageNumber, pages: recent.pages, avoid: quiz?.questions.map((q) => q.prompt) });
        setQuiz({ questions: data.questions, concepts: data.concepts, range: data.range, provider: data.provider, answers: {}, at: 0, submitted: false });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The quiz couldn't be made. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (!quiz) return;
    setQuiz({ ...quiz, submitted: true });
    const missed = quiz.questions.filter((q) => quiz.answers[q.id] !== q.correctIndex);
    if (missed.length)
      add({ kind: "missed", title: `Review: ${pageSpan(quiz.range)}`, ...quiz.range, points: missed.map((q) => ({ text: q.prompt.replace(/\s*\n+\s*/g, " "), answer: q.options[q.correctIndex] })) });
  }

  const at = quiz ? Math.min(quiz.at, quiz.questions.length - 1) : 0;
  return {
    quiz, ready, busy, error, range, make, submit, at,
    question: quiz?.questions[at] ?? null,
    score: quiz ? quiz.questions.filter((q) => quiz.answers[q.id] === q.correctIndex).length : 0,
    unanswered: quiz ? quiz.questions.filter((q) => quiz.answers[q.id] === undefined).length : 0,
    clearError: () => setError(null),
    answer: (id: string, option: number) => quiz && setQuiz({ ...quiz, answers: { ...quiz.answers, [id]: option } }),
    goTo: (n: number) => quiz && setQuiz({ ...quiz, at: Math.max(0, Math.min(quiz.questions.length - 1, n)) }),
    restart: () => quiz && setQuiz({ ...quiz, answers: {}, at: 0, submitted: false }),
    discard: () => setQuiz(null),
    saveConcepts: () => quiz?.concepts && add({ kind: "concepts", title: quiz.concepts.title, ...quiz.range, points: quiz.concepts.points }) && setQuiz({ ...quiz, conceptsSaved: true }),
  };
}
export type Quiz = ReturnType<typeof useQuiz>;
