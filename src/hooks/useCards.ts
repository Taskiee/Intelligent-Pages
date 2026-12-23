"use client";

import { useCallback } from "react";
import { toast } from "@/components/ui/Toasts";
import { LIMITS, checkNewCard, type StudyCard } from "@/lib/study/rules";
import { useStudyState } from "@/lib/study/store";

const NONE: StudyCard[] = [];
export function useCards(bookId: string) {
  const [cards, setCards] = useStudyState<StudyCard[]>(bookId, "cards", NONE);
  const add = useCallback((card: Omit<StudyCard, "id" | "createdAt">): boolean => {
    let problem: string | null = null;
    setCards((prev) => {
      problem = checkNewCard(prev);
      return problem ? prev : [...prev, { ...card, points: card.points.slice(0, LIMITS.pointsPerCard), id: crypto.randomUUID(), createdAt: new Date().toISOString() }];
    });
    if (problem) toast(problem);
    return !problem;
  }, [setCards]);
  const remove = useCallback((id: string) => setCards((prev) => prev.filter((c) => c.id !== id)), [setCards]);
  return { cards, add, remove };
}
