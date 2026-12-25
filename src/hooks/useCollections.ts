"use client";

import { useCallback, useMemo } from "react";
import { useStudyReady, useStudyState } from "@/lib/study/store";

/** A named folder. Something can be in several folders, and deleting a folder never deletes what's in it. */
export type Collection = { id: string; name: string; items: string[]; createdAt: string };
export type CollectionKind = "books" | "notes";
const KEYS: Record<CollectionKind, string> = { books: "collections", notes: "noteGroups" };
const NONE: Collection[] = [];

export function useCollections(kind: CollectionKind) {
  const [all, setAll] = useStudyState<Collection[]>("global", KEYS[kind], NONE);
  const ready = useStudyReady("global", KEYS[kind]);
  const collections = useMemo(() => [...all].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [all]);
  const create = useCallback((name: string, items: string[] = []) => {
    const id = crypto.randomUUID();
    setAll((prev) => [...prev, { id, name: name.trim(), items, createdAt: new Date().toISOString() }]);
    return id;
  }, [setAll]);
  const patch = useCallback((id: string, change: Partial<Collection>) => setAll((prev) => prev.map((c) => (c.id === id ? { ...c, ...change } : c))), [setAll]);
  const toggle = useCallback((id: string, item: string) => setAll((prev) => prev.map((c) => (c.id === id ? { ...c, items: c.items.includes(item) ? c.items.filter((x) => x !== item) : [...c.items, item] } : c))), [setAll]);
  const remove = useCallback((id: string) => setAll((prev) => prev.filter((c) => c.id !== id)), [setAll]);
  return { collections, ready, create, patch, toggle, remove };
}
