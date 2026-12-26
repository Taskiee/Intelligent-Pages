"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Award, Flame, Lock } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import { useToday } from "@/hooks/usePlanner";
import { useRewards } from "@/hooks/useRewards";
import { addDays, dayDate, dayLabel, weekOf } from "@/lib/study/plan";
import { GOALS, POINTS, badges, level, longestStreak, streak, totalOf } from "@/lib/study/rewards";
import { cn } from "@/lib/utils";
import Ring from "./Ring";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const EARN = [["Right answer in a quiz", POINTS.right], ["Quiz finished", POINTS.quiz], ["Planned task done", POINTS.task], ["Lesson video watched", POINTS.video], ["Right answer in revision", POINTS.revise], ["Right answer in the arcade", POINTS.game], ["Page read", POINTS.page]] as const;

/** The server doesn't know the reader's date, so these wait for the browser. */
function useHere() {
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  return here;
}

export default function ProgressPage() {
  const { rewards, ready, setGoal } = useRewards();
  const today = useToday();
  const here = useHere();
  if (!here || !ready) return <Page title="Your progress"><p className="text-muted">Opening your progress</p></Page>;
  const points = rewards.days[today]?.p ?? 0;
  const lv = level(totalOf(rewards, "p"));
  const run = streak(rewards, today);
  const first = weekOf(addDays(today, -77))[0];
  const weeks = Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)));
  const all = badges(rewards);
  return (
    <Page title="Your progress" intro="Points come from studying and right answers, not from time spent here.">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="card flex items-center gap-5 p-5" aria-label="Today">
          <Ring value={points} of={rewards.goal} size={104} width={10}><span className="text-2xl font-semibold tabular-nums">{points}</span></Ring>
          <div className="min-w-0"><h2 className="font-semibold">{points >= rewards.goal ? "Goal reached" : `${rewards.goal - points} to go today`}</h2><label className="mt-2 block text-sm text-muted">Daily goal<select value={rewards.goal} onChange={(e) => setGoal(Number(e.target.value))} className="field mt-1 w-full">{GOALS.map((g) => <option key={g} value={g}>{g} points</option>)}</select></label></div>
        </section>
        <section className="card p-5" aria-label="Streak">
          <p className="flex items-center gap-2.5 text-4xl font-semibold tabular-nums tracking-tight"><Flame size={34} className={run ? "text-mark" : "text-muted"} fill={run ? "currentColor" : "none"} />{run}</p>
          <h2 className="mt-2 font-semibold">{run === 1 ? "day in a row" : "days in a row"}</h2>
          <p className="mt-1 text-sm text-muted">{run && !points ? "Study anything today to keep it going." : `Your longest is ${days(longestStreak(rewards))}.`}</p>
        </section>
        <section className="card p-5" aria-label="Level">
          <p className="text-4xl font-semibold tabular-nums tracking-tight">{lv.level}</p>
          <h2 className="mt-2 font-semibold">Level</h2>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${(lv.into / lv.size) * 100}%` }} /></div>
          <p className="mt-1.5 text-sm tabular-nums text-muted">{lv.size - lv.into} points to level {lv.level + 1}</p>
        </section>
      </div>
      <section className="card mt-6 p-5" aria-label="Last 12 weeks">
        <h2 className="text-lg font-semibold">Last 12 weeks</h2>
        <div className="mt-4 grid max-w-2xl grid-cols-12 gap-1 sm:gap-1.5">
          {weeks.map((w) => <div key={w[0]} className="grid grid-cols-1 gap-1 sm:gap-1.5">{w.map((d) => {
            const p = rewards.days[d]?.p ?? 0;
            return <span key={d} title={`${dayLabel(d, today)}: ${p} points`} className={cn("aspect-square rounded-[4px]", d > today ? "opacity-0" : !p ? "bg-raised" : p >= rewards.goal ? "bg-good" : p >= rewards.goal / 2 ? "bg-good/65" : "bg-good/35", d === today && "ring-1 ring-ink")} />;
          })}</div>)}
        </div>
        <p className="mt-3 text-sm text-muted">Since {dayDate(first).toLocaleDateString(undefined, { day: "numeric", month: "long" })}. The brightest days are the ones you met your goal.</p>
      </section>
      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section aria-label="Badges">
          <h2 className="text-lg font-semibold">Badges <span className="font-normal text-muted">{all.filter((b) => b.have >= b.need).length} of {all.length}</span></h2>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {all.map((b) => {
              const won = b.have >= b.need;
              return (
                <li key={b.id} className="card flex items-center gap-4 p-4">
                  <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full", won ? "bg-mark text-[#16212b]" : "bg-raised text-muted")}>{won ? <Award size={22} /> : <Lock size={17} />}</span>
                  <div className="min-w-0 flex-1"><p className="font-medium">{b.name}</p><p className="text-sm text-muted">{b.hint}</p>{!won && b.need > 1 && <div className="mt-2 flex items-center gap-2"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised"><span className="block h-full rounded-full bg-muted" style={{ width: `${(b.have / b.need) * 100}%` }} /></span><span className="text-xs tabular-nums text-muted">{b.have} of {b.need}</span></div>}</div>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="card p-5" aria-label="How points work">
          <h2 className="text-lg font-semibold">How to earn points</h2>
          <dl className="mt-3 divide-y divide-line text-sm">{EARN.map(([what, n]) => <div key={what} className="flex justify-between gap-3 py-2.5"><dt>{what}</dt><dd className="font-semibold tabular-nums">{n}</dd></div>)}</dl>
          <p className="mt-3 text-sm text-muted">Pages, tasks, videos and the arcade have a daily limit.</p>
        </section>
      </div>
    </Page>
  );
}

/** Streak and goal in the header of every page. */
export function ProgressChip() {
  const { rewards, ready } = useRewards();
  const today = useToday();
  const here = useHere();
  if (!here || !ready) return null;
  const run = streak(rewards, today);
  const points = rewards.days[today]?.p ?? 0;
  return (
    <Link href="/progress" title="Your progress" aria-label={`Your progress: ${days(run)} in a row, ${points} of ${rewards.goal} points today`} className="mr-1 flex h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold tabular-nums hover:bg-raised">
      <Ring value={points} of={rewards.goal} size={28} width={3.5}><Flame size={14} className={run ? "text-mark" : "text-muted"} fill={run ? "currentColor" : "none"} /></Ring>{run}
    </Link>
  );
}

/** Today's goal and this week, at the top of the library. */
export function TodayStrip() {
  const { rewards, ready } = useRewards();
  const today = useToday();
  const here = useHere();
  if (!here || !ready) return <div className="mb-8 h-[92px]" />;
  const points = rewards.days[today]?.p ?? 0;
  const run = streak(rewards, today);
  const lv = level(totalOf(rewards, "p"));
  return (
    <Link href="/progress" className="card lift mb-8 flex flex-wrap items-center gap-x-6 gap-y-4 p-4 sm:px-5">
      <Ring value={points} of={rewards.goal} size={58} width={6}><span className="font-semibold tabular-nums">{points}</span></Ring>
      <div className="min-w-40 flex-1"><p className="font-semibold">{points >= rewards.goal ? "Daily goal reached" : points ? `${rewards.goal - points} points to today's goal` : run ? `Keep your ${run}-day streak going` : "Start a streak today"}</p><p className="mt-0.5 text-sm text-muted">Level {lv.level}, {lv.size - lv.into} points to the next</p></div>
      <div className="flex gap-1.5" aria-label={`${days(run)} in a row`}>
        {weekOf(today).map((d) => {
          const p = rewards.days[d]?.p ?? 0;
          return <span key={d} className="flex w-8 flex-col items-center gap-1 text-xs text-muted"><span className={cn("flex h-8 w-8 items-center justify-center rounded-full", p ? "bg-mark text-[#16212b]" : "bg-raised", d === today && !p && "ring-1 ring-muted", d > today && "opacity-50")}>{p > 0 && <Flame size={16} fill="currentColor" />}</span>{dayDate(d).toLocaleDateString(undefined, { weekday: "narrow" })}</span>;
        })}
      </div>
    </Link>
  );
}
