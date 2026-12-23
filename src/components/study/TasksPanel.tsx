"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pause, Play, Trash2 } from "lucide-react";
import { useNow, useTasks } from "@/hooks/useStudyClock";
import { LIMITS, checkNewTask, checkStartTask, dayKey, newCountdown, pauseCountdown, resetCountdown, secondsLeft, startCountdown, type StudyTask } from "@/lib/study/rules";
import { cn, formatMMSS } from "@/lib/utils";

export default function TasksPanel() {
  const [all, setTasks] = useTasks();
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("15");
  const [error, setError] = useState<string | null>(null);
  const now = useNow(all.some((t) => t.endsAt));
  const today = dayKey();
  // Unfinished work carries over; finished tasks from earlier days don't.
  const tasks = all.filter((t) => t.day === today || !t.done);
  const patch = (id: string, fn: (t: StudyTask) => StudyTask) => setTasks((prev) => prev.map((t) => (t.id === id ? fn(t) : t)));

  function add(e: React.FormEvent) {
    e.preventDefault();
    const problem = title.trim() ? checkNewTask(all, Number(minutes), today) : "Give the task a name.";
    setError(problem);
    if (problem) return;
    setTasks((prev) => [...prev.filter((t) => t.day === today || !t.done), { id: crypto.randomUUID(), title: title.trim(), day: today, ...newCountdown(Number(minutes)) }]);
    setTitle("");
  }
  function toggle(t: StudyTask) {
    if (t.endsAt) return patch(t.id, (x) => pauseCountdown(x, Date.now()));
    const problem = checkStartTask(all);
    setError(problem);
    if (!problem) patch(t.id, (x) => startCountdown(x, Date.now()));
  }
  function move(id: string, by: number) {
    const i = tasks.findIndex((t) => t.id === id);
    const other = tasks[i + by];
    if (!other) return;
    setTasks((prev) => prev.map((t) => (t.id === id ? other : t.id === other.id ? tasks[i] : t)));
  }

  const count = all.filter((t) => t.day === today).length;
  return (
    <div className="p-4">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 text-sm text-muted">Task<input value={title} maxLength={120} placeholder="Read chapter 4" onChange={(e) => (setTitle(e.target.value), setError(null))} className="field mt-1 w-full" /></label>
        <label className="w-20 text-sm text-muted">Minutes<input inputMode="numeric" value={minutes} onChange={(e) => (setMinutes(e.target.value), setError(null))} className="field mt-1 w-full" /></label>
        <button className="btn btn-primary">Add task</button>
      </form>
      <p role={error ? "alert" : undefined} className={cn("mt-2 text-sm", error ? "text-danger" : "text-muted")}>{error ?? `${count} of ${LIMITS.tasksPerDay} tasks today. Two can run at once.`}</p>
      <ul className="mt-3 divide-y divide-line">
        {tasks.map((t, i) => {
          const left = secondsLeft(t, now);
          return (
            <li key={t.id} className="py-2.5">
              <div className="flex items-center gap-2">
                <button aria-label={t.done ? `Mark ${t.title} as not done` : `Mark ${t.title} as done`} aria-pressed={t.done} onClick={() => patch(t.id, (x) => (x.done ? resetCountdown(x) : { ...pauseCountdown(x, Date.now()), done: true }))} className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2", t.done ? "finished border-good bg-good text-panel" : "border-muted")}>{t.done && <Check size={14} strokeWidth={3} />}</button>
                <div className="min-w-0 flex-1">
                  <p className={cn("break-words font-medium leading-snug", t.done && "text-muted line-through")}>{t.title}</p>
                  <p className="text-sm tabular-nums text-muted">{t.done ? "Done" : t.endsAt || left < t.duration ? `${formatMMSS(left)} left of ${t.duration / 60} min` : `${t.duration / 60} min`}</p>
                </div>
                {!t.done && <button className="btn btn-quiet btn-icon" aria-label={t.endsAt ? `Pause ${t.title}` : `Start ${t.title}`} onClick={() => toggle(t)}>{t.endsAt ? <Pause size={18} /> : <Play size={18} />}</button>}
                <div className="flex flex-col">
                  <button className="rounded text-muted hover:text-ink disabled:opacity-30" aria-label={`Move ${t.title} up`} disabled={i === 0} onClick={() => move(t.id, -1)}><ArrowUp size={16} /></button>
                  <button className="rounded text-muted hover:text-ink disabled:opacity-30" aria-label={`Move ${t.title} down`} disabled={i === tasks.length - 1} onClick={() => move(t.id, 1)}><ArrowDown size={16} /></button>
                </div>
                <button className="btn btn-quiet btn-icon" aria-label={`Delete ${t.title}`} onClick={() => setTasks((prev) => prev.filter((x) => x.id !== t.id))}><Trash2 size={17} /></button>
              </div>
              {!t.done && (t.endsAt || left < t.duration) ? <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${(1 - left / t.duration) * 100}%` }} /></div> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
