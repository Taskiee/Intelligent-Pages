"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pause, Play, Trash2 } from "lucide-react";
import { useNow, useTasks } from "@/hooks/useStudyClock";
import { LIMITS, checkNewTask, checkStartTask, dayKey, newCountdown, pauseCountdown, resetCountdown, secondsLeft, startCountdown, type StudyTask } from "@/lib/study/rules";
import { cn, formatMMSS } from "@/lib/utils";

export function useTaskBoard() {
  const [all, setTasks] = useTasks();
  const [error, setError] = useState<string | null>(null);
  const now = useNow(all.some((t) => t.endsAt));
  const today = dayKey();
  // Unfinished work carries over; finished tasks from earlier days don't.
  const tasks = all.filter((t) => t.day === today || !t.done);
  const patch = (id: string, fn: (t: StudyTask) => StudyTask) => setTasks((prev) => prev.map((t) => (t.id === id ? fn(t) : t)));
  return {
    tasks, now, error, setError,
    today: all.filter((t) => t.day === today).length,
    running: all.filter((t) => t.endsAt).length,
    add(title: string, minutes: number) {
      const problem = title.trim() ? checkNewTask(all, minutes, today) : "Give the task a name.";
      setError(problem);
      if (problem) return false;
      setTasks((prev) => [...prev.filter((t) => t.day === today || !t.done), { id: crypto.randomUUID(), title: title.trim(), day: today, ...newCountdown(minutes) }]);
      return true;
    },
    toggleTimer(t: StudyTask) {
      if (t.endsAt) return patch(t.id, (x) => pauseCountdown(x, Date.now()));
      const problem = checkStartTask(all);
      setError(problem);
      if (!problem) patch(t.id, (x) => startCountdown(x, Date.now()));
    },
    toggleDone: (t: StudyTask) => patch(t.id, (x) => (x.done ? resetCountdown(x) : { ...pauseCountdown(x, Date.now()), done: true })),
    move(id: string, by: number) {
      const i = tasks.findIndex((t) => t.id === id);
      const other = tasks[i + by];
      if (other) setTasks((prev) => prev.map((t) => (t.id === id ? other : t.id === other.id ? tasks[i] : t)));
    },
    remove: (id: string) => setTasks((prev) => prev.filter((t) => t.id !== id)),
  };
}
export type TaskBoard = ReturnType<typeof useTaskBoard>;

export function TaskForm({ board, onAdded }: { board: TaskBoard; onAdded?: () => void }) {
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("15");
  return (
    <form onSubmit={(e) => (e.preventDefault(), board.add(title, Number(minutes)) && (setTitle(""), onAdded?.()))} className="flex flex-wrap items-end gap-2">
      <label className="min-w-40 flex-1 text-sm text-muted">Task<input value={title} maxLength={120} placeholder="Read chapter 4" onChange={(e) => (setTitle(e.target.value), board.setError(null))} className="field mt-1 w-full" /></label>
      <label className="w-20 text-sm text-muted">Minutes<input inputMode="numeric" value={minutes} onChange={(e) => (setMinutes(e.target.value), board.setError(null))} className="field mt-1 w-full" /></label>
      <button className="btn btn-primary">Add task</button>
    </form>
  );
}

export function TaskStatus({ board }: { board: TaskBoard }) {
  return <p role={board.error ? "alert" : undefined} className={cn("text-sm", board.error ? "text-danger" : "text-muted")}>{board.error ?? `${board.today} of ${LIMITS.tasksPerDay} tasks today, ${board.running} of ${LIMITS.runningTasks} running.`}</p>;
}

export function TaskList({ board, wide }: { board: TaskBoard; wide?: boolean }) {
  const { tasks, now } = board;
  return (
    <ul className="divide-y divide-line">
      {tasks.map((t, i) => {
        const left = secondsLeft(t, now);
        const begun = !t.done && (t.endsAt || left < t.duration);
        return (
          <li key={t.id} className={wide ? "py-4" : "py-2.5"}>
            <div className="flex items-center gap-2.5">
              <button aria-label={t.done ? `Mark ${t.title} as not done` : `Mark ${t.title} as done`} aria-pressed={t.done} onClick={() => board.toggleDone(t)} className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md border", t.done ? "finished border-good bg-good text-canvas" : "border-muted hover:border-ink")}>{t.done && <Check size={15} strokeWidth={3} />}</button>
              <div className="min-w-0 flex-1 pl-1">
                <p className={cn("break-words font-medium leading-snug", t.done && "text-muted line-through")}>{t.title}</p>
                <p className="mt-0.5 text-sm text-muted">{t.done ? "Done" : `${t.duration / 60} min`}</p>
              </div>
              {t.endsAt && wide && <span className="hidden rounded-md bg-run/20 px-2 py-0.5 text-sm font-medium text-run sm:block">Running</span>}
              {begun && <span className="text-[15px] tabular-nums" aria-label="Time left">{formatMMSS(left)}</span>}
              {!t.done && <button className="btn btn-icon" aria-label={t.endsAt ? `Pause ${t.title}` : `Start ${t.title}`} onClick={() => board.toggleTimer(t)}>{t.endsAt ? <Pause size={17} /> : <Play size={17} />}</button>}
              <div className="flex flex-col">
                <button className="rounded text-muted hover:text-ink disabled:opacity-30" aria-label={`Move ${t.title} up`} disabled={i === 0} onClick={() => board.move(t.id, -1)}><ArrowUp size={16} /></button>
                <button className="rounded text-muted hover:text-ink disabled:opacity-30" aria-label={`Move ${t.title} down`} disabled={i === tasks.length - 1} onClick={() => board.move(t.id, 1)}><ArrowDown size={16} /></button>
              </div>
              <button className="btn btn-quiet h-9 min-h-9 w-8 px-0 text-muted" aria-label={`Delete ${t.title}`} onClick={() => board.remove(t.id)}><Trash2 size={16} /></button>
            </div>
            {begun ? <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-raised"><div className="h-full bg-run transition-[width] duration-300" style={{ width: `${(1 - left / t.duration) * 100}%` }} /></div> : null}
          </li>
        );
      })}
    </ul>
  );
}

export default function TasksPanel() {
  const board = useTaskBoard();
  return <div className="p-4"><TaskForm board={board} /><div className="mt-2"><TaskStatus board={board} /></div><div className="mt-3"><TaskList board={board} /></div></div>;
}
