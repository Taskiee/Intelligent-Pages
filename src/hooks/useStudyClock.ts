"use client";

import { useEffect, useRef, useState } from "react";
import { settle, type StudyTask, type StudyTimer } from "@/lib/study/rules";
import { useStudyState } from "@/lib/study/store";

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

/** Finishes timers and tasks on time, even while their panel is closed. */
export function useStudyClock(notify: (text: string) => void) {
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
      latest.current.tasks.filter((t) => t.endsAt && t.endsAt <= now).forEach((t) => notify(`Time's up for “${t.title}”. Marked as done.`));
      setTimers((prev) => settle(prev, now));
      setTasks((prev) => settle(prev, now));
    };
    check();
    const id = setInterval(check, 250);
    return () => clearInterval(id);
  }, [running, setTimers, setTasks, notify]);
}
