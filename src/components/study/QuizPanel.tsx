"use client";

import { useCallback } from "react";
import { useQuiz } from "@/hooks/useQuiz";
import type { BookDocument } from "@/lib/document/book";
import { pageSpan } from "@/lib/when";
import { QuizOptions, QuizResults, QuizStart } from "./QuizParts";

export default function QuizPanel({ doc, pageNumber, onGo }: { doc: BookDocument; pageNumber: number; onGo: (page: number) => void }) {
  const q = useQuiz(doc.book, pageNumber, useCallback(async () => doc, [doc]));
  if (!q.quiz || q.busy || q.error) return <div className="p-4"><QuizStart q={q} /></div>;
  if (q.quiz.submitted) return <div className="p-4"><QuizResults q={q} onGo={onGo} /></div>;
  const last = q.at === q.quiz.questions.length - 1;
  return (
    <div className="p-4">
      <p className="mb-3 text-sm text-muted">Question {q.at + 1} of {q.quiz.questions.length}, from {pageSpan(q.quiz.range)}{q.question?.kind === "text-based" && ". Basic practice, made without AI."}</p>
      <QuizOptions q={q} />
      <div className="mt-4 flex justify-between gap-2">
        <button className="btn" disabled={q.at === 0} onClick={() => q.goTo(q.at - 1)}>Previous</button>
        {last ? <button className="btn btn-primary" onClick={q.submit}>See results{q.unanswered > 0 && ` (${q.unanswered} unanswered)`}</button> : <button className="btn btn-primary" onClick={() => q.goTo(q.at + 1)}>Next</button>}
      </div>
      <button className="mt-5 text-sm text-muted hover:text-ink hover:underline" onClick={q.discard}>Discard this quiz</button>
    </div>
  );
}
