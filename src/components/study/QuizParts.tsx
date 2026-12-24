"use client";

import { Check, X } from "lucide-react";
import type { Quiz } from "@/hooks/useQuiz";
import { cn } from "@/lib/utils";
import { pageSpan } from "@/lib/when";

export function QuizStart({ q }: { q: Quiz }) {
  if (q.busy) return <p role="status">Writing questions from {pageSpan(q.range)}. This can take up to a minute.</p>;
  if (q.error)
    return (
      <div role="alert" className="note">
        <p>{q.error}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => q.make()}>Try again</button>
          <button className="btn" onClick={() => q.make(true)}>Use basic practice</button>
          {q.quiz && <button className="btn btn-quiet" onClick={q.clearError}>Back to last quiz</button>}
        </div>
      </div>
    );
  return (
    <>
      <p>Five questions on what you&apos;ve just read, {pageSpan(q.range)}.</p>
      <p className="mt-1 text-sm text-muted">Any you miss are saved as a revision card.</p>
      <button className="btn btn-primary mt-4" onClick={() => q.make()}>Make a quiz</button>
    </>
  );
}

export function QuizOptions({ q, large }: { q: Quiz; large?: boolean }) {
  if (!q.quiz || !q.question) return null;
  const { question } = q;
  const chosen = q.quiz.answers[question.id];
  return (
    <fieldset>
      <legend className={cn("whitespace-pre-line font-semibold leading-snug", large ? "max-w-2xl text-xl sm:text-2xl" : "text-lg")}>{question.prompt}</legend>
      <div className={cn("space-y-2.5", large ? "mt-7" : "mt-4")}>
        {question.options.map((o, i) => (
          <label key={i} className={cn("flex cursor-pointer items-start gap-4 rounded-lg border leading-snug transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent", large ? "px-5 py-4" : "px-3.5 py-3 text-[15px]", chosen === i ? "border-accent bg-raised" : "border-line bg-canvas/50 hover:bg-raised/60")}>
            <input type="radio" name={question.id} className="sr-only" checked={chosen === i} onChange={() => q.answer(question.id, i)} />
            <span className="font-semibold">{"ABCD"[i]}.</span>
            <span className="min-w-0 flex-1">{o}</span>
            {chosen === i && <Check size={18} className="mt-0.5 shrink-0" aria-label="Selected" />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function QuizResults({ q, onGo }: { q: Quiz; onGo: (page: number) => void }) {
  if (!q.quiz) return null;
  const { quiz } = q;
  const total = quiz.questions.length;
  return (
    <div>
      <h2 className="text-2xl font-semibold tracking-tight">{q.score} of {total} right</h2>
      <p className="mt-1 text-muted">{q.score === total ? `You know ${pageSpan(quiz.range)} well.` : "The ones you missed are saved in Cards."}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => q.make()}>New quiz on {pageSpan(q.range)}</button>
        {quiz.concepts && <button className="btn" disabled={quiz.conceptsSaved} onClick={q.saveConcepts}>{quiz.conceptsSaved ? "Key concepts saved" : "Save key concepts as a card"}</button>}
      </div>
      <ol className="mt-6 space-y-5">
        {quiz.questions.map((x, i) => {
          const chosen = quiz.answers[x.id];
          return (
            <li key={x.id} className="border-t border-line pt-4">
              <p className="whitespace-pre-line font-medium">{i + 1}. {x.prompt}</p>
              {chosen !== x.correctIndex && <p className="mt-2 flex gap-2 text-sm text-danger"><X size={17} className="shrink-0" />{chosen === undefined ? "Not answered" : x.options[chosen]}</p>}
              <p className="mt-1.5 flex gap-2 text-sm text-good"><Check size={17} className="shrink-0" />{x.options[x.correctIndex]}</p>
              {x.explanation && <p className="mt-2 text-sm text-muted">{x.explanation}</p>}
              {x.page && <button className="link mt-1.5 text-sm" onClick={() => onGo(x.page!)}>Go to page {x.page}</button>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
