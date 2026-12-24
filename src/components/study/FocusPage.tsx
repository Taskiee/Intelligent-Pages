"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import { secondsLeft } from "@/lib/study/rules";
import { cn } from "@/lib/utils";
import FocusBookDialog from "./FocusBookDialog";
import { TaskForm, TaskList, TaskStatus, useTaskBoard } from "./TasksPanel";
import TimersPanel from "./TimersPanel";

export default function FocusPage({ tab }: { tab: "tasks" | "timers" }) {
  const { books } = useWorkspace();
  const [choosing, setChoosing] = useState(false);
  return (
    <Page
      wide
      title={tab === "tasks" ? "Today's tasks" : "Timers"}
      intro={tab === "tasks" ? "Break your reading into steps you can finish." : "Work in short stretches, then take a break."}
      action={books.length > 0 && <button className="btn btn-primary min-h-11" onClick={() => setChoosing(true)}><BookOpen size={17} />Start focused reading</button>}
    >
      <nav aria-label="Focus tools" className="mb-6 inline-flex rounded-lg border border-line bg-panel p-1">
        {(["tasks", "timers"] as const).map((t) => <Link key={t} href={t === "tasks" ? "/focus" : "/focus?tab=timers"} aria-current={tab === t ? "page" : undefined} className={cn("rounded-md px-4 py-1.5 text-[15px]", tab === t ? "bg-raised font-medium" : "text-muted hover:text-ink")}>{t === "tasks" ? "Tasks" : "Timers"}</Link>)}
      </nav>
      {tab === "timers" ? <section className="card max-w-2xl p-2"><TimersPanel /></section> : <Tasks />}
      {choosing && <FocusBookDialog onClose={() => setChoosing(false)} />}
    </Page>
  );
}

function Tasks() {
  const board = useTaskBoard();
  const planned = board.tasks.reduce((n, t) => n + t.duration, 0);
  const spent = board.tasks.reduce((n, t) => n + (t.done ? t.duration : t.duration - secondsLeft(t, board.now)), 0);
  const pct = planned ? Math.round((spent / planned) * 100) : 0;
  const min = (s: number) => `${Math.floor(s / 60)} min`;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card p-5 sm:p-6" aria-label="Tasks">
        <TaskForm board={board} />
        <div className="mt-3"><TaskStatus board={board} /></div>
        <div className="mt-3">{board.tasks.length ? <TaskList board={board} wide /> : <p className="border-t border-line pt-5 text-muted">Nothing planned yet. Add a task with the time you want to give it.</p>}</div>
      </section>
      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Today</h2>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div><p className="text-2xl font-semibold tabular-nums tracking-tight">{min(planned)}</p><p className="mt-0.5 text-sm text-muted">planned</p></div>
          <div><p className="text-2xl font-semibold tabular-nums tracking-tight">{min(spent)}</p><p className="mt-0.5 text-sm text-muted">done</p></div>
        </div>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} /></div>
        <p className="mt-2 text-sm text-muted">{pct}% of today&apos;s plan</p>
      </section>
    </div>
  );
}
