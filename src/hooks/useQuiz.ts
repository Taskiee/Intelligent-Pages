"use client";

import { useCallback, useState } from "react";
import { askForQuiz, recentPages } from "@/components/study/recentPages";
import type { Concepts, QuizQuestion } from "@/lib/ai/quiz";
import { generateFallbackQuiz } from "@/lib/quiz/fallbackGenerator";
import { quizPageRange } from "@/lib/study/rules";
import { useStudyReady, useStudyState } from "@/lib/study/store";
import type { Book } from "@/lib/types/database.types";
import { pageSpan } from "@/lib/when";
import { useCards } from "./useCards";
import { useQuizRewards } from "./useQuizRewards";
import { useReview } from "./useReview";
import type { GetDoc } from "./useLazyDoc";
import { useSessions } from "./useSessions";

/** "one": each answer is marked straight away. "full": nothing is marked until the end. */
export type QuizMode = "one" | "full";

export type SavedQuiz = {
  /** Missing on quizzes made before there was a choice; those are marked at the end. */
  mode?: QuizMode;
  questions: QuizQuestion[];
  concepts: Concepts | null;
  /** Null for quizzes made from an uploaded question paper. */
  range: { from: number; to: number } | null;
  answers: Record<string, number>;
  at: number;
  submitted: boolean;
  /** Put away for now. It can be opened again until a new one is made. */
  closed?: boolean;
  conceptsSaved?: boolean;
  provider?: string;
  /** Its entry in the list of previous quizzes, once finished. */
  sessionId?: string;
};
type SetQuiz = (next: SavedQuiz) => void;

export const useQuizMode = () => useStudyState<QuizMode>("global", "quizMode", "full");
export const quizScore = (quiz: SavedQuiz) => quiz.questions.filter((q) => quiz.answers[q.id] === q.correctIndex).length;
export const quizAnswered = (quiz: SavedQuiz) => quiz.questions.filter((q) => quiz.answers[q.id] !== undefined).length;

/** Playing a quiz, wherever it is kept. */
export function playQuiz(quiz: SavedQuiz, setQuiz: SetQuiz, onFinish: (done: SavedQuiz) => SavedQuiz) {
  const at = Math.min(quiz.at, quiz.questions.length - 1);
  const nextOpen = quiz.questions.findIndex((q) => quiz.answers[q.id] === undefined);
  return {
    quiz, at, nextOpen,
    question: quiz.questions[at],
    unanswered: quiz.questions.length - quizAnswered(quiz),
    answer(id: string, option: number) {
      if (quiz.submitted) return;
      // The right answer is already showing, so a One shot answer is final.
      if (quiz.mode === "one" && quiz.answers[id] !== undefined) return;
      setQuiz({ ...quiz, answers: { ...quiz.answers, [id]: option } });
    },
    goTo: (n: number) => setQuiz({ ...quiz, at: Math.max(0, Math.min(quiz.questions.length - 1, n)) }),
    /** Results open only once every question has an answer. */
    submit() {
      if (!quiz.submitted && nextOpen < 0) setQuiz(onFinish({ ...quiz, submitted: true }));
    },
  };
}
export type Play = ReturnType<typeof playQuiz>;

/** One quiz per book, shared by the Quiz page and the reader's side panel. */
export function useQuiz(book: Book, pageNumber: number, getDoc: GetDoc) {
  const [quiz, setQuiz] = useStudyState<SavedQuiz | null>(book.id, "quiz", null);
  const ready = useStudyReady(book.id, "quiz");
  const [mode, setMode] = useQuizMode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { add } = useCards(book.id);
  const { record } = useSessions();
  const { add: revise } = useReview();
  const reward = useQuizRewards();
  const range = quizPageRange(pageNumber);

  /** True when a quiz is ready to play. */
  async function make(basic = false): Promise<boolean> {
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
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "The quiz couldn't be made. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function finish(done: SavedQuiz): SavedQuiz {
    reward(done);
    const missed = done.questions.filter((q) => done.answers[q.id] !== q.correctIndex);
    revise(missed.map((q) => ({ question: q.prompt, answer: q.options[q.correctIndex], source: book.title, bookId: book.id, page: q.page ?? done.range?.from })));
    if (missed.length && done.range)
      add({ kind: "missed", title: `Review: ${pageSpan(done.range)}`, ...done.range, points: missed.map((q) => ({ text: q.prompt.replace(/\s*\n+\s*/g, " "), answer: q.options[q.correctIndex] })) });
    return { ...done, sessionId: record(done, { title: book.title, bookId: book.id }) };
  }

  /** Finished before results were kept: add it to the list now. */
  const keepOld = useCallback(() => {
    if (quiz?.submitted && !quiz.sessionId) setQuiz({ ...quiz, sessionId: record(quiz, { title: book.title, bookId: book.id }, true) });
  }, [quiz, setQuiz, record, book.title, book.id]);

  return {
    quiz, ready, busy, error, range, mode, setMode, make, keepOld,
    play: quiz && playQuiz(quiz, setQuiz, finish),
    clearError: () => setError(null),
    restart: () => quiz && setQuiz({ ...quiz, mode, answers: {}, at: 0, submitted: false, closed: false, sessionId: undefined }),
    close: () => quiz && setQuiz({ ...quiz, closed: true }),
    /** Opens it again. The answer choice can still change if nothing has been answered. */
    reopen: () => quiz && setQuiz({ ...quiz, closed: false, mode: Object.keys(quiz.answers).length ? quiz.mode : mode }),
    saveConcepts: () => quiz?.concepts && quiz.range && add({ kind: "concepts", title: quiz.concepts.title, ...quiz.range, points: quiz.concepts.points }) && setQuiz({ ...quiz, conceptsSaved: true }),
  };
}
export type Quiz = ReturnType<typeof useQuiz>;
