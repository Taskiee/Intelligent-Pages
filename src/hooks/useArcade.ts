"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useWorkspace } from "@/components/shell/Workspace";
import { buildBank, type ArcadeQuestion, type BankQuiz } from "@/lib/arcade/bank";
import type { Lesson } from "@/lib/lesson";
import { useStudyState } from "@/lib/study/store";
import { createClient } from "@/lib/supabase/client";
import type { SavedQuiz } from "./useQuiz";
import { useReview } from "./useReview";
import { useSessions } from "./useSessions";

export const GAMES = {
  football: { name: "Flick Football", hint: "Flick the ball past the keeper. Every shot brings a question.", touch: "Flick up towards the goal. A longer flick goes higher, and a curved one bends.", keys: "Arrow keys aim, Space shoots. Or flick with the mouse." },
  racing: { name: "Rush Hour", hint: "Weave through traffic. Crash, and a right answer gives you a boost.", touch: "Slide your finger left and right to steer.", keys: "Left and right arrow keys steer. Or hold the mouse button and move." },
  runner: { name: "Campus Run", hint: "Dodge, jump and slide. Trip, and a right answer keeps you going.", touch: "Swipe left, right, up to jump and down to slide.", keys: "Arrow keys: left, right, up to jump, down to slide." },
} as const;
export type GameId = keyof typeof GAMES;
export type Best = Partial<Record<GameId, { best: number; plays: number }>>;
const NONE: Best = {};

export function useBest() {
  const [best, setBest] = useStudyState<Best>("global", "arcade", NONE);
  const record = useCallback((game: GameId, score: number) => setBest((prev) => ({ ...prev, [game]: { best: Math.max(prev[game]?.best ?? 0, score), plays: (prev[game]?.plays ?? 0) + 1 } })), [setBest]);
  return { best, record };
}

/** All the questions there are to play with, loaded before a game starts so nothing waits in the middle. */
export function useBank() {
  const { books } = useWorkspace();
  const { sessions, ready } = useSessions();
  const { items } = useReview();
  const [saved, setSaved] = useState<{ scope: string; key: string; value: unknown }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await createClient().from("study_state").select("scope, key, value").or('key.eq.quiz,key.like."quizSession:*",key.like."lesson:*"');
    setFailed(!!error);
    setSaved((prev) => data ?? prev ?? []);
  }, []);
  useEffect(() => void load(), [load]);
  const questions = useMemo<ArcadeQuestion[]>(() => {
    if (!saved || !ready) return [];
    const quizzes = saved.flatMap((s): BankQuiz[] => {
      const lesson = s.key.startsWith("lesson:") ? (s.value as Lesson | null) : null;
      const quiz = lesson ? lesson.quiz : (s.value as SavedQuiz | null);
      if (!quiz?.questions?.length) return [];
      const session = sessions.find((x) => `quizSession:${x.id}` === s.key);
      const bookId = s.key === "quiz" ? s.scope : session?.bookId;
      const source = books.find((b) => b.id === bookId)?.title ?? session?.title ?? lesson?.title;
      return source ? [{ source, bookId, questions: quiz.questions, answers: quiz.answers ?? {} }] : [];
    });
    return buildBank(quizzes, items.map((i) => i.question));
  }, [saved, ready, sessions, books, items]);
  return { questions, loading: !saved || !ready, failed, reload: load };
}
