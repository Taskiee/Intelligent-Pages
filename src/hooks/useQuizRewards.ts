"use client";

import { useCallback } from "react";
import { celebrate } from "@/lib/celebrate";
import type { QuizQuestion } from "@/lib/ai/quiz";
import { useRewards } from "./useRewards";

/** Pays for a finished quiz. The same quiz only pays once a day, however often it's repeated. */
export function useQuizRewards() {
  const { award } = useRewards();
  return useCallback((done: { questions: QuizQuestion[]; answers: Record<string, number> }) => {
    const key = `${done.questions.length}:${done.questions[0]?.prompt.slice(0, 60)}`;
    const right = done.questions.filter((q) => done.answers[q.id] === q.correctIndex).length;
    if (right) award("right", `right:${key}`, right);
    award("quiz", `quiz:${key}`, 1, true);
    if (right / done.questions.length >= 0.6) celebrate("big");
  }, [award]);
}
