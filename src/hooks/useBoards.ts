"use client";

import { useCallback } from "react";
import { forgetStudyState, useStudyReady, useStudyState } from "@/lib/study/store";

export type TemplateId = "blank" | "flowchart" | "mindmap" | "table" | "compare" | "timeline";
export type BoardMeta = {
  id: string;
  title: string;
  /** The book whose text sits beside the board, if any. */
  bookId: string | null;
  updatedAt: string;
  favorite?: boolean;
  done?: boolean;
  /** Small picture of the drawing. Missing until something is drawn. */
  thumb?: string | null;
  /** Shapes to add the first time it opens. */
  seed?: TemplateId;
};
const NONE: BoardMeta[] = [];

/** A book's own board, made from the reader, is saved with the book. Others stand alone. */
export const bookBoardId = (bookId: string) => `book-${bookId}`;
export const boardPlace = (id: string) => (id.startsWith("book-") ? { scope: id.slice(5), key: "sketch" } : { scope: "global", key: `board:${id}` });

export function useBoards() {
  const [all, setBoards] = useStudyState<BoardMeta[]>("global", "boards", NONE);
  const ready = useStudyReady("global", "boards");
  const boards = [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  /** Changes a board, adding it to the list with `fresh` details if it isn't there yet. */
  const put = useCallback((id: string, patch: Partial<BoardMeta>, fresh?: Partial<BoardMeta>) => setBoards((prev) => {
    const now = new Date().toISOString();
    if (!prev.some((b) => b.id === id)) return [...prev, { title: "Untitled board", bookId: null, updatedAt: now, ...fresh, ...patch, id }];
    return prev.map((b) => (b.id === id ? { ...b, ...patch } : b));
  }), [setBoards]);
  const create = useCallback((title: string, seed: TemplateId, bookId: string | null) => {
    const id = crypto.randomUUID();
    put(id, { title: title.trim() || "Untitled board", bookId, ...(seed === "blank" ? {} : { seed }) });
    return id;
  }, [put]);
  const remove = useCallback(async (id: string) => {
    setBoards((prev) => prev.filter((b) => b.id !== id));
    const { scope, key } = boardPlace(id);
    await forgetStudyState(scope, key);
  }, [setBoards]);
  return { boards, ready, put, create, remove };
}
