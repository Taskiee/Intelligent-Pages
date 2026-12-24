"use client";

import { useCallback, useEffect, useRef } from "react";
import { BookDocument } from "@/lib/document/book";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";

/** Opens a book's file only when something needs its text, and closes it afterwards. */
export function useLazyDoc(book: Book) {
  const job = useRef<Promise<BookDocument> | null>(null);
  useEffect(() => () => {
    void job.current?.then((d) => d.close(), () => {});
    job.current = null;
  }, [book.id]);
  return useCallback(() => {
    if (!job.current) {
      const opening = BookDocument.open(book, createClient());
      job.current = opening;
      opening.catch(() => (job.current = null));
    }
    return job.current;
  }, [book]);
}
export type GetDoc = () => Promise<BookDocument>;
