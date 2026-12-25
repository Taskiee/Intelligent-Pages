"use client";

import { useCallback } from "react";
import { overlaps, type Bookmark, type Highlight } from "@/lib/document/marks";
import { useStudyState } from "@/lib/study/store";

const NO_BOOKMARKS: Bookmark[] = [];
const NO_HIGHLIGHTS: Highlight[] = [];

/** Bookmarked pages and highlighted passages in one book, saved to the account. */
export function useMarks(bookId: string) {
  const [bookmarks, setBookmarks] = useStudyState<Bookmark[]>(bookId, "bookmarks", NO_BOOKMARKS);
  const [highlights, setHighlights] = useStudyState<Highlight[]>(bookId, "highlights", NO_HIGHLIGHTS);
  return {
    bookmarks, highlights,
    toggleBookmark: useCallback((page: number, label: string) => setBookmarks((prev) => (prev.some((b) => b.page === page) ? prev.filter((b) => b.page !== page) : [...prev, { page, label, at: new Date().toISOString() }].sort((a, b) => a.page - b.page))), [setBookmarks]),
    highlight: useCallback((page: number, text: string, before: string) => setHighlights((prev) => [
      // A wider selection takes the place of the smaller ones inside it.
      ...prev.filter((h) => !overlaps(h, page, text)), { id: crypto.randomUUID(), page, text, before, at: new Date().toISOString() },
    ].sort((a, b) => a.page - b.page)), [setHighlights]),
    removeHighlight: useCallback((id: string) => setHighlights((prev) => prev.filter((h) => h.id !== id)), [setHighlights]),
  };
}
export type Marks = ReturnType<typeof useMarks>;
