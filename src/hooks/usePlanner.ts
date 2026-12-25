"use client";

import { useEffect, useState } from "react";
import { useNow, useTasks } from "@/hooks/useStudyClock";
import { useRewards } from "@/hooks/useRewards";
import { overdue, prune, repeatDays, type Repeat } from "@/lib/study/plan";
import { checkMinutes, checkNewTask, checkStartTask, dayKey, newCountdown, pauseCountdown, resetCountdown, startCountdown, type StudyTask } from "@/lib/study/rules";

export type PlanDraft = { title: string; day: string; start?: string; minutes: number; remind?: number; bookId?: string; repeat?: Repeat; weeks?: number };

/** Today's date, kept right when the page stays open past midnight. */
export function useToday() {
  const [today, setToday] = useState(() => dayKey());
  useEffect(() => {
    const check = () => setToday(dayKey());
    const id = setInterval(check, 20_000);
    document.addEventListener("visibilitychange", check);
    return () => (clearInterval(id), document.removeEventListener("visibilitychange", check));
  }, []);
  return today;
}

/** Changes to one item, shared by the planner and the bell so both always agree. */
export function useTaskActions() {
  const [, setTasks] = useTasks();
  const { award } = useRewards();
  const patch = (id: string, fn: (t: StudyTask) => StudyTask) => setTasks((prev) => (prev.some((t) => t.id === id) ? prev.map((t) => (t.id === id ? fn(t) : t)) : prev));
  return {
    patch,
    finish: (id: string) => {
      patch(id, (t) => ({ ...pauseCountdown(t, Date.now()), done: true, cancelled: undefined }));
      award("task", `task:${id}`);
    },
    cancel: (id: string) => patch(id, (t) => ({ ...pauseCountdown(t, Date.now()), done: false, cancelled: true })),
    /** Back to not done, whether it was finished or cancelled. */
    reopen: (id: string) => patch(id, (t) => ({ ...(t.done ? resetCountdown(t) : t), cancelled: undefined })),
    moveTo: (id: string, day: string) => patch(id, (t) => ({ ...t, day, cancelled: undefined, reminded: undefined })),
  };
}

export function usePlanner() {
  const [all, setTasks] = useTasks();
  const [error, setError] = useState<string | null>(null);
  const now = useNow(all.some((t) => t.endsAt));
  const today = useToday();
  const { patch, ...actions } = useTaskActions();
  // Today's list: what's planned for today, and unfinished work from before.
  const tasks = all.filter((t) => !t.cancelled && (t.day === today || (t.day < today && !t.done)));
  return {
    all, tasks, late: overdue(all, today), now, today, error, setError, ...actions,
    planned: all.filter((t) => t.day === today && !t.cancelled).length,
    running: all.filter((t) => t.endsAt).length,
    /** Adds an item, with its repeats, or changes the one with this id. Says what's wrong, or null. */
    save(draft: PlanDraft, id?: string): string | null {
      const title = draft.title.trim();
      const old = all.find((t) => t.id === id);
      const problem = !title ? "Give it a name." : !/^\d{4}-\d{2}-\d{2}$/.test(draft.day) ? "Choose a date."
        : old && old.day === draft.day ? checkMinutes(draft.minutes) : checkNewTask(all, draft.minutes, draft.day);
      setError(problem);
      if (problem) return problem;
      const details = { title, start: draft.start || undefined, remind: draft.start ? draft.remind : undefined, bookId: draft.bookId || undefined };
      if (old) {
        patch(old.id, (t) => ({ ...t, ...(t.duration === draft.minutes * 60 ? {} : newCountdown(draft.minutes)), ...details, day: draft.day }));
        return null;
      }
      const days = repeatDays(draft.day, draft.repeat ?? "none", draft.weeks ?? 1).filter((day) => !checkNewTask(all, draft.minutes, day));
      const series = days.length > 1 ? crypto.randomUUID() : undefined;
      setTasks((prev) => [...prune(prev, today), ...days.map((day) => ({ id: crypto.randomUUID(), ...details, day, ...(series ? { series } : {}), ...newCountdown(draft.minutes) }))]);
      return null;
    },
    toggleTimer(t: StudyTask) {
      if (t.endsAt) return patch(t.id, (x) => pauseCountdown(x, Date.now()));
      const problem = checkStartTask(all);
      setError(problem);
      if (!problem) patch(t.id, (x) => startCountdown(x, Date.now()));
    },
    reschedule: (id: string, start: string) => patch(id, (t) => ({ ...t, start })),
    toggleDone: (t: StudyTask) => (t.done ? actions.reopen(t.id) : actions.finish(t.id)),
    swap: (a: string, b: string) => setTasks((prev) => {
      const [x, y] = [prev.find((t) => t.id === a), prev.find((t) => t.id === b)];
      return x && y ? prev.map((t) => (t.id === a ? y : t.id === b ? x : t)) : prev;
    }),
    remove: (t: StudyTask, later = false) => setTasks((prev) => prev.filter((x) => x.id !== t.id && !(later && t.series && x.series === t.series && x.day >= t.day))),
  };
}
export type Planner = ReturnType<typeof usePlanner>;
