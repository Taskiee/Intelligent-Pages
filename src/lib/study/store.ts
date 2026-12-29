"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { mergeCopies } from "./merge";

/**
 * Study data shared by every panel, saved on this device at once and to the
 * account shortly after. There is one copy per key in the page, so two panels
 * can never overwrite each other with stale data.
 */
type Entry = {
  value: unknown;
  updatedAt: number;
  loaded: boolean;
  /** The account copy couldn't be reached, so edits are kept to be merged into it later. */
  offline?: boolean;
  /** When the copy on this device was last changed before those edits. */
  localAt?: number;
  /** The last save didn't reach the account. */
  unsaved?: boolean;
  /** A save is waiting or on its way. */
  saving?: boolean;
  /** Date of the account copy that this one was last the same as. */
  synced?: number;
  /** The account copy has arrived, or can't. Until then edits are queued so they land on top of it. */
  ready: boolean;
  queued: unknown[];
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
    e = { value: initial, updatedAt: 0, loaded: false, ready: false, queued: [], listeners: new Set(), timer: null, scope, key };
    entries.set(id, e);
  }
  return e;
}

function keepHere(e: Entry) {
  try {
    localStorage.setItem(storageKey(e.scope, e.key), JSON.stringify({ value: e.value, updatedAt: e.updatedAt, synced: e.synced }));
  } catch {
    // Too big for this browser's storage (large sketches). The account copy still saves.
  }
}

/** Deletions on their way. Loading waits for them, or it would bring back what was just deleted. */
const leaving = new Map<string, Promise<unknown>>();

async function load(e: Entry) {
  if (e.loaded || !owner) return;
  e.loaded = true;
  await leaving.get(`${e.scope}:${e.key}`)?.catch(() => {});
  try {
    const raw = e.offline ? null : localStorage.getItem(storageKey(e.scope, e.key));
    if (raw) {
      const saved = JSON.parse(raw) as { value: unknown; updatedAt: number; synced?: number };
      e.value = saved.value;
      e.updatedAt = saved.updatedAt;
      e.synced = saved.synced;
      e.listeners.forEach((l) => l());
    }
  } catch {
    // Unreadable local copy. The account copy below replaces it.
  }
  const localAt = e.localAt ?? e.updatedAt;
  const { data, error } = await createClient().from("study_state").select("value, updated_at").eq("scope", e.scope).eq("key", e.key).maybeSingle();
  if (error) {
    console.warn(`[study] ${e.key} is only saved on this device:`, error.message);
    // Show what's here, and keep collecting edits until the account answers.
    Object.assign(e, { offline: true, localAt, ready: true });
    e.listeners.forEach((l) => l());
    return;
  }
  e.offline = false;
  e.localAt = undefined;
  const remote = data ? Date.parse(data.updated_at) : 0;
  const edits = e.queued;
  if (data && remote > localAt) {
    // Something was changed while this loaded: redo it on the newer copy.
    e.value = edits.reduce((v: unknown, edit) => (typeof edit === "function" ? edit(v) : edit), data.value);
    e.updatedAt = edits.length ? Date.now() : remote;
  } else if (data && e.synced !== undefined && remote > e.synced) {
    // Changed here without a connection, and on another device since.
    e.value = mergeCopies(e.key, e.value, data.value);
    e.updatedAt = Date.now();
  }
  if (data) e.synced = remote;
  if (data) keepHere(e);
  e.ready = true;
  e.queued = [];
  e.listeners.forEach((l) => l());
  if (e.updatedAt > remote) save(e, 0);
}

function save(e: Entry, delay: number) {
  if (e.timer) clearTimeout(e.timer);
  e.saving = true;
  e.timer = setTimeout(async () => {
    e.timer = null;
    if (!owner) return;
    const at = e.updatedAt;
    const { error } = await createClient().from("study_state").upsert(
      {
        user_id: owner, scope: e.scope, key: e.key, book_id: e.scope === "global" ? null : e.scope,
        value: e.value, updated_at: new Date(e.updatedAt).toISOString(),
      },
      { onConflict: "user_id,scope,key" }
    );
    e.unsaved = !!error;
    if (!error) {
      e.synced = at;
      keepHere(e);
    }
    if (error) console.warn(`[study] ${e.key} is only saved on this device:`, error.message);
    if (!e.timer) e.saving = false;
    e.listeners.forEach((l) => l());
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
    if (!entry.ready || entry.offline) entry.queued.push(next);
    entry.value = resolved;
    entry.updatedAt = Date.now();
    keepHere(entry);
    entry.listeners.forEach((l) => l());
    if (entry.ready && !entry.offline) save(entry, 900);
  }, [entry]);
  return [value, set];
}

if (typeof window !== "undefined")
  window.addEventListener("online", () => entries.forEach((e) => {
    if (e.offline) {
      e.loaded = false;
      void load(e);
    } else if (e.unsaved) save(e, 0);
  }));

/** False until the saved copy has loaded, so a page doesn't flash "nothing here". */
export function useStudyReady(scope: string, key: string): boolean {
  const entry = getEntry<unknown>(scope, key, undefined);
  return useSyncExternalStore((l) => (entry.listeners.add(l), () => void entry.listeners.delete(l)), () => entry.ready, () => false);
}

export type SaveStatus = "loading" | "saving" | "saved" | "error";
/** Whether the account has the latest copy, for screens that say so. "error" means it's only on this device. */
export function useSaveStatus(scope: string, key: string): SaveStatus {
  const entry = getEntry<unknown>(scope, key, undefined);
  return useSyncExternalStore((l) => (entry.listeners.add(l), () => void entry.listeners.delete(l)), () => (!entry.ready ? "loading" : entry.saving ? "saving" : entry.offline || entry.unsaved ? "error" : "saved"), () => "loading");
}
export function retrySave(scope: string, key: string) {
  const e = entries.get(`${scope}:${key}`);
  if (!e) return;
  if (e.offline) {
    e.loaded = false;
    void load(e);
  } else save(e, 0);
}

/** The latest copy, for something that isn't on the screen. */
export async function readStudyState<T>(scope: string, key: string, initial: T): Promise<T> {
  const e = entries.get(`${scope}:${key}`);
  if (e?.ready) return (e.value as T | undefined) ?? initial;
  let here: { value: T; updatedAt: number } | null = null;
  try {
    here = JSON.parse(localStorage.getItem(storageKey(scope, key)) ?? "null");
  } catch {
    // Unreadable, so only the account's copy counts.
  }
  const { data, error } = await createClient().from("study_state").select("value, updated_at").eq("scope", scope).eq("key", key).maybeSingle();
  if (error && !here) throw new Error("This couldn't be loaded. Check your connection and try again.");
  return data && (!here || Date.parse(data.updated_at) >= here.updatedAt) ? (data.value as T) : (here?.value ?? initial);
}

/** Saves something new outside a component, where nothing is stored under this key yet. */
export function putStudyState(scope: string, key: string, value: unknown) {
  const e = getEntry<unknown>(scope, key, value);
  Object.assign(e, { value, updatedAt: Date.now(), loaded: true, ready: true, queued: [] });
  keepHere(e);
  e.listeners.forEach((l) => l());
  save(e, 0);
}

/** Deletes saved data here and in the account. */
export async function forgetStudyState(scope: string, key: string) {
  const id = `${scope}:${key}`;
  const e = entries.get(id);
  if (e?.timer) clearTimeout(e.timer);
  entries.delete(id);
  localStorage.removeItem(storageKey(scope, key));
  const job = (async () => {
    // A save that had already left must land first.
    for (let i = 0; e?.saving && !e.timer && i < 40; i++) await new Promise((r) => setTimeout(r, 50));
    localStorage.removeItem(storageKey(scope, key));
    await createClient().from("study_state").delete().eq("scope", scope).eq("key", key);
  })();
  leaving.set(id, job);
  try {
    await job;
  } finally {
    if (leaving.get(id) === job) leaving.delete(id);
  }
}
