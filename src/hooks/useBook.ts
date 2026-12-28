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

const RANK: Record<ExtractionMethod, number> = { standard: 0, ebook: 1, gemini: 2 };

export function usePage(doc: BookDocument | null, pageNumber: number, method: ExtractionMethod, lang = "") {
  const [state, setState] = useState<PageState & { for: string }>({ page: null, progress: null, error: null, for: "" });
  const [attempt, setAttempt] = useState(0);
  const wanted = `${lang}:${method}:${pageNumber}`;

  const last = useRef(method);
  useEffect(() => {
    if (!doc) return;
    // Coming back to a method shows what was finished before, or while away.
    if (last.current !== method) doc.release(method);
    last.current = method;
    let cancelled = false;
    let waiting: LoadedPage | null = null;
    /** Offers a version that is better than the one showing, but never beyond the method chosen. */
    const offer = (page: LoadedPage | null) => {
      if (cancelled || !page || RANK[page.version ?? "standard"] > RANK[method]) return;
      const better = (than: LoadedPage | null | undefined) => !than || page.redone || RANK[page.version ?? "standard"] > RANK[than.version ?? "standard"];
      if (better(waiting)) waiting = page;
      setState((s) => (s.page && s.for === wanted && better(s.page) && better(s.better) ? { ...s, better: { ...page, improving: page.version !== method } } : s));
    };
    setState({ page: null, progress: { stage: "reading", fraction: 0 }, error: null, for: wanted });
    const stop = doc.onImproved((_, page) => page.pageNumber === pageNumber && offer(page));
    doc.page(pageNumber, method, (progress) => !cancelled && setState((s) => (s.page ? s : { ...s, progress }))).then(
      (page) => {
        if (cancelled) return;
        setState({ page, progress: null, error: null, for: wanted, better: null });
        if (!page.improving) return;
        offer(waiting);
        if (method !== "standard") void doc.latest(pageNumber, method).then(offer);
      },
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
  const [helper, setHelper] = useState<Improver | null>(null);
  const page = useRef(pageNumber);
  page.current = pageNumber;
  useEffect(() => {
    if (!doc?.pdf || !method || method === "standard") return;
    const w = new Improver(doc, method);
    // With Gemini chosen the Ebook version is made too, so there's always a good page to read
    // while Gemini is busy. It asks Groq first, which leaves Gemini's allowance for the pictures.
    const spare = method === "gemini" ? new Improver({ pageCount: doc.pageCount, finished: (m) => doc.finished(m), readStandard: (n) => doc.readStandard(n), improve: (pages, m) => doc.improve(pages, m, true) }, "ebook") : null;
    [w, spare].forEach((x) => x?.start(page.current));
    setWorker(w);
    setHelper(spare);
    return () => {
      [w, spare].forEach((x) => x?.stop());
      setWorker(null);
      setHelper(null);
    };
    // A different language means scanned pages are read, and improved, again.
  }, [doc, method, lang]);
  useEffect(() => [worker, helper].forEach((w) => w?.setPage(pageNumber)), [worker, helper, pageNumber]);
  useEffect(() => [worker, helper].forEach((w) => w?.setPlaying(playing)), [worker, helper, playing]);
  const status = useSyncExternalStore(worker?.subscribe ?? never, worker?.getSnapshot ?? nothing, nothing);
  return { status, retry: useCallback(() => worker?.retry(), [worker]) };
}
/** Waits before asking Gemini again for a page the reader wants redone. */
const REDO_WAITS = [10_000, 20_000, 40_000];
export type Redo = { page: number; state: "working" | "waiting" | "failed"; message?: string };
/** Reads single pages again with Gemini. The version already saved stays until the new one is ready. */
export function useRedo(doc: BookDocument | null) {
  const [redo, setRedo] = useState<Redo | null>(null);
  const run = useRef(0);
  useEffect(() => () => void run.current++, [doc]);
  const start = useCallback(async (page: number) => {
    if (!doc) return;
    const mine = ++run.current;
    for (let i = 0; ; i++) {
      setRedo({ page, state: "working" });
      try {
        await doc.redo(page);
        if (mine === run.current) setRedo(null);
        return;
      } catch (err) {
        if (mine !== run.current) return;
        const { code, message } = err as { code?: string; message: string };
        const hopeless = code === "blocked" || code === "daily_limit" || code === "signed_out" || code === "not_configured" || code === "offline";
        if (hopeless || i >= REDO_WAITS.length) return setRedo({ page, state: "failed", message });
        setRedo({ page, state: "waiting" });
        await new Promise((r) => setTimeout(r, REDO_WAITS[i]));
        if (mine !== run.current) return;
      }
    }
  }, [doc]);
  return { redo, start, clear: useCallback(() => setRedo(null), []) };
}
export type Improving = ReturnType<typeof useImprover>;
const never = () => () => {};
const nothing = () => null;
