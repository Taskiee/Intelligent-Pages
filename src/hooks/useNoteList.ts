"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "@/components/ui/Toasts";
import type { Notes } from "@/hooks/useNotes";
import { noteText, wordCount } from "@/lib/notes";
import { createClient } from "@/lib/supabase/client";
import { forgetStudyState, retrySave, useSaveStatus, useStudyReady, useStudyState } from "@/lib/study/store";

/** A note that isn't tied to a book. What it says is saved apart from this list. */
export type FreeNote = { id: string; title: string; updatedAt: string; words: number; /** The start of it, for the card and for search. */ text: string };
/** Any note as its card shows it. `id` is what groups remember. */
export type NoteCard = { id: string; href: string; title: string; text: string; words: number; updatedAt: string; bookId?: string; noteId?: string };
const NONE: FreeNote[] = [];
const KEPT_TEXT = 3000;
const contentKey = (id: string) => `note:${id}`;

const useFreeNotes = () => useStudyState<FreeNote[]>("global", "noteList", NONE);

export function useNoteList(bookTitles: Map<string, string>) {
  const [free, setFree] = useFreeNotes();
  const ready = useStudyReady("global", "noteList");
  const [fromBooks, setFromBooks] = useState<{ book_id: string; content_text: string; updated_at: string }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    const { data, error } = await createClient().from("notes").select("book_id, content_text, updated_at").neq("content_text", "");
    setFailed(!!error);
    setFromBooks((prev) => data ?? prev ?? []);
  }, []);
  useEffect(() => {
    void refresh();
    window.addEventListener("notes-saved", refresh);
    return () => window.removeEventListener("notes-saved", refresh);
  }, [refresh, pathname]);

  const notes = useMemo<NoteCard[]>(() => [
    ...free.map((n) => ({ ...n, id: `note:${n.id}`, noteId: n.id, href: `/notes?note=${n.id}`, title: n.title })),
    ...(fromBooks ?? []).filter((n) => bookTitles.has(n.book_id)).map((n) => {
      const text = noteText(n.content_text);
      return { id: `book:${n.book_id}`, bookId: n.book_id, href: `/notes?book=${n.book_id}`, title: bookTitles.get(n.book_id)!, text, words: wordCount(text), updatedAt: n.updated_at };
    }),
  ].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)), [free, fromBooks, bookTitles]);

  const create = useCallback((title: string) => {
    const id = crypto.randomUUID();
    setFree((prev) => [...prev, { id, title: title.trim() || "Untitled note", updatedAt: new Date().toISOString(), words: 0, text: "" }]);
    return id;
  }, [setFree]);
  const rename = useCallback((id: string, title: string) => setFree((prev) => prev.map((n) => (n.id === id ? { ...n, title: title.trim() || n.title } : n))), [setFree]);
  const remove = useCallback(async (note: NoteCard) => {
    if (note.noteId) {
      setFree((prev) => prev.filter((n) => n.id !== note.noteId));
      return forgetStudyState("global", contentKey(note.noteId));
    }
    const { error } = await createClient().from("notes").delete().eq("book_id", note.bookId!);
    if (error) return toast("That note couldn't be deleted. Try again.");
    await refresh();
  }, [setFree, refresh]);

  return { notes, loading: !ready || fromBooks === null, failed, refresh, create, rename, remove };
}

/** One of those notes, with the same shape as a book's notes so the same editor works for both. */
/** `title` lets the note come into being with its first words, for notes that belong to a video. */
export function useFreeNote(id: string, title?: string) {
  const key = contentKey(id);
  const [html, setHtml] = useStudyState("global", key, "");
  const status = useSaveStatus("global", key);
  const [list, setList] = useFreeNotes();
  const listReady = useStudyReady("global", "noteList");
  const note = list.find((n) => n.id === id);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; html: string } | null>(null);

  const describe = useCallback(() => {
    if (!waiting.current) return;
    clearTimeout(waiting.current.timer);
    const text = noteText(waiting.current.html);
    waiting.current = null;
    const facts = { text: text.slice(0, KEPT_TEXT), words: wordCount(text), updatedAt: new Date().toISOString() };
    setList((prev) => (prev.some((n) => n.id === id) ? prev.map((n) => (n.id === id ? { ...n, ...facts } : n)) : title && text ? [...prev, { id, title, ...facts }] : prev));
  }, [id, title, setList]);
  useEffect(() => describe, [describe]);

  const update = useCallback((next: string) => {
    setHtml(next);
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = { html: next, timer: setTimeout(describe, 700) };
  }, [setHtml, describe]);
  const rename = useCallback((title: string) => setList((prev) => prev.map((n) => (n.id === id ? { ...n, title: title.trim() || n.title } : n))), [id, setList]);
  const retry = async () => retrySave("global", key);
  const notes: Pick<Notes, "html" | "status" | "update" | "retryLoad" | "retrySave"> = { html, status, update, retryLoad: retry, retrySave: retry };
  return { note, missing: listReady && !note, notes, rename };
}
