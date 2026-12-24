"use client";

/** Finished narration kept on this device, so hearing a passage again is instant. */
const NAME = "vbr-narration-v1";
/** About 50 minutes of audio, or 150 MB. The oldest goes first. */
const MAX_CLIPS = 600;
let writes = 0;

async function urlFor(voice: string, text: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return `/narration/${voice}/${Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export async function readClip(voice: string, text: string): Promise<{ blob: Blob; seconds: number } | null> {
  try {
    const hit = await (await caches.open(NAME)).match(await urlFor(voice, text));
    const seconds = Number(hit?.headers.get("x-seconds"));
    return hit && seconds > 0 ? { blob: await hit.blob(), seconds } : null;
  } catch {
    return null; // private browsing, or storage turned off
  }
}

export async function writeClip(voice: string, text: string, blob: Blob, seconds: number) {
  try {
    const cache = await caches.open(NAME);
    await cache.put(await urlFor(voice, text), new Response(blob, { headers: { "content-type": "audio/wav", "x-seconds": String(seconds) } }));
    if (++writes % 25) return;
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_CLIPS)).map((k) => cache.delete(k)));
  } catch {
    // Out of space. Narration carries on without the saved copy.
  }
}

export async function clipCount(): Promise<number> {
  try {
    return (await (await caches.open(NAME)).keys()).length;
  } catch {
    return 0;
  }
}
export async function clearClips() {
  try {
    await caches.delete(NAME);
  } catch {
    // Nothing was stored.
  }
}
