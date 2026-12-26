"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { TaskList } from "@/components/study/TasksPanel";
import type { Planner } from "@/hooks/usePlanner";
import { dayDate, dayLabel, dayScore, monthWeeks, onDay, shiftMonth, timeLabel, weekOf } from "@/lib/study/plan";
import type { StudyTask } from "@/lib/study/rules";
import { cn } from "@/lib/utils";
import type { OpenPlan } from "./PlannerPage";

const SHOWN = 3;
/** Colour by what happened to it: done, missed, or still to do. */
export const tone = (t: StudyTask, today: string) => (t.cancelled ? "bg-raised text-muted line-through" : t.done ? "bg-good/20 text-ink" : t.day < today ? "bg-danger/20 text-ink" : "bg-run/20 text-ink");

export default function CalendarView({ planner, day, setDay, open }: { planner: Planner; day: string; setDay: (day: string) => void; open: OpenPlan }) {
  const { all, today } = planner;
  const [month, setMonth] = useState(day);
  const [over, setOver] = useState<string | null>(null);
  const weeks = monthWeeks(month);
  const items = onDay(all, day);
  const score = dayScore(all, day);
  const go = (to: string) => (setMonth(to), setDay(to));
  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="card overflow-hidden" aria-label="Month">
        <div className="flex items-center gap-1 px-4 py-3 sm:px-5">
          <h2 aria-live="polite" className="flex-1 text-lg font-semibold">{dayDate(month).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
          <button className="btn min-h-9" onClick={() => go(today)}>Today</button>
          <button className="btn btn-quiet btn-icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={19} /></button>
          <button className="btn btn-quiet btn-icon" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={19} /></button>
        </div>
        <div className="grid grid-cols-7 border-t border-line text-center text-xs text-muted" aria-hidden>{weekOf(today).map((d) => <span key={d} className="py-2">{dayDate(d).toLocaleDateString(undefined, { weekday: "short" })}</span>)}</div>
        <div className="grid grid-cols-7">
          {weeks.flat().map((d) => {
            const list = onDay(all, d);
            const s = dayScore(all, d);
            return (
              <div
                key={d}
                onDragOver={(e) => (e.preventDefault(), setOver(d))}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => (e.preventDefault(), setOver(null), planner.moveTo(e.dataTransfer.getData("text/plain"), d))}
                className={cn("relative min-h-14 border-t border-line p-1 [&:not(:nth-child(7n+1))]:border-l sm:min-h-[116px] sm:p-1.5", d.slice(0, 7) !== month.slice(0, 7) && "bg-canvas/60 [&>*]:opacity-55", d === day && "bg-raised/70", over === d && "bg-raised")}
              >
                <button className="absolute inset-0" aria-label={`${dayLabel(d, today, true)}${s.planned ? `, ${s.done} of ${s.planned} done` : ""}`} aria-pressed={d === day} onClick={() => setDay(d)} />
                <span className={cn("pointer-events-none relative flex h-6 w-6 items-center justify-center rounded-full text-sm tabular-nums", d === today && "bg-accent font-semibold text-on-accent")}>{Number(d.slice(8))}</span>
                <span className="pointer-events-none relative mt-1 flex flex-wrap gap-1 px-1 sm:hidden">{list.slice(0, 4).map((t) => <span key={t.id} className={cn("h-1.5 w-1.5 rounded-full", t.cancelled ? "bg-muted" : t.done ? "bg-good" : t.day < today ? "bg-danger" : "bg-run")} />)}</span>
                <ul className="pointer-events-none relative mt-1 hidden space-y-1 sm:block">
                  {list.slice(0, SHOWN).map((t) => (
                    <li key={t.id}><button draggable={!t.done && !t.cancelled} onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)} onClick={() => open({ task: t })} title={t.title} className={cn("pointer-events-auto block w-full truncate rounded px-1.5 py-0.5 text-left text-xs hover:brightness-125", tone(t, today))}>{t.start && <span className="mr-1 hidden tabular-nums opacity-75 min-[1700px]:inline">{timeLabel(t.start)}</span>}{t.title}</button></li>
                  ))}
                  {list.length > SHOWN && <li className="px-1.5 text-xs text-muted">{list.length - SHOWN} more</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
      <section className="card p-5" aria-label="Chosen day">
        <div className="flex items-start justify-between gap-2">
          <div><h2 className="text-lg font-semibold">{dayLabel(day, today, true)}</h2><p className="mt-0.5 text-sm text-muted">{score.planned ? `${score.done} of ${score.planned} done` : "Nothing planned"}</p></div>
          <button className="btn btn-icon" aria-label="Plan something for this day" onClick={() => open({ day })}><Plus size={18} /></button>
        </div>
        <div className="mt-2"><TaskList planner={planner} tasks={items.filter((t) => !t.cancelled)} onEdit={(task) => open({ task })} /></div>
        {items.some((t) => t.cancelled) && <ul className="mt-3 border-t border-line pt-3 text-sm text-muted">{items.filter((t) => t.cancelled).map((t) => <li key={t.id}><button className="w-full truncate rounded py-1 text-left hover:text-ink" onClick={() => open({ task: t })}>{t.title}, cancelled</button></li>)}</ul>}
        <Link href={`/planner?tab=timeline&day=${day}`} className="link mt-4 inline-block text-sm">See this day hour by hour</Link>
      </section>
    </div>
  );
}
