"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { useRewards } from "@/hooks/useRewards";
import { useReview } from "@/hooks/useReview";
import { GAPS, type ReviewItem } from "@/lib/study/review";
import { dayKey } from "@/lib/study/rules";

const days = (n: number) => (n === 1 ? "tomorrow" : `in ${n} days`);
function when(due: string) {
  const [y, m, d] = due.split("-").map(Number);
  const [ty, tm, td] = dayKey().split("-").map(Number);
  return days(Math.max(1, Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000)));
}

/** Questions to go over today. Each comes back later when it's right, and tomorrow when it isn't. */
export default function ReviewPanel({ onGo }: { onGo?: (item: ReviewItem) => void }) {
  const { items, due, ready, answer } = useReview();
  const { award } = useRewards();
  // Fixed when a session starts, so answering doesn't reshuffle what's left.
  const [round, setRound] = useState<{ list: ReviewItem[]; at: number; right: number } | null>(null);
  const [shown, setShown] = useState(false);
  if (!ready) return null;

  if (round && round.at < round.list.length) {
    const item = round.list[round.at];
    const next = (right: boolean) => {
      answer(item.id, right);
      if (right) award("revise", `revise:${item.id}`);
      setShown(false);
      setRound({ ...round, at: round.at + 1, right: round.right + (right ? 1 : 0) });
    };
    return (
      <section aria-label="Revision" className="card p-5 sm:p-8">
        <div className="flex items-start justify-between gap-3 text-sm text-muted"><p>{round.at + 1} of {round.list.length}. {item.source}</p><button className="btn btn-quiet min-h-8" onClick={() => (setRound(null), setShown(false))}><X size={16} />Close</button></div>
        <p className="mt-3 max-w-2xl whitespace-pre-line break-words text-xl font-semibold leading-snug">{item.question}</p>
        {shown ? (
          <>
            <p className="mt-5 border-t border-line pt-4 text-lg text-good">{item.answer}</p>
            {onGo && item.bookId && item.page && <button className="link mt-2 text-sm" onClick={() => onGo(item)}>Open the book at page {item.page}</button>}
            <div className="mt-6 flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={() => next(true)}><Check size={17} />I knew it</button>
              <button className="btn" onClick={() => next(false)}><X size={17} />I didn&apos;t</button>
            </div>
            <p className="mt-2.5 text-sm text-muted">{item.step + 1 < GAPS.length ? `If you knew it, it comes back ${days(GAPS[item.step + 1])}.` : "If you knew it, it's learned and won't come back."} If you didn&apos;t, it comes back tomorrow.</p>
          </>
        ) : <button className="btn btn-primary mt-6" onClick={() => setShown(true)}>Show answer</button>}
      </section>
    );
  }

  const later = items.filter((x) => !due.includes(x)).sort((a, b) => a.due.localeCompare(b.due))[0];
  return (
    <section aria-label="Revision" className="card flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <h2 className="text-lg font-semibold">{round ? `Done for now. You knew ${round.right} of ${round.list.length}.` : due.length ? `${due.length} ${due.length === 1 ? "question" : "questions"} to revise today` : "Nothing to revise today"}</h2>
        <p className="mt-1 text-sm text-muted">{due.length || !later ? "Questions you miss in a quiz come back after 1, 3 and 7 days, then less often." : `Next one ${when(later.due)}. ${items.length} in all.`}</p>
      </div>
      {due.length > 0 && <button className="btn btn-primary" onClick={() => (setRound({ list: due, at: 0, right: 0 }), setShown(false))}>{round ? "Carry on" : "Start"}</button>}
    </section>
  );
}
