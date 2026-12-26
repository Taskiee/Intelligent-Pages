// Keeps the app working without a connection. Pages always come from the
// network when there is one, so an update is never held back by this file.
const APP = "vbr-app-v1"; // scripts, styles, fonts, voice files: names change when contents do
const PAGES = "vbr-pages-v1"; // the library and opened books
const KEEP = [APP, PAGES, "vbr-data-v1", "vbr-books-v1", "vbr-narration-v1", "transformers-cache", "kokoro-voices"];
const MAX_APP = 700;

self.addEventListener("install", (e) => e.waitUntil(caches.open(APP).then((c) => c.addAll(["/offline.html", "/icon-owld-round.svg"])).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("vbr-") && !KEEP.includes(name)) await caches.delete(name);
  await self.clients.claim();
})()));

const isApp = (url) =>
  (url.origin === self.location.origin && /^\/(_next\/static|fonts|tts|excalidraw)\/|^\/pdf\.worker|^\/icon/.test(url.pathname)) ||
  (url.host === "cdn.jsdelivr.net" && /tesseract|transformers/.test(url.pathname));
const isPage = (path) => path === "/library" || path === "/cards" || path === "/quiz" || path === "/planner" || path === "/collections" || /^\/book\/[\w-]+$/.test(path);

async function appFile(request) {
  const cache = await caches.open(APP);
  const hit = await cache.match(request.url);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.status === 200) await cache.put(request.url, res.clone()).catch(() => {});
  return res;
}
async function page(request) {
  const { pathname } = new URL(request.url);
  try {
    const res = await fetch(request);
    if (res.ok && !res.redirected && isPage(pathname)) {
      const copy = res.clone();
      await (await caches.open(PAGES)).put(pathname, copy).catch(() => {});
    }
    return res;
  } catch {
    return (await (await caches.open(PAGES)).match(pathname)) ?? (await caches.match("/offline.html"));
  }
}
self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && url.origin === self.location.origin) e.respondWith(page(request));
  else if (isApp(url)) e.respondWith(appFile(request));
});

self.addEventListener("message", (e) => {
  if (e.data?.type !== "keep") return;
  e.waitUntil((async () => {
    const res = await fetch(e.data.path, { credentials: "same-origin" }).catch(() => null);
    if (res?.ok && !res.redirected && isPage(e.data.path)) {
      const html = await res.clone().text();
      await (await caches.open(PAGES)).put(e.data.path, res);
      const inside = [...html.matchAll(/\/_next\/static\/[^"'\\ )]+/g)].map((m) => new URL(m[0], self.location.origin).href);
      e.data.parts.push(...inside);
    }
    const cache = await caches.open(APP);
    for (const url of new Set(e.data.parts)) {
      if (!isApp(new URL(url)) || (await cache.match(url))) continue;
      const file = await fetch(url).catch(() => null);
      if (file?.ok) await cache.put(url, file).catch(() => {});
    }
    // Files from old versions of the app go first.
    const keys = (await cache.keys()).filter((k) => /\/_next\/static\//.test(k.url));
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_APP)).map((k) => cache.delete(k)));
  })());
});

// A reminder was pressed: bring the app forward.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    return open ? open.focus() : self.clients.openWindow("/planner");
  })());
});
