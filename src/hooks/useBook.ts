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

export type PageState = { page: LoadedPage | null; progress: PageProgress | null; error: string | null };

export function usePage(doc: BookDocument | null, pageNumber: number, method: ExtractionMethod) {
  const [state, setState] = useState<PageState & { for: string }>({ page: null, progress: null, error: null, for: "" });
  const [attempt, setAttempt] = useState(0);
  const wanted = `${method}:${pageNumber}`;

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    setState({ page: null, progress: { stage: "reading", fraction: 0 }, error: null, for: wanted });
    doc.page(pageNumber, method, (progress) => !cancelled && setState((s) => (s.page ? s : { ...s, progress }))).then(
      (page) => !cancelled && setState({ page, progress: null, error: null, for: wanted }),
      (err: Error) => !cancelled && setState({ page: null, progress: null, error: err.message || "This page couldn't be read.", for: wanted })
    );
    return () => {
      cancelled = true;
    };
  }, [doc, pageNumber, method, wanted, attempt]);

  const retry = useCallback(() => {
    doc?.forget(pageNumber, method);
    setAttempt((a) => a + 1);
  }, [doc, pageNumber, method]);

  // Never pair the new page number with the previous page's text.
  const current: PageState = state.for === wanted ? state : { page: null, progress: { stage: "reading", fraction: 0 }, error: null };
  return { ...current, retry };
}
