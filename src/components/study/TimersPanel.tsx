"use client";

import { useState } from "react";
import { Check, Pause, Pencil, Play, RotateCcw, Trash2 } from "lucide-react";
import { useNow, useTimers } from "@/hooks/useStudyClock";
import { LIMITS, checkNewTimer, newCountdown, pauseCountdown, resetCountdown, secondsLeft, startCountdown, type StudyTimer } from "@/lib/study/rules";
import { cn, formatMMSS } from "@/lib/utils";

const R = 30;
const LENGTH = 2 * Math.PI * R;

export default function TimersPanel() {
  const [timers, setTimers] = useTimers();
  const [minutes, setMinutes] = useState("25");
  const [error, setError] = useState<string | null>(null);
  const now = useNow(timers.some((t) => t.endsAt));
  const patch = (id: string, fn: (t: StudyTimer) => StudyTimer) => setTimers((prev) => prev.map((t) => (t.id === id ? fn(t) : t)));

  function add(e: React.FormEvent) {
    e.preventDefault();
    const problem = checkNewTimer(timers, Number(minutes));
    setError(problem);
    if (!problem) setTimers([...timers, { id: crypto.randomUUID(), ...newCountdown(Number(minutes)) }]);
  }

  return (
    <div className="p-4">
      <form onSubmit={add} className="flex items-end gap-2">
        <label className="flex-1 text-sm text-muted">New timer, in minutes
          <input inputMode="numeric" value={minutes} onChange={(e) => (setMinutes(e.target.value), setError(null))} className="field mt-1 w-full" />
        </label>
        <button className="btn btn-primary">Add timer</button>
      </form>
      <p role={error ? "alert" : undefined} className={cn("mt-2 text-sm", error ? "text-danger" : "text-muted")}>{error ?? `Up to ${LIMITS.timers} timers, each a different length.`}</p>
      <ul className="mt-4 divide-y divide-line">
        {timers.map((t) => <TimerRow key={t.id} t={t} now={now} timers={timers} patch={patch} onDelete={() => setTimers((prev) => prev.filter((x) => x.id !== t.id))} />)}
      </ul>
    </div>
  );
}

function TimerRow({ t, now, timers, patch, onDelete }: { t: StudyTimer; now: number; timers: StudyTimer[]; patch: (id: string, fn: (t: StudyTimer) => StudyTimer) => void; onDelete: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const left = secondsLeft(t, Math.max(now, 0));
  const mins = t.duration / 60;
  function save(e: React.FormEvent) {
    e.preventDefault();
    const problem = checkNewTimer(timers, Number(draft), t.id);
    setError(problem);
    if (problem) return;
    patch(t.id, (x) => ({ ...x, ...newCountdown(Number(draft)) }));
    setDraft(null);
  }
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <div className={cn("relative h-[76px] w-[76px] shrink-0", t.done && "finished")}>
          <svg viewBox="0 0 76 76" className="-rotate-90" aria-hidden>
            <circle cx="38" cy="38" r={R} fill="none" strokeWidth="6" className="stroke-raised" />
            <circle cx="38" cy="38" r={R} fill="none" strokeWidth="6" strokeLinecap="round" strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (t.done ? 0 : 1 - left / t.duration)} className={cn("transition-[stroke-dashoffset] duration-300", t.done ? "stroke-good" : "stroke-accent")} />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[15px] font-semibold tabular-nums">{t.done ? <Check className="text-good" aria-label="Finished" /> : formatMMSS(left)}</span>
        </div>
        <div className="min-w-0 flex-1">
          {draft === null ? (
            <button className="inline-flex items-center gap-1.5 font-medium hover:underline" onClick={() => setDraft(String(mins))} title="Change length">{mins} {mins === 1 ? "minute" : "minutes"}<Pencil size={13} className="text-muted" /></button>
          ) : (
            <form onSubmit={save} className="flex gap-1.5">
              <input autoFocus inputMode="numeric" aria-label="Minutes" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (setDraft(null), setError(null))} className="field w-16" />
              <button className="btn">Save</button>
            </form>
          )}
          <p className={cn("text-sm", t.done ? "font-medium text-good" : "text-muted")}>{t.done ? "Finished" : t.endsAt ? "Running" : left < t.duration ? "Paused" : "Ready"}</p>
        </div>
        <div className="flex">
          <button className="btn btn-quiet btn-icon" aria-label={t.endsAt ? "Pause timer" : "Start timer"} onClick={() => patch(t.id, (x) => (x.endsAt ? pauseCountdown(x, Date.now()) : startCountdown(x, Date.now())))}>{t.endsAt ? <Pause size={18} /> : <Play size={18} />}</button>
          <button className="btn btn-quiet btn-icon" aria-label="Reset timer" onClick={() => patch(t.id, resetCountdown)}><RotateCcw size={17} /></button>
          <button className="btn btn-quiet btn-icon" aria-label="Delete timer" onClick={onDelete}><Trash2 size={17} /></button>
        </div>
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-danger">{error}</p>}
    </li>
  );
}
