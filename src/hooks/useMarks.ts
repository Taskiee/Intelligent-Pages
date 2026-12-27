"use client";

import { useCallback } from "react";
import { FIRST_KEY, cleanKey, overlaps, type Bookmark, type Highlight, type MarkColor, type MarkKey } from "@/lib/document/marks";
import { useStudyState } from "@/lib/study/store";

const NO_BOOKMARKS: Bookmark[] = [];
const NO_HIGHLIGHTS: Highlight[] = [];

/** Bookmarked pages and highlighted passages in one book, saved to the account. */
export function useMarks(bookId: string) {
  const [bookmarks, setBookmarks] = useStudyState<Bookmark[]>(bookId, "bookmarks", NO_BOOKMARKS);
  const [highlights, setHighlights] = useStudyState<Highlight[]>(bookId, "highlights", NO_HIGHLIGHTS);
  const [ownKey, setOwnKey] = useStudyState<MarkKey | null>(bookId, "highlightKey", null);
  const [newKey, setNewKey] = useStudyState<MarkKey | null>("global", "highlightKey", null);
  const usual = newKey ?? FIRST_KEY;
  return {
    bookmarks, highlights,
    /** What the colours mean in this book. */
    names: ownKey ?? usual,
    nameColors: useCallback((names: MarkKey, forNewBooks: boolean) => {
      setOwnKey(cleanKey(names));
      if (forNewBooks) setNewKey(cleanKey(names));
    }, [setOwnKey, setNewKey]),
    toggleBookmark: useCallback((page: number, label: string) => setBookmarks((prev) => (prev.some((b) => b.page === page) ? prev.filter((b) => b.page !== page) : [...prev, { page, label, at: new Date().toISOString() }].sort((a, b) => a.page - b.page))), [setBookmarks]),
    highlight: useCallback((page: number, text: string, before: string, color: MarkColor) => {
      // From its first highlight a book keeps its own meanings, whatever new books get later.
      setOwnKey((prev) => prev ?? usual);
      setHighlights((prev) => [
      // A wider selection takes the place of the smaller ones inside it.
      ...prev.filter((h) => !overlaps(h, page, text)), { id: crypto.randomUUID(), page, text, before, color, at: new Date().toISOString() },
      ].sort((a, b) => a.page - b.page));
    }, [setHighlights, setOwnKey, usual]),
    recolor: useCallback((id: string, color: MarkColor) => setHighlights((prev) => prev.map((h) => (h.id === id ? { ...h, color } : h))), [setHighlights]),
    removeHighlight: useCallback((id: string) => setHighlights((prev) => prev.filter((h) => h.id !== id)), [setHighlights]),
  };
}
export type Marks = ReturnType<typeof useMarks>;
