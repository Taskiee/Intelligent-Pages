"use client";

import { useCallback, useEffect } from "react";
import { removeCopies, type SharedLink } from "@/lib/share/links";
import { useStudyReady, useStudyState } from "@/lib/study/store";

const NONE: SharedLink[] = [];

/** Links that have been handed out. Ones that ran out are cleared away with their files. */
export function useShares() {
  const [links, setLinks] = useStudyState<SharedLink[]>("global", "shares", NONE);
  const ready = useStudyReady("global", "shares");
  useEffect(() => {
    if (!ready) return;
    const old = links.filter((l) => Date.parse(l.until) < Date.now());
    if (!old.length) return;
    void removeCopies(old.flatMap((l) => l.copy ?? [])).then((gone) => gone && setLinks((prev) => prev.filter((l) => !old.some((o) => o.id === l.id))));
  }, [ready, links, setLinks]);
  const add = useCallback((link: SharedLink) => setLinks((prev) => (prev.some((l) => l.id === link.id) ? prev : [link, ...prev])), [setLinks]);
  const stop = useCallback(async (link: SharedLink) => {
    const gone = !link.copy || (await removeCopies([link.copy]));
    if (gone) setLinks((prev) => prev.filter((l) => l.id !== link.id));
    return gone;
  }, [setLinks]);
  return { links: links.filter((l) => Date.parse(l.until) > Date.now()), ready, add, stop };
}
