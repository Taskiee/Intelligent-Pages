"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import type { Planner } from "@/hooks/usePlanner";
import { addDays, dayLabel, dayScore, minutesOf, onDay, placeDay, timeLabel, timeOf } from "@/lib/study/plan";
import type { StudyTask } from "@/lib/study/rules";
import { cn } from "@/lib/utils";
import { tone } from "./CalendarView";
import type { OpenPlan } from "./PlannerPage";

const HOUR = 64;
const px = (minutes: number) => (minutes / 60) * HOUR;
const clock = () => new Date().getHours() * 60 + new Date().getMinutes();

/** One day, hour by hour. Press an empty time to plan it, or drag something to another time. */
export default function TimelineView({ planner, day, setDay, open }: { planner: Planner; day: string; setDay: (day: string) => void; open: OpenPlan }) {
  const { all, today } = planner;
  const items = onDay(all, day);
  const loose = items.filter((t) => !t.start);
  const score = dayScore(all, day);
  const [now, setNow] = useState(clock);
  const [drag, setDrag] = useState<{ id: string; top: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    const id = setInterval(() => setNow(clock()), 20_000);
    return () => clearInterval(id);
  }, []);
  const first = items.find((t) => t.start)?.start;
  useEffect(() => {
    // Opens near now, or near the first thing on another day.
    const at = day === today ? clock() - 60 : first ? minutesOf(first) - 60 : 7 * 60;
    scroller.current?.scrollTo({ top: px(Math.max(0, at)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, today]);

  function grab(e: React.PointerEvent, t: StudyTask) {
    moved.current = false;
    // Touch is for scrolling. The time can be changed by opening the item.
    if (e.pointerType === "touch" || e.button !== 0 || t.done || t.cancelled) return;
    const from = e.clientY + (scroller.current?.scrollTop ?? 0);
    const start = minutesOf(t.start!);
    let top = start;
    const move = (ev: PointerEvent) => {
      const by = ((ev.clientY + (scroller.current?.scrollTop ?? 0) - from) / HOUR) * 60;
      if (!moved.current && Math.abs(by) < 5) return;
      moved.current = true;
      top = Math.max(0, Math.min(1425, Math.round((start + by) / 15) * 15));
      setDrag({ id: t.id, top });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDrag(null);
      if (moved.current && top !== start) planner.reschedule(t.id, timeOf(top));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <section className="card overflow-hidden" aria-label="Timeline">
      <div className="flex flex-wrap items-center gap-1 px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1"><h2 aria-live="polite" className="truncate text-lg font-semibold">{dayLabel(day, today, true)}</h2><p className="text-sm text-muted">{score.planned ? `${score.done} of ${score.planned} done` : "Nothing planned"}</p></div>
        {day !== today && <button className="btn min-h-9" onClick={() => setDay(today)}>Today</button>}
        <button className="btn btn-quiet btn-icon" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}><ChevronLeft size={19} /></button>
        <button className="btn btn-quiet btn-icon" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}><ChevronRight size={19} /></button>
      </div>
      {loose.length > 0 && <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-sm sm:px-5"><span className="text-muted">Any time</span>{loose.map((t) => <button key={t.id} onClick={() => open({ task: t })} className={cn("max-w-64 truncate rounded-md px-2.5 py-1 hover:brightness-125", tone(t, today))}>{t.title}</button>)}</div>}
      <div ref={scroller} className="relative h-[max(420px,calc(100dvh-390px))] overflow-y-auto border-t border-line">
        <div className="relative" style={{ height: px(1440) }}>
          {Array.from({ length: 24 }, (_, h) => (
            <div key={h} className="absolute inset-x-0 flex border-line [&:not(:first-child)]:border-t" style={{ top: px(h * 60), height: HOUR }}>
              <span className="w-16 shrink-0 pr-3 pt-1 text-right text-xs tabular-nums text-muted sm:w-20">{timeLabel(timeOf(h * 60))}</span>
              <span className="flex flex-1 flex-col border-l border-line">{[0, 30].map((m) => <button key={m} aria-label={`Plan something at ${timeLabel(timeOf(h * 60 + m))}`} className="flex-1 hover:bg-raised/60" onClick={() => open({ day, start: timeOf(h * 60 + m) })} />)}</span>
            </div>
          ))}
          <div className="pointer-events-none absolute inset-y-0 left-16 right-2 sm:left-20 sm:right-4">
            {placeDay(items).map(({ task: t, top, height, column, columns }) => {
              const at = drag?.id === t.id ? drag.top : top;
              return (
                <button
                  key={t.id}
                  onPointerDown={(e) => grab(e, t)}
                  onClick={() => !moved.current && open({ task: t })}
                  title={t.title}
                  className={cn("pointer-events-auto absolute select-none overflow-hidden rounded-md border border-canvas bg-panel text-left text-sm", drag?.id === t.id && "z-10 cursor-grabbing shadow-xl")}
                  style={{ top: px(at), height: px(height) - 1, left: `calc(${(column / columns) * 100}% + 4px)`, width: `calc(${100 / columns}% - 4px)` }}
                >
                  <span className={cn("flex h-full gap-2 px-2.5", height < 40 ? "items-center" : "flex-col !gap-0 py-1.5", tone(t, today))}>
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">{t.done && <Check size={14} className="shrink-0" aria-label="Done" />}<span className="truncate">{t.title}</span></span>
                    <span className="shrink-0 truncate text-xs tabular-nums opacity-75">{timeLabel(timeOf(at))}, {t.duration / 60} min</span>
                  </span>
                </button>
              );
            })}
          </div>
          {day === today && <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: px(now) }}><span className="ml-14 h-2.5 w-2.5 rounded-full bg-danger sm:ml-[74px]" /><span className="h-px flex-1 bg-danger" /></div>}
        </div>
      </div>
    </section>
  );
}
