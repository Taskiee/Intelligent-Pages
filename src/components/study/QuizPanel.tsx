"use client";

import { useCallback } from "react";
import QuizClock, { useQuizClock } from "./QuizClock";
import Link from "next/link";
import { useQuiz } from "@/hooks/useQuiz";
import type { BookDocument } from "@/lib/document/book";
import { pageSpan } from "@/lib/when";
import { BookQuizNext, CloseQuiz, MODES, QuizForward, QuizLeft, QuizOptions, QuizResults, QuizStart, bookResultNote } from "./QuizParts";

export default function QuizPanel({ doc, pageNumber, onGo }: { doc: BookDocument; pageNumber: number; onGo: (page: number) => void }) {
  const q = useQuiz(doc.book, pageNumber, useCallback(async () => doc, [doc]));
  const { play, quiz } = q;
  const clock = useQuizClock(quiz && !quiz.closed && !q.busy && !q.error ? play : null);
  if (!play || !quiz || quiz.closed || q.busy || q.error)
    return (
      <div className="p-4">
        <QuizStart q={q} finished />
        {!q.busy && <p className="mt-6 border-t border-line pt-4 text-sm"><Link href="/quiz" className="link">Previous quizzes, or a quiz from your own PDF</Link></p>}
      </div>
    );
  if (quiz.submitted) return <div className="p-4"><QuizResults quiz={quiz} note={bookResultNote(quiz)} onClose={q.close} onGo={onGo}><BookQuizNext q={q} /></QuizResults></div>;
  return (
    <div className="p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <p className="text-sm text-muted">Question {play.at + 1} of {quiz.questions.length}{quiz.range && `, from ${pageSpan(quiz.range)}`}. {MODES[quiz.mode ?? "full"].name}{play.question.kind === "text-based" && ". Basic practice, made without AI."}</p>
        <CloseQuiz onClose={() => (clock && play.tick(clock.used()), q.close())} />
      </div>
      {clock && <div className="mb-4"><QuizClock clock={clock} limit={quiz.timer?.limit} /></div>}
      <QuizOptions play={play} onGo={onGo} />
      <div className="mt-4 flex justify-between gap-2">
        <button className="btn" disabled={play.at === 0} onClick={() => play.goTo(play.at - 1)}>Previous</button>
        <QuizForward play={play} clock={clock} />
      </div>
      <QuizLeft play={play} />
    </div>
  );
}
