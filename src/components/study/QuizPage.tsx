"use client";

import { useRouter } from "next/navigation";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import BookPicker, { NoBooks, useChosenBook } from "@/components/shell/BookPicker";
import { useCards } from "@/hooks/useCards";
import { useLazyDoc } from "@/hooks/useLazyDoc";
import { useQuiz } from "@/hooks/useQuiz";
import type { Book } from "@/lib/types/database.types";
import { cn } from "@/lib/utils";
import { pageSpan } from "@/lib/when";
import { QuizOptions, QuizResults, QuizStart } from "./QuizParts";

export default function QuizPage({ bookId }: { bookId?: string }) {
  const book = useChosenBook(bookId);
  if (!book) return <Page title="Quiz"><NoBooks>Quizzes are made from the pages you&apos;ve been reading, so you need a book first.</NoBooks></Page>;
  return <QuizFor key={book.id} book={book} />;
}

function QuizFor({ book }: { book: Book }) {
  const router = useRouter();
  const q = useQuiz(book, book.last_page, useLazyDoc(book));
  const { cards } = useCards(book.id);
  const active = q.quiz && !q.quiz.submitted && !q.busy && !q.error ? q.quiz : null;
  const last = active && q.at === active.questions.length - 1;
  return (
    <Page wide title="Test your understanding" intro={active ? `From ${pageSpan(active.range)} of ${book.title}` : "Short quizzes on the pages you've just read."} action={<BookPicker book={book} path="/quiz" />}>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_290px]">
        <div className="min-w-0">
          {active ? (
            <>
              <div className="flex justify-between text-sm text-muted"><span>Question {q.at + 1} of {active.questions.length}</span><span>{active.questions.length - q.unanswered} answered</span></div>
              <div className="mt-2.5 flex gap-2">
                {active.questions.map((x, i) => <button key={x.id} aria-label={`Question ${i + 1}${active.answers[x.id] === undefined ? "" : ", answered"}`} aria-current={i === q.at || undefined} onClick={() => q.goTo(i)} className="flex-1 py-1.5"><span className={cn("block h-1.5 rounded-full", i === q.at ? "bg-accent" : active.answers[x.id] !== undefined ? "bg-muted" : "bg-raised")} /></button>)}
              </div>
              <div className="card mt-5 p-5 sm:p-8">
                <QuizOptions q={q} large />
                {q.question?.kind === "text-based" && <p className="mt-4 text-sm text-muted">Basic practice, made without AI.</p>}
              </div>
              <div className="mt-6 flex justify-between gap-2">
                <button className="btn" disabled={q.at === 0} onClick={() => q.goTo(q.at - 1)}>Previous</button>
                {last ? <button className="btn btn-primary" onClick={q.submit}>See results{q.unanswered > 0 && ` (${q.unanswered} unanswered)`}</button> : <button className="btn btn-primary" onClick={() => q.goTo(q.at + 1)}>Next question<ArrowRight size={17} /></button>}
              </div>
            </>
          ) : (
            <div className="card p-5 sm:p-8">
              {q.quiz?.submitted && !q.busy && !q.error ? <QuizResults q={q} onGo={(p) => router.push(`/book/${book.id}?page=${p}`)} /> : q.ready ? <QuizStart q={q} /> : <p className="text-muted">Opening your last quiz</p>}
            </div>
          )}
        </div>
        <aside className="card h-fit p-5">
          <p className="text-sm text-muted">Current book</p>
          <p className="mt-1 break-words text-lg font-semibold leading-snug">{book.title}</p>
          <dl className="mt-4 space-y-3 border-t border-line pt-4 text-[15px]">
            <div className="flex justify-between"><dt className="text-muted">You&apos;re on page</dt><dd className="tabular-nums">{book.last_page} of {book.page_count}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Next quiz covers</dt><dd>{pageSpan(q.range)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Cards</dt><dd className="tabular-nums">{cards.length}</dd></div>
          </dl>
          {q.quiz && !q.busy && (
            <div className="mt-5 space-y-1 border-t border-line pt-3">
              <button className="btn btn-quiet w-full justify-start" onClick={q.restart}><RotateCcw size={16} />Start over</button>
              {active && <button className="btn btn-quiet w-full justify-start text-muted" onClick={q.discard}>Discard and make a new one</button>}
            </div>
          )}
        </aside>
      </div>
    </Page>
  );
}
