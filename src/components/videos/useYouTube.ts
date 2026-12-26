"use client";

import { useEffect, useRef, useState } from "react";
import type { StudyVideo } from "@/lib/videos";

type YTPlayer = {
  destroy(): void;
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  getPlaylist(): string[] | null;
  getPlaylistIndex(): number;
  playVideoAt(index: number): void;
  getVideoData?(): { video_id?: string; title?: string };
  getPlayerState?(): number;
};
type YTApi = { Player: new (el: HTMLElement, options: Record<string, unknown>) => YTPlayer };
declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YTApi> | null = null;
/** YouTube's own player code, fetched the first time a video is opened. */
function loadApi(): Promise<YTApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise<YTApi>((done, failed) => {
    const script = document.createElement("script");
    const stop = () => {
      loading = null;
      script.remove();
      failed(new Error("blocked"));
    };
    const timer = setTimeout(stop, 15_000);
    window.onYouTubeIframeAPIReady = () => (clearTimeout(timer), done(window.YT!));
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => (clearTimeout(timer), stop());
    document.head.append(script);
  });
  return loading;
}

const PROBLEMS: Record<number, string> = {
  2: "YouTube didn't recognise this link. Remove it and add it again.",
  5: "This browser couldn't play the video.",
  100: "This video was removed or made private.",
  101: "Its owner only lets it play on YouTube.",
  150: "Its owner only lets it play on YouTube.",
  153: "YouTube couldn't tell which site is asking. A privacy extension may be blocking it.",
};
export type Spot = { t: number; length: number; index: number; count: number; playing: string; title: string };

/** Set just before moving to the next lesson, so it starts by itself. */
export const upNext = { play: false, inARow: 0, wide: false };

/** Plays one saved video or playlist in YouTube's official player and reports where it is. */
export function useYouTube(video: StudyVideo, onSpot: (spot: Spot, ended: boolean) => void, onTick: (from: number, to: number, wall: number, spot: Spot) => void) {
  const holder = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const report = useRef(onSpot);
  report.current = onSpot;
  const tick = useRef(onTick);
  tick.current = onTick;
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [spot, setSpot] = useState<Spot>({ t: video.at ?? 0, length: video.length ?? 0, index: video.index ?? 0, count: 0, playing: video.kind === "video" ? video.id : "", title: video.title });
  const [attempt, setAttempt] = useState(0);
  const from = useRef(video);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    let playing = false;
    let sent = 0;
    let before = { t: 0, at: 0, id: "" };
    const auto = upNext.play;
    upNext.play = false;
    if (!auto) upNext.inARow = 0;
    const saved = from.current;
    // YouTube swaps this element for its frame, so React must not own it.
    const spotEl = document.createElement("div");
    holder.current!.replaceChildren(spotEl);
    setProblem(null);
    setReady(false);
    const read = (): Spot | null => {
      const p = player.current;
      if (!p?.getCurrentTime) return null;
      return { t: p.getCurrentTime() || 0, length: p.getDuration() || 0, index: Math.max(0, p.getPlaylistIndex?.() ?? 0), count: p.getPlaylist?.()?.length ?? 0, playing: p.getVideoData?.().video_id ?? (saved.kind === "video" ? saved.id : ""), title: p.getVideoData?.().title || saved.title };
    };
    const tell = (ended = false) => {
      const now = read();
      if (!now || (!now.length && !ended)) return;
      sent = Date.now();
      report.current(now, ended);
    };
    const count = () => {
      const now = read();
      if (now && before.at && before.id === now.playing) tick.current(before.t, now.t, (Date.now() - before.at) / 1000, now);
      if (now) before = { t: now.t, at: Date.now(), id: now.playing };
      return now;
    };
    loadApi().then((YT) => {
      if (!live) return;
      // Near the end, start over instead of showing the last seconds.
      const start = saved.at && !(saved.length && saved.at > saved.length - 8) ? Math.floor(saved.at) : 0;
      player.current = new YT.Player(spotEl, {
        width: "100%", height: "100%",
        host: "https://www.youtube-nocookie.com",
        ...(saved.kind === "video" ? { videoId: saved.id } : {}),
        playerVars: { rel: 0, playsinline: 1, start, ...(auto ? { autoplay: 1 } : {}), origin: window.location.origin, ...(saved.kind === "playlist" ? { listType: "playlist", list: saved.id, index: saved.index ?? 0 } : {}) },
        events: {
          onReady: () => live && setReady(true),
          onError: (e: { data: number }) => live && setProblem(PROBLEMS[e.data] ?? "YouTube couldn't play this."),
          onStateChange: (e: { data: number }) => {
            if (!live) return;
            // The seconds up to a pause or the end count too.
            if (playing) count();
            playing = e.data === 1;
            const now = read();
            if (playing && now) before = { t: now.t, at: Date.now(), id: now.playing };
            if (now) setSpot(now);
            if (e.data === 1) setProblem(null);
            if (e.data === 2) tell();
            // A playlist is done when its last video is.
            if (e.data === 0) tell(!now?.count || now.index >= now.count - 1);
          },
        },
      });
      timer = setInterval(() => {
        if (!playing) return;
        const now = count();
        if (now) setSpot(now);
        if (Date.now() - sent > 10_000) tell();
      }, 1000);
    }, () => live && setProblem("YouTube's player couldn't load. Check your connection, or whether an ad blocker is stopping it."));
    return () => {
      if (playing) {
        count();
        tell();
      }
      live = false;
      clearInterval(timer);
      try {
        player.current?.destroy();
      } catch {
        // It never finished loading.
      }
      player.current = null;
    };
  }, [attempt]);

  return {
    holder, ready, problem, spot,
    retry: () => setAttempt((n) => n + 1),
    /** The exact second, for a note. */
    now: () => player.current?.getCurrentTime?.() ?? spot.t,
    pause: () => player.current?.pauseVideo?.(),
    seek(t: number, index?: number) {
      const p = player.current;
      if (!p?.seekTo) return;
      if (index !== undefined && p.getPlaylist?.() && index !== p.getPlaylistIndex()) {
        p.playVideoAt(index);
        // The next video has to begin before it can be moved.
        setTimeout(() => player.current?.seekTo(t, true), 1200);
      } else p.seekTo(t, true);
      p.playVideo();
    },
    go: (index: number) => player.current?.playVideoAt?.(index),
  };
}
