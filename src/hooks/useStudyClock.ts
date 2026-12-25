"use client";

import { useEffect, useRef, useState } from "react";
import { settle, type StudyTask, type StudyTimer } from "@/lib/study/rules";
import { planNotices, type Notice } from "@/lib/study/notices";
import { useStudyReady, useStudyState } from "@/lib/study/store";

const NO_TIMERS: StudyTimer[] = [];
const NO_TASKS: StudyTask[] = [];
export const useTimers = () => useStudyState<StudyTimer[]>("global", "timers", NO_TIMERS);
export const useTasks = () => useStudyState<StudyTask[]>("global", "tasks", NO_TASKS);

/** Re-renders four times a second while something is counting down. */
export function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** Finishes timers and tasks on time and gives reminders, whichever screen is open. */
export function useStudyClock(notify: (text: string, taskId?: string) => void, post: (notices: Notice[]) => void, onTaskDone: (id: string) => void) {
  const [timers, setTimers] = useTimers();
  const [tasks, setTasks] = useTasks();
  const latest = useRef({ timers, tasks });
  latest.current = { timers, tasks };
  const running = timers.some((t) => t.endsAt) || tasks.some((t) => t.endsAt);
  useEffect(() => {
    if (!running) return;
    const check = () => {
      const now = Date.now();
      latest.current.timers.filter((t) => t.endsAt && t.endsAt <= now).forEach((t) => notify(`Your ${t.duration / 60}-minute timer has finished.`));
      latest.current.tasks.filter((t) => t.endsAt && t.endsAt <= now).forEach((t) => {
        notify(`Time's up for “${t.title}”. Marked as done.`, t.id);
        onTaskDone(t.id);
      });
      setTimers((prev) => settle(prev, now));
      setTasks((prev) => settle(prev, now));
    };
    check();
    const id = setInterval(check, 250);
    return () => clearInterval(id);
  }, [running, setTimers, setTasks, notify, onTaskDone]);

  // Waits for the account's copy, which knows about reminders given on another device.
  const tasksReady = useStudyReady("global", "tasks");
  const noticesReady = useStudyReady("global", "notices");
  const ready = tasksReady && noticesReady;
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      const { notices, told } = planNotices(latest.current.tasks, Date.now());
      if (!notices.length) return;
      post(notices);
      setTasks((prev) => prev.map((t) => (told.has(t.id) ? { ...t, reminded: told.get(t.id) } : t)));
    };
    check();
    const id = setInterval(check, 5000);
    document.addEventListener("visibilitychange", check);
    return () => (clearInterval(id), document.removeEventListener("visibilitychange", check));
  }, [ready, post, setTasks]);
}
