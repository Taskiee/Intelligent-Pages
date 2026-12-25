"use client";

import { useCallback, useEffect, useMemo } from "react";
import { addReviews, answerReview, dueReviews, type NewReview, type ReviewItem } from "@/lib/study/review";
import type { StudyCard } from "@/lib/study/rules";
import { useStudyReady, useStudyState } from "@/lib/study/store";

const NONE: ReviewItem[] = [];
/** Missed questions from every quiz, brought back after 1, 3, 7, 16 and 35 days. */
export function useReview() {
  const [items, setItems] = useStudyState<ReviewItem[]>("global", "review", NONE);
  const ready = useStudyReady("global", "review");
  const add = useCallback((missed: NewReview[]) => missed.length && setItems((prev) => addReviews(prev, missed, new Date(), () => crypto.randomUUID())), [setItems]);
  const answer = useCallback((id: string, right: boolean) => setItems((prev) => answerReview(prev, id, right, new Date())), [setItems]);
  const forget = useCallback((bookId: string, questions: string[]) => setItems((prev) => prev.filter((x) => x.bookId !== bookId || !questions.includes(x.question))), [setItems]);
  const due = useMemo(() => dueReviews(items, new Date()), [items]);
  return { items, due, ready, add, answer, forget };
}

const NO_BOOKS: string[] = [];
/** Questions missed before revision existed are in the cards. This brings each book's in once. */
export function useOldMisses(bookId: string, source: string, cards: StudyCard[], cardsReady: boolean) {
  const { add, ready } = useReview();
  const [done, setDone] = useStudyState<string[]>("global", "reviewImported", NO_BOOKS);
  const doneReady = useStudyReady("global", "reviewImported");
  useEffect(() => {
    if (!ready || !doneReady || !cardsReady || done.includes(bookId)) return;
    add(cards.filter((c) => c.kind === "missed").flatMap((c) => c.points.flatMap((p) => (p.answer ? [{ question: p.text, answer: p.answer, source, bookId, page: c.from }] : []))));
    setDone((prev) => [...prev, bookId]);
  }, [ready, doneReady, cardsReady, done, bookId, source, cards, add, setDone]);
}
