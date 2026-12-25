"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const AUTOSAVE_MS = 800;
export type NotesStatus = "loading" | "unavailable" | "idle" | "saving" | "saved" | "error";
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One note document per book, shared by the floating and docked panels. */
export function useNotes(bookId: string, userId: string) {
  const [html, setHtml] = useState("");
  const [status, setStatus] = useState<NotesStatus>("loading");
  const latest = useRef("");
  const ready = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    const { data, error } = await createClient().from("notes").select("content_html").eq("book_id", bookId).maybeSingle();
    // Never let editing start over notes that failed to load, or saving would erase them.
    if (error) return setStatus("unavailable");
    ready.current = true;
    latest.current = data?.content_html ?? "";
    setHtml(latest.current);
    setStatus("idle");
  }, [bookId]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const content = latest.current;
    const { error } = await createClient().from("notes").upsert(
      { book_id: bookId, user_id: userId, content_html: content, content_text: content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() },
      { onConflict: "book_id" }
    );
    if (latest.current === content) setStatus(error ? "error" : "saved");
    // The note cards may have loaded just before this save finished.
    if (!error) window.dispatchEvent(new Event("notes-saved"));
  }, [bookId, userId]);

  useEffect(() => {
    void load();
    const leaving = () => {
      if (timer.current) void flush();
    };
    document.addEventListener("visibilitychange", leaving);
    return () => {
      document.removeEventListener("visibilitychange", leaving);
      leaving();
      ready.current = false;
    };
  }, [load, flush]);

  const update = useCallback((next: string) => {
    if (!ready.current || next === latest.current) return;
    latest.current = next;
    setHtml(next);
    setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  }, [flush]);

  /** Adds text from the book to the end of the notes. Returns false if notes aren't available. */
  const capture = useCallback((text: string) => {
    if (!ready.current) return false;
    const block = text.split(/\n{2,}/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).map((p) => `<p>${escapeHtml(p)}</p>`).join("");
    if (block && !latest.current.endsWith(block)) update(latest.current.replace(/(<p><\/p>)+$/, "") + block);
    return true;
  }, [update]);

  return { html, status, update, capture, retryLoad: load, retrySave: flush };
}
export type Notes = ReturnType<typeof useNotes>;
