"use client";

import { useCallback, useEffect, useState } from "react";

export type Flashcard = {
  id: string;
  front: string;
  back: string;
  createdAt: string; // ISO date, used for date grouping
  reviewed: boolean;
  lastResult: "correct" | "incorrect" | null;
  origin: "note" | "missed-quiz";
};

// Extraction-based generation (no AI required) — note blocks and missed
// quiz questions are turned into cards directly from their own text.
export function useFlashcards(storageKey: string) {
  const [cards, setCards] = useState<Flashcard[]>([]);

  useEffect(() => {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      try {
        setCards(JSON.parse(raw));
      } catch {
        /* ignore corrupt storage */
      }
    }
  }, [storageKey]);

  const persist = useCallback(
    (next: Flashcard[]) => {
      setCards(next);
      localStorage.setItem(storageKey, JSON.stringify(next));
    },
    [storageKey]
  );

  const addFromNoteBlocks = useCallback(
    (blocks: string[]) => {
      const existingFronts = new Set(cards.map((c) => c.front));
      const additions: Flashcard[] = blocks
        .filter((b) => b.split(/\s+/).length > 4 && !existingFronts.has(makeFront(b)))
        .map((b) => ({
          id: crypto.randomUUID(),
          front: makeFront(b),
          back: b,
          createdAt: new Date().toISOString(),
          reviewed: false,
          lastResult: null,
          origin: "note" as const,
        }));
      if (additions.length) persist([...cards, ...additions]);
    },
    [cards, persist]
  );

  const addFromMissedQuestions = useCallback(
    (missed: { prompt: string; explanation: string }[]) => {
      const additions: Flashcard[] = missed.map((m) => ({
        id: crypto.randomUUID(),
        front: m.prompt,
        back: m.explanation,
        createdAt: new Date().toISOString(),
        reviewed: false,
        lastResult: "incorrect",
        origin: "missed-quiz" as const,
      }));
      if (additions.length) persist([...cards, ...additions]);
    },
    [cards, persist]
  );

  const markReviewed = useCallback(
    (id: string, result: "correct" | "incorrect") => {
      persist(cards.map((c) => (c.id === id ? { ...c, reviewed: true, lastResult: result } : c)));
    },
    [cards, persist]
  );

  return { cards, addFromNoteBlocks, addFromMissedQuestions, markReviewed };
}

function makeFront(block: string) {
  const words = block.split(/\s+/);
  return words.slice(0, Math.max(4, Math.floor(words.length * 0.4))).join(" ") + " …?";
}
