import { addDays } from "./plan";
import { dayKey } from "./rules";

/** Points come from studying and right answers, never from time spent. */
export const POINTS = { page: 3, right: 10, quiz: 10, revise: 5, task: 10, game: 5, video: 10 } as const;
export type Source = keyof typeof POINTS;
/** The most a source can earn in a day, so games and page flicking can't stand in for study. */
const DAILY_MOST: Partial<Record<Source, number>> = { page: 40, game: 20, task: 20, video: 8 };
/** `p` is the day's points. The rest count things done. */
export type Day = { p: number } & Partial<Record<Source, number>>;
export type Rewards = { goal: number; days: Record<string, Day>; /** What has already been paid for, so doing and undoing earns nothing. */ got: { day: string; keys: string[] } };
export const NO_REWARDS: Rewards = { goal: 50, days: {}, got: { day: "", keys: [] } };
export const GOALS = [30, 50, 100, 150];

export function give(r: Rewards, now: Date, source: Source, count: number, key: string): Rewards {
  const today = dayKey(now);
  const keys = r.got.day === today ? r.got.keys : [];
  const day = r.days[today] ?? { p: 0 };
  const n = Math.min(count, (DAILY_MOST[source] ?? Infinity) - (day[source] ?? 0));
  if (n <= 0 || keys.includes(key)) return r;
  return { ...r, days: { ...r.days, [today]: { ...day, p: day.p + n * POINTS[source], [source]: (day[source] ?? 0) + n } }, got: { day: today, keys: [...keys, key] } };
}

const studied = (r: Rewards, day: string) => (r.days[day]?.p ?? 0) > 0;
/** Days in a row with some study. Today only counts once something is done, but doesn't break it before then. */
export function streak(r: Rewards, today: string): number {
  let day = studied(r, today) ? today : addDays(today, -1);
  let n = 0;
  for (; studied(r, day); day = addDays(day, -1)) n++;
  return n;
}
export function longestStreak(r: Rewards): number {
  let best = 0;
  let run = 0;
  let last = "";
  for (const day of Object.keys(r.days).filter((d) => studied(r, d)).sort()) {
    run = last && addDays(last, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    last = day;
  }
  return best;
}
export const totalOf = (r: Rewards, what: keyof Day) => Object.values(r.days).reduce((n, d) => n + (d[what] ?? 0), 0);

/** Each level needs 50 points more than the one before: 100, 150, 200 and so on. */
export function level(points: number): { level: number; into: number; size: number } {
  let n = 1;
  let into = points;
  let size = 100;
  while (into >= size) {
    into -= size;
    n++;
    size += 50;
  }
  return { level: n, into, size };
}

export type Badge = { id: string; name: string; hint: string; have: number; need: number };
export function badges(r: Rewards): Badge[] {
  const best = longestStreak(r);
  const of = (id: string, name: string, hint: string, have: number, need: number) => ({ id, name, hint, have: Math.min(have, need), need });
  const [pages, right, tasks, revised, quizzes, played, watched] = (["page", "right", "task", "revise", "quiz", "game", "video"] as const).map((s) => totalOf(r, s));
  return [
    of("start", "First step", "Earn your first points", totalOf(r, "p"), 1),
    of("quiz", "Tested", "Finish a quiz", quizzes, 1),
    of("streak3", "Warming up", "Study 3 days in a row", best, 3),
    of("streak7", "Full week", "Study 7 days in a row", best, 7),
    of("streak30", "Unbroken", "Study 30 days in a row", best, 30),
    of("pages50", "Page turner", "Read 50 pages", pages, 50),
    of("pages300", "Cover to cover", "Read 300 pages", pages, 300),
    of("right50", "Sharp", "Get 50 quiz answers right", right, 50),
    of("right250", "Scholar", "Get 250 quiz answers right", right, 250),
    of("tasks25", "Word kept", "Finish 25 planned tasks", tasks, 25),
    of("video10", "Front row", "Finish 10 lesson videos", watched, 10),
    of("revise50", "It stuck", "Get 50 revision questions right", revised, 50),
    of("game50", "Game brain", "Get 50 arcade questions right", played, 50),
  ];
}

/** Two devices earned apart from each other: each day keeps the higher count of each thing. */
export function mergeRewards(a: Rewards, b: Rewards): Rewards {
  const days = { ...b.days };
  for (const [key, day] of Object.entries(a.days)) {
    const other = days[key];
    if (!other) { days[key] = day; continue; }
    const out: Day = { p: 0 };
    for (const s of Object.keys(POINTS) as Source[]) {
      const n = Math.max(day[s] ?? 0, other[s] ?? 0);
      if (n) { out[s] = n; out.p += n * POINTS[s]; }
    }
    days[key] = out;
  }
  return { ...a, days, got: a.got.day === b.got.day ? { day: a.got.day, keys: [...new Set([...a.got.keys, ...b.got.keys])] } : a.got.day > b.got.day ? a.got : b.got };
}
