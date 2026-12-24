"use client";

import { useCallback } from "react";
import { useQuiz } from "@/hooks/useQuiz";
import type { BookDocument } from "@/lib/document/book";
import { pageSpan } from "@/lib/when";
import { CloseQuiz, MODES, QuizForward, QuizLeft, QuizOptions, QuizResults, QuizStart } from "./QuizParts";

export default function QuizPanel({ doc, pageNumber, onGo }: { doc: BookDocument; pageNumber: number; onGo: (page: number) => void }) {
  const q = useQuiz(doc.book, pageNumber, useCallback(async () => doc, [doc]));
  if (!q.quiz || q.quiz.closed || q.busy || q.error) return <div className="p-4"><QuizStart q={q} /></div>;
  if (q.quiz.submitted) return <div className="p-4"><QuizResults q={q} onGo={onGo} /></div>;
  return (
    <div className="p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
      <p className="text-sm text-muted">Question {q.at + 1} of {q.quiz.questions.length}, from {pageSpan(q.quiz.range)}. {MODES[q.quiz.mode ?? "full"].name}{q.question?.kind === "text-based" && ". Basic practice, made without AI."}</p>
      <CloseQuiz q={q} />
      </div>
      <QuizOptions q={q} onGo={onGo} />
      <div className="mt-4 flex justify-between gap-2">
        <button className="btn" disabled={q.at === 0} onClick={() => q.goTo(q.at - 1)}>Previous</button>
        <QuizForward q={q} />
      </div>
      <QuizLeft q={q} />
    </div>
  );
}
