"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { useCards } from "@/hooks/useCards";
import type { BookDocument } from "@/lib/document/book";
import type { Concepts, QuizQuestion } from "@/lib/ai/quiz";
import { generateFallbackQuiz } from "@/lib/quiz/fallbackGenerator";
import { quizPageRange } from "@/lib/study/rules";
import { useStudyState } from "@/lib/study/store";
import { cn } from "@/lib/utils";
import { askForQuiz, recentPages } from "./recentPages";

type Saved = {
  questions: QuizQuestion[];
  concepts: Concepts | null;
  range: { from: number; to: number };
  answers: Record<string, number>;
  at: number;
  submitted: boolean;
  conceptsSaved?: boolean;
  provider?: string;
};

export default function QuizPanel({ doc, pageNumber, onGo }: { doc: BookDocument; pageNumber: number; onGo: (page: number) => void }) {
  const [quiz, setQuiz] = useStudyState<Saved | null>(doc.book.id, "quiz", null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { add } = useCards(doc.book.id);
  const range = quizPageRange(pageNumber);
  const span = (r: { from: number; to: number }) => (r.from === r.to ? `page ${r.from}` : `pages ${r.from} to ${r.to}`);

  async function make(basic = false) {
    setBusy(true);
    setError(null);
    try {
      const recent = await recentPages(doc, pageNumber);
      if (basic) {
        const questions = generateFallbackQuiz(recent.pages.map((p) => p.text), 6);
        if (!questions.length) throw new Error("These pages don't have enough text for practice questions.");
        setQuiz({ questions, concepts: null, range: recent, answers: {}, at: 0, submitted: false });
      } else {
        const data = await askForQuiz({ bookId: doc.book.id, currentPage: pageNumber, pages: recent.pages, avoid: quiz?.questions.map((q) => q.prompt) });
        setQuiz({ questions: data.questions, concepts: data.concepts, range: data.range, provider: data.provider, answers: {}, at: 0, submitted: false });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The quiz couldn't be made. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (!quiz) return;
    setQuiz({ ...quiz, submitted: true });
    const missed = quiz.questions.filter((q) => quiz.answers[q.id] !== q.correctIndex);
    if (missed.length)
      add({ kind: "missed", title: `Review: ${span(quiz.range)}`, ...quiz.range, points: missed.map((q) => ({ text: q.prompt.replace(/\s*\n+\s*/g, " "), answer: q.options[q.correctIndex] })) });
  }

  if (busy) return <p role="status" className="p-4 text-sm">Writing questions from {span(range)}. This takes a few seconds.</p>;

  if (!quiz || error)
    return (
      <div className="p-4">
        {error ? (
          <div role="alert" className="note">
            <p>{error}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={() => make()}>Try again</button>
              <button className="btn" onClick={() => make(true)}>Use basic practice</button>
              {quiz && <button className="btn btn-quiet" onClick={() => setError(null)}>Back to last quiz</button>}
            </div>
          </div>
        ) : (
          <>
            <p>Check what you&apos;ve understood from {span(range)}.</p>
            <p className="mt-1 text-sm text-muted">Questions you miss are saved as a revision card.</p>
            <button className="btn btn-primary mt-4" onClick={() => make()}>Make a quiz</button>
          </>
        )}
      </div>
    );

  if (quiz.submitted) {
    const score = quiz.questions.filter((q) => quiz.answers[q.id] === q.correctIndex).length;
    return (
      <div className="p-4">
        <h3 className="font-serif text-xl font-semibold">{score} of {quiz.questions.length} right</h3>
        <p className="mt-1 text-sm text-muted">{score === quiz.questions.length ? `You know ${span(quiz.range)} well.` : "The ones you missed are saved in Cards."}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => make()}>New quiz on {span(range)}</button>
          {quiz.concepts && <button className="btn" disabled={quiz.conceptsSaved} onClick={() => add({ kind: "concepts", title: quiz.concepts!.title, ...quiz.range, points: quiz.concepts!.points }) && setQuiz({ ...quiz, conceptsSaved: true })}>{quiz.conceptsSaved ? "Key concepts saved" : "Save key concepts as a card"}</button>}
        </div>
        <ol className="mt-5 space-y-5">
          {quiz.questions.map((q, i) => {
            const chosen = quiz.answers[q.id];
            const right = chosen === q.correctIndex;
            return (
              <li key={q.id} className="border-t border-line pt-3">
                <p className="whitespace-pre-line font-medium">{i + 1}. {q.prompt}</p>
                {!right && <p className="mt-1.5 flex gap-1.5 text-sm text-danger"><X size={17} className="shrink-0" />{chosen === undefined ? "Not answered" : q.options[chosen]}</p>}
                <p className="mt-1 flex gap-1.5 text-sm text-good"><Check size={17} className="shrink-0" />{q.options[q.correctIndex]}</p>
                {q.explanation && <p className="mt-1.5 text-sm text-muted">{q.explanation}</p>}
                {q.page && <button className="mt-1 text-sm font-medium text-accent hover:underline" onClick={() => onGo(q.page!)}>Go to page {q.page}</button>}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  const at = Math.min(quiz.at, quiz.questions.length - 1);
  const q = quiz.questions[at];
  const last = at === quiz.questions.length - 1;
  const unanswered = quiz.questions.filter((x) => quiz.answers[x.id] === undefined).length;
  return (
    <div className="p-4">
      <p className="text-sm text-muted">Question {at + 1} of {quiz.questions.length}, from {span(quiz.range)}{q.kind === "text-based" && ". Basic practice, made without AI."}</p>
      <fieldset className="mt-3">
        <legend className="whitespace-pre-line font-serif text-lg leading-snug">{q.prompt}</legend>
        <div className="mt-4 space-y-2">
          {q.options.map((o, i) => (
            <label key={i} className={cn("flex cursor-pointer gap-3 rounded-md border px-3 py-2.5 text-[15px] leading-snug", quiz.answers[q.id] === i ? "border-accent bg-accent/15" : "border-line hover:bg-raised")}>
              <input type="radio" name={q.id} className="mt-1 shrink-0" checked={quiz.answers[q.id] === i} onChange={() => setQuiz({ ...quiz, answers: { ...quiz.answers, [q.id]: i } })} />
              {o}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex items-center justify-between gap-2">
        <button className="btn" disabled={at === 0} onClick={() => setQuiz({ ...quiz, at: at - 1 })}>Previous</button>
        {last ? <button className="btn btn-primary" onClick={submit}>See results{unanswered > 0 && ` (${unanswered} unanswered)`}</button> : <button className="btn btn-primary" onClick={() => setQuiz({ ...quiz, at: at + 1 })}>Next</button>}
      </div>
      <button className="mt-5 text-sm text-muted hover:text-ink hover:underline" onClick={() => setQuiz(null)}>Discard this quiz</button>
    </div>
  );
}
