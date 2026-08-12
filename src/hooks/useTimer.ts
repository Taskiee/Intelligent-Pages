"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type TimerState = {
  durationSeconds: number;
  targetTimestamp: number | null; // Date.now() + remaining, while running
  remainingWhenPaused: number | null; // seconds left, while paused
};

/**
 * Timestamp-based so a page refresh mid-countdown resumes accurately
 * instead of freezing: we persist the target end time, not a ticking
 * counter, and recompute remaining time from Date.now() on load.
 */
export function useTimer(storageKey: string) {
  const [state, setState] = useState<TimerState>({
    durationSeconds: 25 * 60,
    targetTimestamp: null,
    remainingWhenPaused: null,
  });
  const [remaining, setRemaining] = useState(state.durationSeconds);
  const [isRunning, setIsRunning] = useState(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    try {
      const saved: TimerState = JSON.parse(raw);
      setState(saved);
      if (saved.targetTimestamp) {
        const left = Math.max(0, Math.round((saved.targetTimestamp - Date.now()) / 1000));
        setRemaining(left);
        setIsRunning(left > 0);
      } else {
        setRemaining(saved.remainingWhenPaused ?? saved.durationSeconds);
      }
    } catch {
      /* ignore corrupt storage */
    }
  }, [storageKey]);

  const persist = useCallback(
    (next: TimerState) => {
      setState(next);
      localStorage.setItem(storageKey, JSON.stringify(next));
    },
    [storageKey]
  );

  useEffect(() => {
    if (!isRunning) return;

    const tick = () => {
      if (!state.targetTimestamp) return;
      const left = Math.max(0, Math.round((state.targetTimestamp - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) {
        setIsRunning(false);
        persist({ ...state, targetTimestamp: null, remainingWhenPaused: 0 });
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isRunning, state, persist]);

  const setDuration = useCallback(
    (seconds: number) => {
      persist({ durationSeconds: seconds, targetTimestamp: null, remainingWhenPaused: null });
      setRemaining(seconds);
      setIsRunning(false);
    },
    [persist]
  );

  const start = useCallback(() => {
    const base = state.remainingWhenPaused ?? remaining;
    const target = Date.now() + base * 1000;
    persist({ ...state, targetTimestamp: target, remainingWhenPaused: null });
    setIsRunning(true);
  }, [state, remaining, persist]);

  const pause = useCallback(() => {
    const left = state.targetTimestamp
      ? Math.max(0, Math.round((state.targetTimestamp - Date.now()) / 1000))
      : remaining;
    persist({ ...state, targetTimestamp: null, remainingWhenPaused: left });
    setRemaining(left);
    setIsRunning(false);
  }, [state, remaining, persist]);

  const reset = useCallback(() => {
    persist({ ...state, targetTimestamp: null, remainingWhenPaused: null });
    setRemaining(state.durationSeconds);
    setIsRunning(false);
  }, [state, persist]);

  const progress = state.durationSeconds > 0 ? 1 - remaining / state.durationSeconds : 0;

  return { remaining, durationSeconds: state.durationSeconds, isRunning, progress, setDuration, start, pause, reset };
}
