"use client";

import { useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";
import type { Play } from "@/hooks/useQuiz";
import { clock } from "@/lib/quiz/setup";
import { cn } from "@/lib/utils";

export type Clock = { left: number; used: () => number } | null;

/** Counts down a timed quiz, and hands it in when time runs out. */
export function useQuizClock(play: Play | null): Clock {
  const timer = play && !play.quiz.submitted ? play.quiz.timer : undefined;
  const latest = useRef(play);
  useEffect(() => void (latest.current = play));
  const now = useRef(() => timer?.used ?? 0);
  const [used, setUsed] = useState(timer?.used ?? 0);
  const [run, limit] = [timer?.run, timer?.limit ?? 0];
  useEffect(() => {
    if (run === undefined) return;
    // Counted from the clock on the wall, so a sleeping tab can't gain time.
    const base = latest.current?.quiz.timer?.used ?? 0;
    const at = Date.now();
    let saved = base;
    now.current = () => Math.min(limit, base + (Date.now() - at) / 1000);
    const keep = () => { saved = now.current(); latest.current?.tick(saved); };
    const tick = () => {
      const u = now.current();
      setUsed(u);
      if (u >= limit) {
        clearInterval(id);
        latest.current?.timeUp();
      } else if (u - saved >= 10) keep();
    };
    const id = setInterval(tick, 500);
    tick();
    const hidden = () => document.visibilityState === "hidden" && keep();
    document.addEventListener("visibilitychange", hidden);
    return () => (clearInterval(id), document.removeEventListener("visibilitychange", hidden));
  }, [run, limit]);
  return timer ? { left: timer.limit - used, used: () => now.current() } : null;
}

export default function QuizClock({ clock: c, limit }: { clock: Clock; limit?: number }) {
  if (!c || !limit) return null;
  const low = c.left <= Math.min(60, limit * 0.2);
  return (
    <span role="timer" aria-label={`${clock(c.left)} left`} className={cn("inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-[15px] font-semibold tabular-nums", low ? "border-danger bg-danger/10 text-danger" : "border-line text-ink")}>
      <Timer size={16} />{clock(c.left)}
      <span className="sr-only" role="status">{low ? "Less than a minute left" : ""}</span>
    </span>
  );
}
