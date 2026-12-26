"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useWorkspace } from "@/components/shell/Workspace";
import { useReview } from "@/hooks/useReview";
import { needsTopics, planRows, type BookTopics, type FoundVideo, type Learning } from "@/lib/suggest";
import { useStudyReady, useStudyState } from "@/lib/study/store";

const NO_TOPICS: Record<string, BookTopics> = {};
const NO_LEARNING: Learning = { topics: [], key: "", at: "" };
const NO_IDS: string[] = [];
const MOST_BOOKS = 4;

/** Videos the reader said no to. */
export const useNotInterested = () => useStudyState<string[]>("global", "videosHidden", NO_IDS);

/** What to look for on YouTube, from the reader's books and the questions they missed. */
export function useTopics() {
  const { books } = useWorkspace();
  const { items, ready: reviewReady } = useReview();
  const [byBook, setByBook] = useStudyState("global", "videoTopics", NO_TOPICS);
  const [learning, setLearning] = useStudyState("global", "videoLearning", NO_LEARNING);
  const topicsReady = useStudyReady("global", "videoTopics");
  const learningReady = useStudyReady("global", "videoLearning");
  const ready = topicsReady && learningReady && reviewReady;
  const [working, setWorking] = useState(true);
  const asked = useRef(false);
  // The library already lists books with the last opened first.
  const order = useMemo(() => books.slice(0, 12).map((b) => b.id), [books]);
  const missed = useMemo(() => [...items].sort((a, b) => b.due.localeCompare(a.due)).slice(0, 12).map((i) => i.question), [items]);

  useEffect(() => {
    // Once a visit at most, so the free AI allowance lasts.
    if (!ready || asked.current) return;
    asked.current = true;
    const now = Date.now();
    const need = order.filter((id) => needsTopics(byBook[id], now)).slice(0, MOST_BOOKS);
    const key = missed.slice(0, 6).join("|").slice(0, 400);
    const stale = missed.length > 0 && learning.key !== key && now - Date.parse(learning.at || "2000-01-01") > 20 * 3_600_000;
    if (!need.length && !stale) return setWorking(false);
    fetch("/api/videos/topics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ books: need, missed: stale ? missed : [] }) })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { books: Record<string, BookTopics>; learning: Learning["topics"] };
        setByBook((prev) => ({ ...prev, ...data.books }));
        if (stale && data.learning.length) setLearning({ topics: data.learning, key, at: new Date().toISOString() });
      })
      .catch(() => {})
      .finally(() => setWorking(false));
  }, [ready, order, byBook, missed, learning, setByBook, setLearning]);

  const rows = useMemo(() => planRows(order, byBook, missed.length ? learning.topics : []), [order, byBook, learning, missed.length]);
  return { rows, fromMissed: missed.length > 0 && learning.topics.length > 0, working: !ready || working };
}

export type Search = { videos: FoundVideo[]; error?: string; code?: string };
const kept = new Map<string, Promise<Search>>();
/** Each search is asked for once while the app is open. The server keeps it for longer. */
function search(q: string): Promise<Search> {
  const id = q.toLowerCase().trim();
  let going = kept.get(id);
  if (!going) {
    going = fetch(`/api/videos/search?q=${encodeURIComponent(id)}`).then(async (res) => {
      const data = await res.json();
      return res.ok ? { videos: data.videos as FoundVideo[] } : { videos: [], error: data.error, code: data.code };
    }).catch(() => ({ videos: [], error: "The search didn't go through. Check your connection.", code: "offline" }));
    kept.set(id, going);
    void going.then((r) => r.error && r.code !== "not_configured" && kept.delete(id));
  }
  return going;
}
/** Results for several searches at once, or null while they load. */
export function useSearches(queries: string[], attempt = 0): Search[] | null {
  const id = queries.join("\n");
  const [found, setFound] = useState<{ id: string; results: Search[] } | null>(null);
  useEffect(() => {
    let live = true;
    if (id) void Promise.all(id.split("\n").map(search)).then((results) => live && setFound({ id, results }));
    return () => void (live = false);
  }, [id, attempt]);
  return found?.id === id ? found.results : null;
}
