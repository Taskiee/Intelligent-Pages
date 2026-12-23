"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Study data shared by every panel, saved on this device at once and to the
 * account shortly after. There is one copy per key in the page, so two panels
 * can never overwrite each other with stale data.
 */
type Entry = {
  value: unknown;
  updatedAt: number;
  loaded: boolean;
  listeners: Set<() => void>;
  timer: ReturnType<typeof setTimeout> | null;
  scope: string;
  key: string;
};
const entries = new Map<string, Entry>();
let owner: string | null = null;

const storageKey = (scope: string, key: string) => `vbr:${owner ?? "anon"}:${scope}:${key}`;

/** Called with the signed-in user so accounts sharing a browser stay separate. */
export function setStudyOwner(userId: string) {
  if (owner === userId) return;
  owner = userId;
  entries.clear();
}

function getEntry<T>(scope: string, key: string, initial: T): Entry {
  const id = `${scope}:${key}`;
  let e = entries.get(id);
  if (!e) {
    e = { value: initial, updatedAt: 0, loaded: false, listeners: new Set(), timer: null, scope, key };
    entries.set(id, e);
  }
  return e;
}

async function load(e: Entry) {
  if (e.loaded || !owner) return;
  e.loaded = true;
  try {
    const raw = localStorage.getItem(storageKey(e.scope, e.key));
    if (raw) {
      const saved = JSON.parse(raw) as { value: unknown; updatedAt: number };
      e.value = saved.value;
      e.updatedAt = saved.updatedAt;
      e.listeners.forEach((l) => l());
    }
  } catch {
    // Unreadable local copy. The account copy below replaces it.
  }
  const { data, error } = await createClient().from("study_state").select("value, updated_at").eq("scope", e.scope).eq("key", e.key).maybeSingle();
  if (error) return console.warn(`[study] ${e.key} is only saved on this device:`, error.message);
  const remote = data ? Date.parse(data.updated_at) : 0;
  if (data && remote > e.updatedAt) {
    e.value = data.value;
    e.updatedAt = remote;
    e.listeners.forEach((l) => l());
  } else if (e.updatedAt > remote) save(e, 0);
}

function save(e: Entry, delay: number) {
  if (e.timer) clearTimeout(e.timer);
  e.timer = setTimeout(async () => {
    e.timer = null;
    if (!owner) return;
    const { error } = await createClient().from("study_state").upsert(
      {
        user_id: owner, scope: e.scope, key: e.key, book_id: e.scope === "global" ? null : e.scope,
        value: e.value, updated_at: new Date(e.updatedAt).toISOString(),
      },
      { onConflict: "user_id,scope,key" }
    );
    if (error) console.warn(`[study] ${e.key} is only saved on this device:`, error.message);
  }, delay);
}

export function useStudyState<T>(scope: string, key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const entry = getEntry(scope, key, initial);
  const subscribe = useCallback((l: () => void) => {
    entry.listeners.add(l);
    return () => void entry.listeners.delete(l);
  }, [entry]);
  const value = useSyncExternalStore(subscribe, () => entry.value as T, () => initial);
  useEffect(() => void load(entry), [entry]);

  const set = useCallback((next: T | ((prev: T) => T)) => {
    const resolved = typeof next === "function" ? (next as (p: T) => T)(entry.value as T) : next;
    if (resolved === entry.value) return;
    entry.value = resolved;
    entry.updatedAt = Date.now();
    try {
      localStorage.setItem(storageKey(entry.scope, entry.key), JSON.stringify({ value: resolved, updatedAt: entry.updatedAt }));
    } catch {
      // Too big for this browser's storage (large sketches). The account copy still saves.
    }
    entry.listeners.forEach((l) => l());
    save(entry, 900);
  }, [entry]);
  return [value, set];
}
