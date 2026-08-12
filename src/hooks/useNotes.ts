"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const AUTOSAVE_DELAY_MS = 800;

/**
 * One note document per book, shared between the floating Notes panel and
 * the docked Focus Mode panel — both read/write the same row, so there's
 * never a duplicated copy of the content.
 */
export function useNotes(bookId: string) {
  const supabase = createClient();
  const [html, setHtml] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "saving" | "saved" | "error">("loading");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from("notes")
      .select("content_html")
      .eq("book_id", bookId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        setHtml(data?.content_html ?? "");
        setStatus("idle");
      });
    return () => {
      cancelled = true;
    };
  }, [bookId, supabase]);

  const persist = useCallback(
    (nextHtml: string) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setStatus("saving");
      saveTimer.current = setTimeout(async () => {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;

        const plain = nextHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        const { error } = await supabase.from("notes").upsert(
          {
            book_id: bookId,
            user_id: user.id,
            content_html: nextHtml,
            content_text: plain,
          },
          { onConflict: "book_id" }
        );
        setStatus(error ? "error" : "saved");
      }, AUTOSAVE_DELAY_MS);
    },
    [bookId, supabase]
  );

  const updateHtml = useCallback(
    (nextHtml: string) => {
      setHtml(nextHtml);
      persist(nextHtml);
    },
    [persist]
  );

  /**
   * Appends captured Notes-Mode text at the current cursor position if the
   * editor is focused, otherwise at the end. Dedupes an identical
   * back-to-back capture (same trailing block) to avoid double-appends from
   * a jittery drag-release.
   */
  const insertCapturedText = useCallback(
    (paragraphs: string[], editorEl: HTMLElement | null) => {
      const block = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("");
      if (!block) return;

      setHtml((prev) => {
        if (prev.endsWith(block)) return prev; // dedupe identical back-to-back capture

        let next: string;
        const selection = window.getSelection();
        const isEditorFocused =
          editorEl && selection && selection.rangeCount > 0 && editorEl.contains(selection.anchorNode);

        if (isEditorFocused && editorEl) {
          const range = selection!.getRangeAt(0);
          range.deleteContents();
          const fragment = range.createContextualFragment(block);
          range.insertNode(fragment);
          next = editorEl.innerHTML;
        } else {
          next = prev + block;
        }
        persist(next);
        return next;
      });
    },
    [persist]
  );

  return { html, status, updateHtml, insertCapturedText };
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
