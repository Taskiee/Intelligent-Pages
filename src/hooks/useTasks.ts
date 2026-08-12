"use client";

import { useCallback, useEffect, useState } from "react";

export type Task = {
  id: string;
  title: string;
  minutes: number;
  completed: boolean;
  order: number;
};

// Local-first per the spec's phase-one scope — no cloud sync for tasks yet.
export function useTasks(storageKey: string) {
  const [tasks, setTasks] = useState<Task[]>([]);

  useEffect(() => {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      try {
        setTasks(JSON.parse(raw));
      } catch {
        /* ignore corrupt storage */
      }
    }
  }, [storageKey]);

  const persist = useCallback(
    (next: Task[]) => {
      setTasks(next);
      localStorage.setItem(storageKey, JSON.stringify(next));
    },
    [storageKey]
  );

  const addTask = useCallback(
    (title: string, minutes: number) => {
      const next: Task = {
        id: crypto.randomUUID(),
        title,
        minutes,
        completed: false,
        order: tasks.length,
      };
      persist([...tasks, next]);
    },
    [tasks, persist]
  );

  const deleteTask = useCallback(
    (id: string) => {
      persist(
        tasks
          .filter((t) => t.id !== id)
          .map((t, i) => ({ ...t, order: i }))
      );
    },
    [tasks, persist]
  );

  const toggleComplete = useCallback(
    (id: string) => {
      persist(tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));
    },
    [tasks, persist]
  );

  const reorder = useCallback(
    (fromId: string, toId: string) => {
      const sorted = [...tasks].sort((a, b) => a.order - b.order);
      const fromIndex = sorted.findIndex((t) => t.id === fromId);
      const toIndex = sorted.findIndex((t) => t.id === toId);
      if (fromIndex === -1 || toIndex === -1) return;
      const [moved] = sorted.splice(fromIndex, 1);
      sorted.splice(toIndex, 0, moved);
      persist(sorted.map((t, i) => ({ ...t, order: i })));
    },
    [tasks, persist]
  );

  const ordered = [...tasks].sort((a, b) => a.order - b.order);

  return { tasks: ordered, addTask, deleteTask, toggleComplete, reorder };
}
