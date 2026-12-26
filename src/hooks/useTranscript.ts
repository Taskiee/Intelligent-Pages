"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { canStudy, type Line, type Transcript } from "@/lib/lesson";
import { useStudyReady, useStudyState } from "@/lib/study/store";

/** A video's transcript. Written when asked for, piece by piece, then kept. */
export function useTranscript(id: string, title: string, length: number) {
  const key = `transcript:${id || "none"}`;
  const [transcript, setTranscript] = useStudyState<Transcript | null>("global", key, null);
  const ready = useStudyReady("global", key);
  const [state, setState] = useState<{ id: string; busy: boolean; error: string | null }>({ id, busy: false, error: null });
  const mine = state.id === id ? state : { busy: false, error: null };
  // Stops after the piece in hand when the reader leaves the video.
  const now = useRef(id);
  now.current = id;
  useEffect(() => () => void (now.current = ""), []);

  const write = useCallback(async () => {
    if (!length) return;
    let have = transcript ?? { title, lines: [] as Line[], upTo: 0 };
    setState({ id, busy: true, error: null });
    try {
      while (have.upTo < Math.floor(length) - 1 && now.current === id) {
        const res = await fetch("/api/videos/transcript", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, title, from: have.upTo, length: Math.round(length) }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "The transcript couldn't be made. Try again.");
        have = { ...have, lines: [...have.lines, ...(data.lines as Line[])], upTo: data.upTo };
        setTranscript(have);
      }
      if (now.current === id) setState({ id, busy: false, error: null });
    } catch (e) {
      if (now.current === id) setState({ id, busy: false, error: e instanceof TypeError ? "The transcript couldn't be made. Check your connection." : (e as Error).message });
    }
  }, [id, title, length, transcript, setTranscript]);
  return { transcript, ready, able: canStudy(length), busy: mine.busy, error: mine.error, write, whole: !!transcript && transcript.upTo >= Math.floor(length) - 1 };
}
