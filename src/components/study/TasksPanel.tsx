"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { usePlanner, type Planner } from "@/hooks/usePlanner";
import { dayLabel, timeLabel } from "@/lib/study/plan";
import { LIMITS, secondsLeft, type StudyTask } from "@/lib/study/rules";
import { cn, formatMMSS } from "@/lib/utils";

/** Quick way to add something to one day's list. */
export function TaskForm({ planner, wide }: { planner: Planner; wide?: boolean }) {
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("15");
  const [start, setStart] = useState("");
  const clear = () => planner.setError(null);
  return (
    <form onSubmit={(e) => (e.preventDefault(), !planner.save({ title, day: planner.today, start, minutes: Number(minutes), remind: start ? 10 : undefined }) && (setTitle(""), setStart("")))} className="flex flex-wrap items-end gap-2">
      <label className="min-w-40 flex-1 text-sm text-muted">Task<input value={title} maxLength={120} placeholder="Read chapter 4" onChange={(e) => (setTitle(e.target.value), clear())} className="field mt-1 w-full" /></label>
      {wide && <label className="w-32 text-sm text-muted">Time, if any<input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="field mt-1 w-full" /></label>}
      <label className="w-20 text-sm text-muted">Minutes<input inputMode="numeric" value={minutes} onChange={(e) => (setMinutes(e.target.value), clear())} className="field mt-1 w-full" /></label>
      <button className="btn btn-primary">Add task</button>
    </form>
  );
}

export function TaskStatus({ planner }: { planner: Planner }) {
  return <p role={planner.error ? "alert" : undefined} className={cn("text-sm", planner.error ? "text-danger" : "text-muted")}>{planner.error ?? `${planner.planned} of ${LIMITS.tasksPerDay} tasks today, ${planner.running} of ${LIMITS.runningTasks} running.`}</p>;
}

export function DoneBox({ task: t, planner }: { task: StudyTask; planner: Planner }) {
  return <button aria-label={t.done ? `Mark ${t.title} as not done` : `Mark ${t.title} as done`} aria-pressed={t.done} onClick={() => planner.toggleDone(t)} className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md border", t.done ? "finished border-good bg-good text-canvas" : "border-muted hover:border-ink")}>{t.done && <Check size={15} strokeWidth={3} />}</button>;
}

export function TaskList({ planner, tasks = planner.tasks, wide, onEdit }: { planner: Planner; tasks?: StudyTask[]; wide?: boolean; onEdit?: (t: StudyTask) => void }) {
  const { now, today } = planner;
  return (
    <ul className="divide-y divide-line">
      {tasks.map((t, i) => {
        const left = secondsLeft(t, now);
        const begun = !t.done && (t.endsAt || left < t.duration);
        // Timed items stay in time order, so only the others can be moved.
        const swap = (by: number) => !t.start && tasks[i + by] && !tasks[i + by].start ? tasks[i + by] : undefined;
        return (
          <li key={t.id} className={wide ? "py-4" : "py-2.5"}>
            <div className="flex items-center gap-2.5">
              <DoneBox task={t} planner={planner} />
              <div className="min-w-0 flex-1 pl-1">
                <p className={cn("break-words font-medium leading-snug", t.done && "text-muted line-through")}>{t.title}</p>
                <p className="mt-0.5 text-sm text-muted">{t.day !== today && `${dayLabel(t.day, today)}, `}{t.start && `${timeLabel(t.start)}, `}{t.done ? "done" : `${t.duration / 60} min`}{t.bookId && wide && <Link href={`/book/${t.bookId}?focus=1`} className="link ml-3">Open book</Link>}</p>
              </div>
              {t.endsAt && wide && <span className="hidden rounded-md bg-run/20 px-2 py-0.5 text-sm font-medium text-run sm:block">Running</span>}
              {begun && <span className="text-[15px] tabular-nums" aria-label="Time left">{formatMMSS(left)}</span>}
              {!t.done && <button className="btn btn-icon" aria-label={t.endsAt ? `Pause ${t.title}` : `Start ${t.title}`} onClick={() => planner.toggleTimer(t)}>{t.endsAt ? <Pause size={17} /> : <Play size={17} />}</button>}
              <div className={cn("flex flex-col", t.start && "invisible")}>
                <button className="rounded text-muted hover:text-ink disabled:opacity-30" aria-label={`Move ${t.title} up`} disabled={!swap(-1)} onClick={() => planner.swap(t.id, swap(-1)!.id)}><ArrowUp size={16} /></button>
                <button className="rounded text-muted hover:text-ink disabled:opacity-30" aria-label={`Move ${t.title} down`} disabled={!swap(1)} onClick={() => planner.swap(t.id, swap(1)!.id)}><ArrowDown size={16} /></button>
              </div>
              {onEdit ? <button className="btn btn-quiet h-9 min-h-9 w-8 px-0 text-muted" aria-label={`Edit ${t.title}`} onClick={() => onEdit(t)}><Pencil size={16} /></button>
                : <button className="btn btn-quiet h-9 min-h-9 w-8 px-0 text-muted" aria-label={`Delete ${t.title}`} onClick={() => planner.remove(t)}><Trash2 size={16} /></button>}
            </div>
            {begun ? <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-raised"><div className="h-full bg-run transition-[width] duration-300" style={{ width: `${(1 - left / t.duration) * 100}%` }} /></div> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Today's list beside a book. */
export default function TasksPanel() {
  const planner = usePlanner();
  return <div className="p-4"><TaskForm planner={planner} /><div className="mt-2"><TaskStatus planner={planner} /></div><div className="mt-3"><TaskList planner={planner} /></div></div>;
}
