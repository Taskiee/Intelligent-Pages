"use client";

import { useEffect, useState } from "react";
import type { BookDocument, LoadedPage } from "@/lib/document/book";
import { detectLang, isLang, type Lang } from "@/lib/narration/language";
import { useStudyReady, useStudyState } from "@/lib/study/store";

/**
 * The book's language: the one chosen, or else recognised from its text.
 * `ready` turns true once it's known whether one was chosen, because scanned
 * pages must not be read in the wrong language first.
 */
export function useBookLang(bookId: string, doc: BookDocument | null, page: LoadedPage | null) {
  const [chosen, setChosen] = useStudyState<Lang | null>(bookId, "lang", null);
  const ready = useStudyReady(bookId, "lang");
  const [found, setFound] = useState<Lang | null>(null);
  useEffect(() => {
    if (found || !page) return;
    // A scan read as English says nothing about the book's language.
    if (page.source === "ocr") return setFound(page.elements.some((e) => e.lang === "hi") ? "hi" : null);
    setFound(detectLang(page.elements.map((e) => e.text).join(" ")));
  }, [page, found]);
  const lang = isLang(chosen) ? chosen : (found ?? "en");
  if (doc && ready) doc.setLang(isLang(chosen) ? chosen : null);
  return { lang, chosen: isLang(chosen) ? chosen : null, setLang: setChosen, ready };
}
