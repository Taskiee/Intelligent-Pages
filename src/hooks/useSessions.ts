"use client";

import { useCallback } from "react";
import { forgetStudyState, putStudyState, useStudyReady, useStudyState } from "@/lib/study/store";
import { forgetPictures } from "@/lib/quiz/pictures";
import { useQuizRewards } from "./useQuizRewards";
import { useReview } from "./useReview";
import { playQuiz, quizAnswered, quizScore, type QuizMode, type SavedQuiz } from "./useQuiz";

/** One line in the list of quizzes. The questions and answers are kept separately, so the list stays quick. */
export type Session = {
  id: string;
  title: string;
  /** Missing for quizzes from an uploaded question paper. */
  bookId?: string;
  range?: { from: number; to: number };
  mode: QuizMode;
  total: number;
  answered: number;
  done: boolean;
  score: number;
  /** When it was finished, or last worked on. Null when that wasn't recorded. */
  at: string | null;
  /** Where its pictures are kept. */
  pictures?: string;
};
const NONE: Session[] = [];
const keyOf = (id: string) => `quizSession:${id}`;
const summary = (quiz: SavedQuiz) => ({ mode: quiz.mode ?? "full", total: quiz.questions.length, answered: quizAnswered(quiz), done: quiz.submitted, score: quiz.submitted ? quizScore(quiz) : 0 });

/** Every finished quiz, plus uploaded papers still in progress. Newest first. */
export function useSessions() {
  const [sessions, setSessions] = useStudyState<Session[]>("global", "quizSessions", NONE);
  const ready = useStudyReady("global", "quizSessions");
  const record = useCallback((quiz: SavedQuiz, from: { title: string; bookId?: string }, old = false): string => {
    const id = crypto.randomUUID();
    putStudyState("global", keyOf(id), { ...quiz, closed: false, sessionId: id });
    const entry: Session = { id, ...from, ...(quiz.range ? { range: quiz.range } : {}), ...summary(quiz), ...(quiz.pictures ? { pictures: quiz.pictures } : {}), at: old ? null : new Date().toISOString() };
    setSessions((prev) => (old ? [...prev, entry] : [entry, ...prev]));
    return id;
  }, [setSessions]);
  const remove = useCallback((id: string) => {
    setSessions((prev) => {
      const left = prev.filter((s) => s.id !== id);
      // Another go at the same paper shares its pictures.
      const pictures = prev.find((s) => s.id === id)?.pictures;
      if (pictures && !left.some((s) => s.pictures === pictures)) void forgetPictures(pictures);
      return left;
    });
    void forgetStudyState("global", keyOf(id));
  }, [setSessions]);
  return { sessions, ready, record, remove };
}

/** One quiz from the list, to continue or look back at. */
export function useSession(id: string) {
  const [quiz, setQuiz] = useStudyState<SavedQuiz | null>("global", keyOf(id), null);
  const ready = useStudyReady("global", keyOf(id));
  const [sessions, setSessions] = useStudyState<Session[]>("global", "quizSessions", NONE);
  const { add: revise } = useReview();
  const reward = useQuizRewards();
  const session = sessions.find((s) => s.id === id) ?? null;
  const update = (next: SavedQuiz) => {
    setQuiz(next);
    // Moving between questions doesn't change the list.
    if (next.answers !== quiz?.answers || next.submitted !== quiz?.submitted)
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, ...summary(next), at: new Date().toISOString() } : s)));
  };
  const finish = (done: SavedQuiz) => {
    reward(done);
    revise(done.questions.filter((q) => done.answers[q.id] !== q.correctIndex).map((q) => ({ question: q.prompt, answer: q.options[q.correctIndex], source: session?.title ?? "Your quiz", bookId: session?.bookId, page: q.page })));
    return done;
  };
  return { ready, quiz, session, play: quiz && playQuiz(quiz, update, finish), update };
}
