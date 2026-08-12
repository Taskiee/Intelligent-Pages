"use client";

import { useState } from "react";
import { useTasks } from "@/hooks/useTasks";
import { cn } from "@/lib/utils";

export default function TaskSequencer({ storageKey }: { storageKey: string }) {
  const { tasks, addTask, deleteTask, toggleComplete, reorder } = useTasks(storageKey);
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("15");
  const [dragId, setDragId] = useState<string | null>(null);

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    addTask(title.trim(), Math.max(1, parseInt(minutes, 10) || 15));
    setTitle("");
  }

  return (
    <div className="rounded-lg border border-line bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
      <h3 className="mb-3 font-serif text-base text-ink dark:text-neutral-100">Task sequence</h3>

      <form onSubmit={handleAdd} className="mb-4 flex gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task"
          className="focus-ring flex-1 rounded-md border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
        />
        <input
          value={minutes}
          onChange={(e) => setMinutes(e.target.value.replace(/[^0-9]/g, ""))}
          className="focus-ring w-16 rounded-md border border-line bg-white px-2 py-1.5 text-center text-sm text-ink outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
          title="Minutes"
        />
        <button type="submit" className="focus-ring rounded-md bg-accent px-3 py-1.5 text-sm text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90">
          Add
        </button>
      </form>

      <ul className="space-y-1.5">
        {tasks.map((task, i) => (
          <li
            key={task.id}
            draggable
            onDragStart={() => setDragId(task.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragId && dragId !== task.id) reorder(dragId, task.id);
              setDragId(null);
            }}
            className={cn(
              "flex items-center gap-2 rounded-md border border-line bg-paper/60 px-2.5 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800/60",
              dragId === task.id && "opacity-50"
            )}
          >
            <span className="cursor-grab select-none text-ink/30 dark:text-neutral-600">⋮⋮</span>
            <span className="w-5 shrink-0 text-xs text-ink/40 dark:text-neutral-500">{i + 1}</span>
            <input
              type="checkbox"
              checked={task.completed}
              onChange={() => toggleComplete(task.id)}
              className="focus-ring"
            />
            <span className={cn("flex-1 text-ink dark:text-neutral-100", task.completed && "text-ink/40 line-through dark:text-neutral-600")}>{task.title}</span>
            <span className="text-xs text-ink/40 dark:text-neutral-500">{task.minutes}m</span>
            <button onClick={() => deleteTask(task.id)} className="focus-ring text-ink/30 hover:text-red-600 dark:text-neutral-600 dark:hover:text-red-400">
              ✕
            </button>
          </li>
        ))}
        {!tasks.length && <p className="py-4 text-center text-xs text-ink/40 dark:text-neutral-500">No tasks yet.</p>}
      </ul>
    </div>
  );
}
