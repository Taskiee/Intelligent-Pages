"use client";

import { ArrowRight, Check, X } from "lucide-react";
import type { Quiz, QuizMode } from "@/hooks/useQuiz";
import { cn } from "@/lib/utils";
import { pageSpan } from "@/lib/when";

export const MODES: Record<QuizMode, { name: string; hint: string }> = {
  one: { name: "One shot", hint: "See the answer right after each question." },
  full: { name: "Full shot", hint: "Answer every question, then see all the answers together." },
};

function ModePicker({ q }: { q: Quiz }) {
  return (
    <div className="max-w-sm">
      <label className="block text-sm text-muted" htmlFor="quiz-mode">When do you want the answers?</label>
      <select id="quiz-mode" aria-describedby="quiz-mode-hint" className="field mt-1.5 w-full pr-8" value={q.mode} onChange={(e) => q.setMode(e.target.value as QuizMode)}>
        {(["one", "full"] as const).map((m) => <option key={m} value={m}>{MODES[m].name}</option>)}
      </select>
      <p id="quiz-mode-hint" className="mt-1.5 text-sm text-muted">{MODES[q.mode].hint}</p>
    </div>
  );
}

/** Next, or See results on the last question. Results wait until everything is answered. */
export function QuizForward({ q }: { q: Quiz }) {
  if (!q.quiz) return null;
  if (q.at < q.quiz.questions.length - 1) return <button className="btn btn-primary" onClick={() => q.goTo(q.at + 1)}>Next question<ArrowRight size={17} /></button>;
  return <button className="btn btn-primary" disabled={q.unanswered > 0} onClick={q.submit}>See results</button>;
}

/** On the last question, says what's still open and leads there. */
export function QuizLeft({ q }: { q: Quiz }) {
  if (!q.quiz || !q.unanswered || q.at < q.quiz.questions.length - 1) return null;
  return (
    <p className="mt-3 text-right text-sm text-muted">
      {q.unanswered === 1 ? "1 question" : `${q.unanswered} questions`} left before you can see results.
      {q.nextOpen !== q.at && <> <button className="link" onClick={() => q.goTo(q.nextOpen)}>Go to question {q.nextOpen + 1}</button></>}
    </p>
  );
}

export function CloseQuiz({ q }: { q: Quiz }) {
  return <button className="btn shrink-0" onClick={q.close}><X size={16} />Close quiz</button>;
}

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
  const saved = q.quiz;
  const answered = saved ? saved.questions.length - q.unanswered : 0;
  return (
    <>
      {saved && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
          <div>
            <p className="font-medium">{saved.submitted ? "Your last quiz" : "You have a quiz open"}</p>
            <p className="mt-0.5 text-sm text-muted">{saved.submitted ? `${q.score} of ${saved.questions.length} right` : `${answered} of ${saved.questions.length} answered`}, {pageSpan(saved.range)}{answered > 0 && `, ${MODES[saved.mode ?? "full"].name}`}</p>
          </div>
          <button className="btn" onClick={q.reopen}>{saved.submitted ? "See results" : "Continue quiz"}</button>
        </div>
      )}
      <p>Five questions on what you&apos;ve just read, {pageSpan(q.range)}.</p>
      <p className="mt-1 text-sm text-muted">Any you miss are saved as a revision card.</p>
      <div className="mt-5"><ModePicker q={q} /></div>
      <button className="btn btn-primary mt-5" onClick={() => q.make()}>{saved ? "Make a new quiz" : "Make a quiz"}</button>
      {saved && !saved.submitted && <p className="mt-2 text-sm text-muted">This replaces the quiz you have open.</p>}
    </>
  );
}

export function QuizOptions({ q, large, onGo }: { q: Quiz; large?: boolean; onGo: (page: number) => void }) {
  if (!q.quiz || !q.question) return null;
  const { question } = q;
  const chosen = q.quiz.answers[question.id];
  const row = cn("flex items-start gap-4 rounded-lg border text-left leading-snug transition-colors", large ? "px-5 py-4" : "px-3.5 py-3 text-[15px]");
  const oneShot = q.quiz.mode === "one";
  const marked = oneShot && chosen !== undefined;
  const right = chosen === question.correctIndex;
  return (
    <fieldset>
      <legend className={cn("whitespace-pre-line font-semibold leading-snug", large ? "max-w-2xl text-xl sm:text-2xl" : "text-lg")}>{question.prompt}</legend>
      <div className={cn("space-y-2.5", large ? "mt-7" : "mt-4")}>
        {question.options.map((o, i) => oneShot ? (
          // Buttons, because arrow keys on radio buttons would pick (and lock in) an answer while moving.
          <button
            key={i} type="button" aria-pressed={chosen === i} aria-disabled={marked} onClick={() => q.answer(question.id, i)}
            className={cn(row, "w-full", !marked ? "border-line bg-canvas/50 hover:bg-raised/60" : i === question.correctIndex ? "cursor-default border-good bg-good/10" : i === chosen ? "cursor-default border-danger bg-danger/10" : "cursor-default border-line bg-canvas/50 text-muted")}
          >
            <span className="font-semibold">{"ABCD"[i]}.</span>
            <span className="min-w-0 flex-1">{o}</span>
            {marked && i === question.correctIndex && <Check size={18} className="mt-0.5 shrink-0 text-good" aria-label="Right answer" />}
            {marked && i === chosen && !right && <X size={18} className="mt-0.5 shrink-0 text-danger" aria-label="Your answer, wrong" />}
          </button>
        ) : (
          <label key={i} className={cn(row, "cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent", chosen === i ? "border-accent bg-raised" : "border-line bg-canvas/50 hover:bg-raised/60")}>
            <input type="radio" name={question.id} className="sr-only" checked={chosen === i} onChange={() => q.answer(question.id, i)} />
            <span className="font-semibold">{"ABCD"[i]}.</span>
            <span className="min-w-0 flex-1">{o}</span>
            {chosen === i && <Check size={18} className="mt-0.5 shrink-0" aria-label="Selected" />}
          </label>
        ))}
      </div>
      {oneShot && (
        <div role="status">
          {marked && (
            <div className="mt-5 border-t border-line pt-4">
              <p className={cn("font-semibold", right ? "text-good" : "text-danger")}>{right ? "Right" : `Wrong. The answer is ${"ABCD"[question.correctIndex]}.`}</p>
              {question.explanation && <p className="mt-1.5 text-[15px] text-muted">{question.explanation}</p>}
              {question.page && <button type="button" className="link mt-1.5 text-sm" onClick={() => onGo(question.page!)}>Go to page {question.page}</button>}
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

export function QuizResults({ q, onGo }: { q: Quiz; onGo: (page: number) => void }) {
  if (!q.quiz) return null;
  const { quiz } = q;
  const total = quiz.questions.length;
  return (
    <div>
      <div className="flex items-start justify-between gap-3"><h2 className="text-2xl font-semibold tracking-tight">{q.score} of {total} right</h2><CloseQuiz q={q} /></div>
      <p className="mt-1 text-muted">{q.score === total ? `You know ${pageSpan(quiz.range)} well.` : "The ones you missed are saved in Cards."}</p>
      <div className="mt-5"><ModePicker q={q} /></div>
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
