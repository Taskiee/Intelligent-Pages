"use client";

import { Ban, RotateCcw } from "lucide-react";
import { TaskForm, TaskList, TaskStatus } from "@/components/study/TasksPanel";
import type { Planner } from "@/hooks/usePlanner";
import { dayDate, dayLabel, dayScore, inOrder, onDay, weekOf } from "@/lib/study/plan";
import { secondsLeft } from "@/lib/study/rules";
import { cn } from "@/lib/utils";
import type { OpenPlan } from "./PlannerPage";

const min = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)} min`);

export default function TodoView({ planner, open }: { planner: Planner; open: OpenPlan }) {
  const { all, late, today } = planner;
  const mine = inOrder(all.filter((t) => t.day === today && !t.cancelled));
  const dropped = all.filter((t) => t.day === today && t.cancelled);
  const next = [...new Set(all.filter((t) => t.day > today && !t.cancelled).map((t) => t.day))].sort().slice(0, 5);
  const planned = mine.reduce((n, t) => n + t.duration, 0);
  const spent = mine.reduce((n, t) => n + (t.done ? t.duration : t.duration - secondsLeft(t, planner.now)), 0);
  const pct = planned ? Math.round((spent / planned) * 100) : 0;
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        {late.length > 0 && (
          <section className="card border-mark/60 p-5 sm:p-6" aria-label="Not finished">
            <h2 className="text-lg font-semibold">Not finished</h2>
            <p className="mt-1 text-sm text-muted">Decide what happens to {late.length === 1 ? "this" : "each of these"}, so nothing slips quietly.</p>
            <ul className="mt-3 divide-y divide-line">
              {late.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <div className="min-w-40 flex-1"><p className="break-words font-medium leading-snug">{t.title}</p><p className="mt-0.5 text-sm text-muted">{dayLabel(t.day, today)}, {t.duration / 60} min</p></div>
                  <div className="flex gap-1.5"><button className="btn min-h-9" onClick={() => planner.moveTo(t.id, today)}>Do today</button><button className="btn btn-quiet min-h-9" onClick={() => planner.finish(t.id)}>Mark done</button><button className="btn btn-quiet min-h-9" onClick={() => planner.cancel(t.id)}>Cancel it</button></div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="card p-5 sm:p-6" aria-label="Today">
          <h2 className="mb-4 text-lg font-semibold">Today</h2>
          <TaskForm planner={planner} wide />
          <div className="mt-3"><TaskStatus planner={planner} /></div>
          <div className="mt-3">{mine.length ? <TaskList planner={planner} tasks={mine} wide onEdit={(task) => open({ task })} /> : <p className="border-t border-line pt-5 text-muted">Nothing planned yet. Add a task with the time you want to give it.</p>}</div>
          {dropped.length > 0 && <ul className="mt-2 border-t border-line pt-3 text-sm text-muted" aria-label="Cancelled today">{dropped.map((t) => <li key={t.id} className="flex items-center gap-2 py-1"><Ban size={15} className="shrink-0" /><span className="min-w-0 flex-1 truncate">{t.title}, cancelled</span><button className="btn btn-quiet min-h-8 px-2" onClick={() => planner.reopen(t.id)}><RotateCcw size={14} />Bring back</button></li>)}</ul>}
        </section>
        {next.length > 0 && (
          <section className="card p-5 sm:p-6" aria-label="Coming up">
            <h2 className="text-lg font-semibold">Coming up</h2>
            {next.map((day) => <div key={day} className="mt-4"><h3 className="text-sm font-medium text-muted">{dayLabel(day, today, true)}</h3><TaskList planner={planner} tasks={onDay(all, day).filter((t) => !t.cancelled)} onEdit={(task) => open({ task })} /></div>)}
          </section>
        )}
      </div>
      <div className="space-y-6">
        <section className="card p-5 sm:p-6" aria-label="Today so far">
          <div className="grid grid-cols-2 gap-4">
            <div><p className="text-2xl font-semibold tabular-nums tracking-tight">{min(planned)}</p><p className="mt-0.5 text-sm text-muted">planned today</p></div>
            <div><p className="text-2xl font-semibold tabular-nums tracking-tight">{min(spent)}</p><p className="mt-0.5 text-sm text-muted">done</p></div>
          </div>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} /></div>
          <p className="mt-2 text-sm text-muted">{pct}% of today&apos;s plan</p>
        </section>
        <Week planner={planner} />
      </div>
    </div>
  );
}

/** How much of each day's plan got done. */
function Week({ planner }: { planner: Planner }) {
  const days = weekOf(planner.today).map((day) => ({ day, ...dayScore(planner.all, day) }));
  const [planned, done] = [days.reduce((n, d) => n + d.planned, 0), days.reduce((n, d) => n + d.done, 0)];
  const most = Math.max(1, ...days.map((d) => d.planned));
  return (
    <section className="card p-5 sm:p-6" aria-label="This week">
      <h2 className="text-lg font-semibold">This week</h2>
      <p className="mt-1 text-sm text-muted">{planned ? `${done} of ${planned} planned things done.` : "Nothing planned this week yet."}</p>
      <ul className="mt-4 grid grid-cols-7 gap-1.5">
        {days.map((d) => (
          <li key={d.day} className="flex flex-col items-center gap-1.5 text-xs">
            <span className="flex h-20 w-full max-w-7 flex-col justify-end overflow-hidden rounded bg-raised/60" title={`${d.done} of ${d.planned} done`}>
              <span className="flex w-full flex-col justify-end overflow-hidden rounded bg-muted/45" style={{ height: `${(d.planned / most) * 100}%` }}><span className="w-full bg-good" style={{ height: `${d.planned ? (d.done / d.planned) * 100 : 0}%` }} /></span>
            </span>
            <span className={cn(d.day === planner.today ? "font-semibold text-ink" : "text-muted")}><span className="sr-only">{d.done} of {d.planned} done, </span>{dayDate(d.day).toLocaleDateString(undefined, { weekday: "short" })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
