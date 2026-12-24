"use client";

import { useEffect, useRef } from "react";
import { COVER_VERSION, makeCover } from "@/components/library/uploadBook";
import { useStudyReady, useStudyState } from "@/lib/study/store";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";
import { useOpened } from "./useOpened";

const NONE: Record<string, number> = {};
export const useCoverVersions = () => useStudyState<Record<string, number>>("global", "covers", NONE);

/** Draws covers for PDFs added before covers existed, one at a time and only once each. */
export function useCovers(books: Book[], refresh: () => Promise<void>) {
  const [versions, setVersions] = useCoverVersions();
  const [, setOpened] = useOpened();
  const ready = useStudyReady("global", "covers");
  const openedReady = useStudyReady("global", "opened");
  const busy = useRef(false);
  const next = ready && openedReady ? books.find((b) => b.format === "pdf" && (versions[b.id] ?? 0) < COVER_VERSION) : undefined;

  useEffect(() => {
    if (!next || busy.current) return;
    busy.current = true;
    void (async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase.storage.from("books").download(next.storage_path);
        const { openPdf } = await import("@/lib/document/pdf");
        const pdf = data && (await openPdf(await data.arrayBuffer()));
        const cover = pdf && (await makeCover(pdf));
        void pdf?.destroy();
        if (cover) {
          // Saving the cover changes the row's date, so note the real one first.
          setOpened((prev) => (prev[next.id] ? prev : { ...prev, [next.id]: next.updated_at }));
          await supabase.from("books").update({ thumbnail_url: cover }).eq("id", next.id);
          await refresh();
        }
      } catch {
        // The title cover stays.
      } finally {
        busy.current = false;
        setVersions((prev) => ({ ...prev, [next.id]: COVER_VERSION }));
      }
    })();
  }, [next, refresh, setOpened, setVersions]);
}
