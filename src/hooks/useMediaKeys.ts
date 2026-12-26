"use client";

import { NAME } from "@/lib/brand";
import { useEffect, useRef } from "react";

type Controls = { play: () => void; pause: () => void; skip: (seconds: number) => void; previous: () => void; next: () => void };
const ACTIONS = ["play", "pause", "seekbackward", "seekforward", "previoustrack", "nexttrack"] as const;

/** Lock screen, headphone and keyboard media controls, and what they show. */
export function useMediaKeys(on: boolean, playing: boolean, title: string, detail: string, cover: string | null, controls: Controls) {
  const latest = useRef(controls);
  latest.current = controls;
  useEffect(() => {
    const media = navigator.mediaSession;
    if (!media || !on) return;
    const run: Record<(typeof ACTIONS)[number], () => void> = {
      play: () => latest.current.play(), pause: () => latest.current.pause(),
      seekbackward: () => latest.current.skip(-10), seekforward: () => latest.current.skip(10),
      previoustrack: () => latest.current.previous(), nexttrack: () => latest.current.next(),
    };
    const set = (a: (typeof ACTIONS)[number], f: (() => void) | null) => {
      try {
        media.setActionHandler(a, f);
      } catch {
        // This browser doesn't offer that button.
      }
    };
    ACTIONS.forEach((a) => set(a, run[a]));
    return () => {
      ACTIONS.forEach((a) => set(a, null));
      media.metadata = null;
      media.playbackState = "none";
    };
  }, [on]);
  useEffect(() => {
    if (!navigator.mediaSession || !on) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: detail, album: NAME, artwork: [{ src: cover ?? "/icon-owl-full-512.png", ...(cover ? {} : { sizes: "512x512", type: "image/png" }) }] });
  }, [on, title, detail, cover]);
  useEffect(() => {
    if (navigator.mediaSession && on) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [on, playing]);
}
