"use client";

import { useState } from "react";
import { useTimer } from "@/hooks/useTimer";
import { formatMMSS, parseMMSS } from "@/lib/utils";

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function CountdownTimer({ storageKey }: { storageKey: string }) {
  const { remaining, isRunning, progress, setDuration, start, pause, reset } = useTimer(storageKey);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  function commitDraft() {
    const seconds = parseMMSS(draft);
    if (seconds !== null && seconds > 0) setDuration(seconds);
    setEditing(false);
  }

  return (
    <div className="flex flex-col items-center gap-4 rounded-lg border border-line bg-white p-5 dark:border-neutral-700 dark:bg-neutral-900">
      <div className="relative h-32 w-32">
        <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90">
          <circle cx="60" cy="60" r={RADIUS} fill="none" stroke="currentColor" className="text-line dark:text-neutral-700" strokeWidth="8" />
          <circle
            cx="60"
            cy="60"
            r={RADIUS}
            fill="none"
            stroke="currentColor" className="text-accent dark:text-accent-dark"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
            style={{ transition: "stroke-dashoffset 0.3s linear" }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          {editing ? (
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => e.key === "Enter" && commitDraft()}
              placeholder="MM:SS"
              className="focus-ring w-16 rounded border border-line bg-white text-center font-mono text-sm text-ink dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
            />
          ) : (
            <button
              onClick={() => {
                setDraft(formatMMSS(remaining));
                setEditing(true);
              }}
              className="focus-ring rounded font-mono text-xl text-ink dark:text-neutral-100"
              title="Click to set a duration"
            >
              {formatMMSS(remaining)}
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        {!isRunning ? (
          <button onClick={start} className="focus-ring rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90">
            Start
          </button>
        ) : (
          <button onClick={pause} className="focus-ring rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90">
            Pause
          </button>
        )}
        <button onClick={reset} className="focus-ring rounded-md border border-line px-4 py-1.5 text-sm text-ink/70 hover:bg-paper dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800">
          Reset
        </button>
      </div>
    </div>
  );
}
