"use client";

import { useEffect } from "react";
import { useQuiz, type QuizSource } from "@/hooks/useQuiz";
import { useFlashcards } from "@/hooks/useFlashcards";
import { cn } from "@/lib/utils";

export default function QuizPanel({
  bookId,
  sources,
  notesText,
}: {
  bookId: string;
  sources: QuizSource[];
  notesText: string;
}) {
  const quiz = useQuiz(bookId);
  const flashcards = useFlashcards(`flashcards:${bookId}`);

  useEffect(() => {
    if (quiz.isSubmitted && quiz.missedQuestions.length) {
      flashcards.addFromMissedQuestions(
        quiz.missedQuestions.map((q) => ({ prompt: q.prompt, explanation: q.explanation }))
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.isSubmitted]);

  if (quiz.status === "idle") {
    return (
      <div className="rounded-lg border border-line bg-white p-6 text-center dark:border-neutral-700 dark:bg-neutral-900">
        <p className="mb-4 text-sm text-ink/60 dark:text-neutral-400">
          Generates from the {sources.length} page{sources.length === 1 ? "" : "s"} you&apos;ve opened this session, plus your notes.
        </p>
        <button
          onClick={() => quiz.generate(sources, notesText)}
          disabled={!sources.length}
          className="focus-ring rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/90 disabled:opacity-50 dark:bg-accent-dark dark:hover:bg-accent-dark/90"
        >
          {sources.length ? "Generate quiz" : "Read a page first"}
        </button>
      </div>
    );
  }

  if (quiz.status === "loading") {
    return <div className="rounded-lg border border-line bg-white p-6 text-center text-sm text-ink/60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400">Generating quiz…</div>;
  }

  if (quiz.isSubmitted) {
    return (
      <div className="rounded-lg border border-line bg-white p-5 dark:border-neutral-700 dark:bg-neutral-900">
        <h3 className="font-serif text-lg text-ink dark:text-neutral-100">
          Score: {quiz.score} / {quiz.questions.length}
        </h3>
        <div className="mt-4 space-y-4">
          {quiz.questions.map((q, i) => {
            const userAnswer = quiz.answers[q.id];
            const correct = userAnswer === q.correctIndex;
            return (
              <div key={q.id} className="border-t border-line pt-3 dark:border-neutral-700">
                <p className="text-sm font-medium text-ink dark:text-neutral-100">
                  {i + 1}. {q.prompt}
                </p>
                <p className={cn("mt-1 text-sm", correct ? "text-accent dark:text-accent-dark" : "text-red-600 dark:text-red-400")}>
                  Your answer: {q.options[userAnswer] ?? "—"} {correct ? "✓" : "✗"}
                </p>
                {!correct && <p className="text-sm text-ink/60 dark:text-neutral-400">Correct: {q.options[q.correctIndex]}</p>}
                <p className="mt-1 text-xs text-ink/50 dark:text-neutral-500">{q.explanation}</p>
              </div>
            );
          })}
        </div>
        <button
          onClick={() => quiz.generate(sources, notesText)}
          className="focus-ring mt-4 rounded-md border border-line px-3 py-1.5 text-sm text-ink/70 hover:bg-paper dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
        >
          Generate a new quiz
        </button>
      </div>
    );
  }

  const q = quiz.questions[quiz.current];
  if (!q) return null;

  return (
    <div className="rounded-lg border border-line bg-white p-5 dark:border-neutral-700 dark:bg-neutral-900">
      <div className="mb-3 flex items-center justify-between text-xs text-ink/50 dark:text-neutral-500">
        <span>
          Question {quiz.current + 1} of {quiz.questions.length}
        </span>
        {quiz.isFallback && (
          <span className="rounded-full bg-accent2/10 px-2 py-0.5 font-medium text-accent2 dark:bg-accent2-dark/10 dark:text-accent2-dark">
            Text-based practice (no AI configured)
          </span>
        )}
      </div>
      <p className="whitespace-pre-line font-serif text-base text-ink dark:text-neutral-100">{q.prompt}</p>
      <div className="mt-4 space-y-2">
        {q.options.map((opt, i) => (
          <button
            key={i}
            onClick={() => quiz.answer(q.id, i)}
            className={cn(
              "focus-ring block w-full rounded-md border px-3 py-2 text-left text-sm",
              quiz.answers[q.id] === i ? "border-accent bg-accent/10 dark:border-accent-dark dark:bg-accent-dark/10" : "border-line hover:bg-paper dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            )}
          >
            {opt}
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-between">
        <button
          disabled={quiz.current === 0}
          onClick={() => quiz.setCurrent(quiz.current - 1)}
          className="focus-ring rounded-md border border-line px-3 py-1.5 text-sm text-ink/70 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300"
        >
          Previous
        </button>
        {quiz.current < quiz.questions.length - 1 ? (
          <button
            onClick={() => quiz.setCurrent(quiz.current + 1)}
            className="focus-ring rounded-md bg-accent px-3 py-1.5 text-sm text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90"
          >
            Next
          </button>
        ) : (
          <button
            onClick={quiz.submit}
            className="focus-ring rounded-md bg-accent px-3 py-1.5 text-sm text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90"
          >
            Submit
          </button>
        )}
      </div>
    </div>
  );
}
