"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BookDocument, type LoadedPage, type PageProgress } from "@/lib/document/book";
import type { ExtractionMethod, OutlineItem } from "@/lib/document/model";
import type { Book } from "@/lib/types/database.types";

export function useBook(book: Book) {
  const [doc, setDoc] = useState<BookDocument | null>(null);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let opened: BookDocument | null = null;
    setError(null);
    BookDocument.open(book, createClient()).then(
      (d) => {
        if (cancelled) return d.close();
        opened = d;
        setDoc(d);
        void d.loadOutline().then((o) => !cancelled && setOutline(o));
      },
      (err: Error) => !cancelled && setError(err.message)
    );
    return () => {
      cancelled = true;
      setDoc(null);
      opened?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, attempt]);

  return { doc, outline, error, retry: () => setAttempt((a) => a + 1) };
}

export type PageState = {
  page: LoadedPage | null;
  progress: PageProgress | null;
  error: string | null;
  /** Gemini's version, ready to replace the file's own text. */
  better?: LoadedPage | null;
};
/** Stay on a page this long before Gemini is asked for it, so flipping through a book costs nothing. */
const SETTLE_MS = 700;
const READ_AHEAD = 2;

export function usePage(doc: BookDocument | null, pageNumber: number, method: ExtractionMethod) {
  const [state, setState] = useState<PageState & { for: string }>({ page: null, progress: null, error: null, for: "" });
  const [attempt, setAttempt] = useState(0);
  const wanted = `${method}:${pageNumber}`;

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState({ page: null, progress: { stage: "reading", fraction: 0 }, error: null, for: wanted });

    /** Gemini's version of this page, then the next ones, all while you read. */
    const improve = async (page: LoadedPage) => {
      if (page.improving) {
        try {
          const better = await doc.upgrade(pageNumber);
          if (!cancelled) setState((s) => ({ ...s, better }));
        } catch (err) {
          if (!cancelled) setState((s) => ({ ...s, page: s.page && { ...s.page, improving: false, fallbackReason: (err as Error).message } }));
        }
      }
      for (let n = pageNumber + 1; n <= Math.min(doc.pageCount, pageNumber + READ_AHEAD); n++) {
        if (cancelled || !doc.geminiIsWell()) return;
        await doc.upgrade(n).catch(() => {});
      }
    };
    doc.page(pageNumber, method, (progress) => !cancelled && setState((s) => (s.page ? s : { ...s, progress }))).then(
      (page) => {
        if (cancelled) return;
        setState({ page, progress: null, error: null, for: wanted });
        if (method === "gemini" && doc.pdf) timer = setTimeout(() => void improve(page), SETTLE_MS);
      },
      (err: Error) => !cancelled && setState({ page: null, progress: null, error: err.message || "This page couldn't be read.", for: wanted })
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [doc, pageNumber, method, wanted, attempt]);

  /** Shows Gemini's version. */
  const adopt = useCallback(() => {
    doc?.adopt(pageNumber);
    setState((s) => (s.better ? { ...s, page: s.better, better: null } : s));
  }, [doc, pageNumber]);

  const retry = useCallback(() => {
    doc?.forget(pageNumber, method);
    setAttempt((a) => a + 1);
  }, [doc, pageNumber, method]);

  // Never pair the new page number with the previous page's text.
  const current: PageState = state.for === wanted ? state : { page: null, progress: { stage: "reading", fraction: 0 }, error: null };
  return { ...current, retry, adopt };
}
