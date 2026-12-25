import { dayKey, type StudyTask } from "./rules";

const pad = (n: number) => String(n).padStart(2, "0");
/** Noon, so daylight saving changes never move it to another day. */
export const dayDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
export const addDays = (key: string, days: number) => {
  const d = dayDate(key);
  d.setDate(d.getDate() + days);
  return dayKey(d);
};
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const timeOf = (minutes: number) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
export const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** "9:30 AM", in the reader's own style. */
export const timeLabel = (time: string) => new Date(2000, 0, 1, Number(time.slice(0, 2)), Number(time.slice(3, 5))).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export function dayLabel(key: string, today: string, long = false): string {
  if (key === today) return "Today";
  if (key === addDays(today, 1)) return "Tomorrow";
  if (key === addDays(today, -1)) return "Yesterday";
  const d = dayDate(key);
  return d.toLocaleDateString(undefined, { weekday: long ? "long" : "short", day: "numeric", month: long ? "long" : "short", ...(d.getFullYear() === dayDate(today).getFullYear() ? {} : { year: "numeric" }) });
}

/** Weeks of a month, Monday first, filled out with days from the months around it. */
export function monthWeeks(month: string): string[][] {
  const first = `${month.slice(0, 7)}-01`;
  const start = addDays(first, -((dayDate(first).getDay() + 6) % 7));
  const weeks: string[][] = [];
  for (let day = start; weeks.length < 4 || day.slice(0, 7) === month.slice(0, 7); day = addDays(day, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  return weeks;
}
export const shiftMonth = (month: string, by: number) => {
  const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1, 12);
  return dayKey(d);
};

/** Timed items in order, then the rest as they were added. */
export const inOrder = (items: StudyTask[]) => [...items].sort((a, b) => (a.start && b.start ? a.start.localeCompare(b.start) : a.start ? -1 : b.start ? 1 : 0));
export const onDay = (items: StudyTask[], day: string) => inOrder(items.filter((t) => t.day === day));
/** Planned for an earlier day and never finished or cancelled. */
export const overdue = (items: StudyTask[], today: string) => items.filter((t) => t.day < today && !t.done && !t.cancelled).sort((a, b) => a.day.localeCompare(b.day));

export type Placed = { task: StudyTask; top: number; height: number; column: number; columns: number };
/** Positions for a day's timed items, in minutes from midnight. Ones that overlap sit side by side. */
export function placeDay(items: StudyTask[], shortest = 24): Placed[] {
  const timed = inOrder(items.filter((t) => t.start)).map((task) => {
    const top = minutesOf(task.start!);
    return { task, top, height: Math.min(1440 - top, Math.max(shortest, task.duration / 60)), column: 0, columns: 1 };
  });
  let group: Placed[] = [];
  let end = -1;
  const close = () => {
    const columns = Math.max(0, ...group.map((g) => g.column)) + 1;
    group.forEach((g) => (g.columns = columns));
    group = [];
  };
  for (const item of timed) {
    if (item.top >= end) close();
    const busy = new Set(group.filter((g) => g.top + g.height > item.top).map((g) => g.column));
    while (busy.has(item.column)) item.column++;
    group.push(item);
    end = Math.max(end, item.top + item.height);
  }
  close();
  return timed;
}

export type Repeat = "none" | "daily" | "weekdays" | "weekly";
/** The days a repeated item falls on, starting with the first. */
export function repeatDays(first: string, repeat: Repeat, weeks: number): string[] {
  if (repeat === "none") return [first];
  if (repeat === "weekly") return Array.from({ length: weeks }, (_, i) => addDays(first, i * 7));
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i)).filter((d) => repeat === "daily" || d === first || ![0, 6].includes(dayDate(d).getDay()));
}

// ── Reminders ────────────────────────────────────────────────────────────────

const startsAt = (t: StudyTask) => {
  const d = dayDate(t.day);
  d.setHours(0, minutesOf(t.start!), 0, 0);
  return d.getTime();
};
/** Names a reminder by when it's for, so moving the item brings a new one. */
export const reminderKey = (t: StudyTask) => `${t.day} ${t.start} ${t.remind}`;
/** Reminders whose time has come. Any missed while the app was closed are given on the same day. */
export function dueReminders(items: StudyTask[], now: number): StudyTask[] {
  const today = dayKey(new Date(now));
  return items.filter((t) => t.start && t.remind !== undefined && !t.done && !t.cancelled && !t.endsAt && t.day >= today && t.reminded !== reminderKey(t) && startsAt(t) - t.remind * 60_000 <= now);
}
export function reminderText(t: StudyTask, now: number): string {
  const minutes = Math.round((startsAt(t) - now) / 60_000);
  if (minutes >= 1) return minutes < 60 ? `Starts in ${minutes} ${minutes === 1 ? "minute" : "minutes"}` : `Starts at ${timeLabel(t.start!)}`;
  return minutes > -2 ? "Starts now" : `Was planned for ${timeLabel(t.start!)}`;
}

/** What a day held: planned items, without the cancelled ones, and how many were done. */
export function dayScore(items: StudyTask[], day: string) {
  const planned = items.filter((t) => t.day === day && !t.cancelled);
  return { planned: planned.length, done: planned.filter((t) => t.done).length };
}
/** Monday to Sunday of the week a day is in. */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -((dayDate(day).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}
/** Finished work is kept this long, for the calendar. */
const KEEP_DAYS = 365;
export const prune = (items: StudyTask[], today: string) => {
  const oldest = addDays(today, -KEEP_DAYS);
  return items.filter((t) => t.day >= oldest || (!t.done && !t.cancelled));
};
