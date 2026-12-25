"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { BookDocument, type LoadedPage, type PageProgress } from "@/lib/document/book";
import { Improver } from "@/lib/document/improver";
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
  /** AI's version, ready to replace the page's own text. */
  better?: LoadedPage | null;
};

export function usePage(doc: BookDocument | null, pageNumber: number, method: ExtractionMethod, lang = "") {
  const [state, setState] = useState<PageState & { for: string }>({ page: null, progress: null, error: null, for: "" });
  const [attempt, setAttempt] = useState(0);
  const wanted = `${lang}:${method}:${pageNumber}`;

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    let ready: LoadedPage | null = null;
    setState({ page: null, progress: { stage: "reading", fraction: 0 }, error: null, for: wanted });
    const stop = doc.onImproved((m, page) => {
      if (m !== method || page.pageNumber !== pageNumber) return;
      ready = page;
      setState((s) => (s.page?.improving ? { ...s, better: page } : s));
    });
    doc.page(pageNumber, method, (progress) => !cancelled && setState((s) => (s.page ? s : { ...s, progress }))).then(
      (page) => !cancelled && setState({ page, progress: null, error: null, for: wanted, better: page.improving ? ready : null }),
      (err: Error) => !cancelled && setState({ page: null, progress: null, error: err.message || "This page couldn't be read.", for: wanted })
    );
    return () => {
      cancelled = true;
      stop();
    };
  }, [doc, pageNumber, method, wanted, attempt]);

  /** Shows AI's version. */
  const adopt = useCallback(() => {
    doc?.adopt(pageNumber, method);
    setState((s) => (s.better ? { ...s, page: s.better, better: null } : s));
  }, [doc, pageNumber, method]);

  const retry = useCallback(() => {
    doc?.forget(pageNumber, method);
    setAttempt((a) => a + 1);
  }, [doc, pageNumber, method]);

  // Never pair the new page number with the previous page's text.
  const current: PageState = state.for === wanted ? state : { page: null, progress: { stage: "reading", fraction: 0 }, error: null };
  return { ...current, retry, adopt };
}

/** Reads and improves the book in the background while it's open. Null in Standard, and for files that aren't PDFs. */
export function useImprover(doc: BookDocument | null, method: ExtractionMethod | null, pageNumber: number, playing: boolean, lang = "") {
  const [worker, setWorker] = useState<Improver | null>(null);
  const page = useRef(pageNumber);
  page.current = pageNumber;
  useEffect(() => {
    if (!doc?.pdf || !method || method === "standard") return;
    const w = new Improver(doc, method);
    w.start(page.current);
    setWorker(w);
    return () => {
      w.stop();
      setWorker(null);
    };
    // A different language means scanned pages are read, and improved, again.
  }, [doc, method, lang]);
  useEffect(() => worker?.setPage(pageNumber), [worker, pageNumber]);
  useEffect(() => worker?.setPlaying(playing), [worker, playing]);
  const status = useSyncExternalStore(worker?.subscribe ?? never, worker?.getSnapshot ?? nothing, nothing);
  return { status, retry: useCallback(() => worker?.retry(), [worker]) };
}
export type Improving = ReturnType<typeof useImprover>;
const never = () => () => {};
const nothing = () => null;
