"use client";

import { useCallback, useState } from "react";
import type { QuizQuestion } from "@/lib/quiz/fallbackGenerator";
import { generateFallbackQuiz } from "@/lib/quiz/fallbackGenerator";

export type QuizSource = { pageNumber: number; text: string };

export function useQuiz(bookId: string) {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [isFallback, setIsFallback] = useState(false);

  const generate = useCallback(
    async (sources: QuizSource[], notesText: string) => {
      setStatus("loading");
      setIsSubmitted(false);
      setAnswers({});
      setCurrent(0);
      try {
        const res = await fetch("/api/quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookId, sources, notesText }),
        });
        const data = await res.json();

        if (data.configured) {
          setQuestions(data.questions);
          setIsFallback(false);
        } else {
          setQuestions(generateFallbackQuiz([...sources.map((s) => s.text), notesText]));
          setIsFallback(true);
        }
        setStatus("ready");
      } catch {
        setQuestions(generateFallbackQuiz([...sources.map((s) => s.text), notesText]));
        setIsFallback(true);
        setStatus("ready");
      }
    },
    [bookId]
  );

  const answer = useCallback((questionId: string, optionIndex: number) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
  }, []);

  const submit = useCallback(() => setIsSubmitted(true), []);

  const missedQuestions = questions.filter((q) => answers[q.id] !== q.correctIndex);
  const score = questions.length
    ? questions.filter((q) => answers[q.id] === q.correctIndex).length
    : 0;

  return {
    questions,
    current,
    setCurrent,
    answers,
    answer,
    submit,
    isSubmitted,
    status,
    isFallback,
    generate,
    score,
    missedQuestions,
  };
}
