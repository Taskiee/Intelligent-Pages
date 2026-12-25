"use client";

/**
 * Books kept on this device, so an opened book works without a connection.
 * public/sw.js keeps the app itself. Everything here is best effort.
 */
const BOOKS = "vbr-books-v1";
/** Private data. Removed when someone signs out. */
const PRIVATE = [BOOKS, "vbr-pages-v1", "vbr-data-v1"];
const MAX_BOOKS = 20;
const urlFor = (path: string) => `/kept-book/${encodeURIComponent(path)}`;

export async function keptBook(path: string): Promise<Blob | null> {
  try {
    const hit = await (await caches.open(BOOKS)).match(urlFor(path));
    return hit ? await hit.blob() : null;
  } catch {
    return null; // private browsing, or storage turned off
  }
}
export async function keepBook(path: string, file: Blob) {
  try {
    const cache = await caches.open(BOOKS);
    // Opening a book again moves it to the newest end.
    await cache.delete(urlFor(path));
    await cache.put(urlFor(path), new Response(file, { headers: { "content-type": file.type || "application/octet-stream" } }));
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_BOOKS)).map((k) => cache.delete(k)));
  } catch {
    // Out of space. The book is downloaded again next time.
  }
}
const DATA = "vbr-data-v1";
const MAX_TEXTS = 3000;
let kept = 0;
/** Text of a scanned or improved page, which can't be worked out again without a connection. */
export async function keepText(key: string, value: unknown) {
  try {
    const cache = await caches.open(DATA);
    await cache.put(`/kept-text/${key}`, new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } }));
    if (++kept % 50) return;
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_TEXTS)).map((k) => cache.delete(k)));
  } catch {
    // Out of space, or storage is off.
  }
}
export async function keptText<T>(key: string): Promise<T | null> {
  try {
    const hit = await (await caches.open(DATA)).match(`/kept-text/${key}`);
    return hit ? ((await hit.json()) as T) : null;
  } catch {
    return null;
  }
}
export async function forgetBook(path: string) {
  await caches.open(BOOKS).then((c) => c.delete(urlFor(path))).catch(() => {});
}
export async function forgetOffline() {
  await Promise.all(PRIVATE.map((n) => caches.delete(n))).catch(() => {});
}

export async function startOffline() {
  if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
  await navigator.serviceWorker.register("/sw.js").catch((err) => console.warn("[offline] not available:", err));
}
/** Keeps this page, and the parts of the app it has loaded so far. */
export async function keepPage(path: string) {
  if (!("serviceWorker" in navigator) || !navigator.onLine) return;
  const { active } = await navigator.serviceWorker.ready;
  const parts = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => /\/_next\/static\/|\/fonts\/|\/tts\/|pdf\.worker|cdn\.jsdelivr\.net/.test(u));
  active?.postMessage({ type: "keep", path, parts: Array.from(new Set(parts)) });
}
