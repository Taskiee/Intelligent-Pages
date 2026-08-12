"use client";

import { useMemo, useState } from "react";
import { useFlashcards } from "@/hooks/useFlashcards";
import { cn } from "@/lib/utils";

type Filter = "all" | "unreviewed" | "incorrect";

export default function FlashcardsPanel({ bookId }: { bookId: string }) {
  const { cards, markReviewed } = useFlashcards(`flashcards:${bookId}`);
  const [filter, setFilter] = useState<Filter>("all");
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [index, setIndex] = useState(0);

  const filtered = useMemo(() => {
    if (filter === "unreviewed") return cards.filter((c) => !c.reviewed);
    if (filter === "incorrect") return cards.filter((c) => c.lastResult === "incorrect");
    return cards;
  }, [cards, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const card of filtered) {
      const date = new Date(card.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
      map.set(date, [...(map.get(date) ?? []), card]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const current = filtered[index];

  if (!cards.length) {
    return (
      <div className="rounded-lg border border-line bg-white p-6 text-center text-sm text-ink/50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-500">
        No flashcards yet — they&apos;re generated from your notes and missed quiz questions.
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-line bg-white p-5 dark:border-neutral-700 dark:bg-neutral-900">
      <div className="mb-4 flex gap-1.5">
        {(["all", "unreviewed", "incorrect"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => {
              setFilter(f);
              setIndex(0);
            }}
            className={cn(
              "focus-ring rounded-full px-3 py-1 text-xs font-medium capitalize",
              filter === f ? "bg-accent text-white dark:bg-accent-dark" : "bg-paper text-ink/60 dark:bg-neutral-800 dark:text-neutral-400"
            )}
          >
            {f}
          </button>
        ))}
      </div>

      {current ? (
        <>
          <button
            onClick={() => setFlipped((f) => ({ ...f, [current.id]: !f[current.id] }))}
            className="focus-ring flex min-h-[140px] w-full flex-col items-center justify-center rounded-lg border border-line bg-paper/60 p-5 text-center dark:border-neutral-700 dark:bg-neutral-800/60"
          >
            <span className="text-xs uppercase tracking-wide text-ink/40 dark:text-neutral-500">
              {flipped[current.id] ? "Answer" : "Prompt"}
            </span>
            <p className="mt-2 font-serif text-base text-ink dark:text-neutral-100">
              {flipped[current.id] ? current.back : current.front}
            </p>
          </button>

          <div className="mt-4 flex items-center justify-between">
            <button
              disabled={index === 0}
              onClick={() => setIndex((i) => i - 1)}
              className="focus-ring rounded-md border border-line px-3 py-1.5 text-sm text-ink/70 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300"
            >
              Previous
            </button>
            <span className="text-xs text-ink/40 dark:text-neutral-500">
              {index + 1} / {filtered.length}
            </span>
            <button
              disabled={index === filtered.length - 1}
              onClick={() => setIndex((i) => i + 1)}
              className="focus-ring rounded-md border border-line px-3 py-1.5 text-sm text-ink/70 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300"
            >
              Next
            </button>
          </div>

          <button
            onClick={() => markReviewed(current.id, "correct")}
            className="focus-ring mt-3 w-full rounded-md bg-accent px-3 py-1.5 text-sm text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90"
          >
            Mark reviewed
          </button>
        </>
      ) : (
        <p className="py-6 text-center text-sm text-ink/40 dark:text-neutral-500">No cards match this filter.</p>
      )}

      <div className="mt-5 space-y-1 border-t border-line pt-3 text-xs text-ink/40 dark:border-neutral-700 dark:text-neutral-500">
        {grouped.map(([date, group]) => (
          <div key={date}>
            {date} — {group.length} card{group.length === 1 ? "" : "s"}
          </div>
        ))}
      </div>
    </div>
  );
}
