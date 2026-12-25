/** Product limits, in one place so the UI and the tests agree. */
export const LIMITS = { timers: 5, tasksPerDay: 20, runningTasks: 2, cards: 200, pointsPerCard: 10 } as const;

/**
 * Pages a quiz draws from. From page 10 on: the current page and the ten
 * before it (page 50 gives 40 to 50). Earlier: everything read so far.
 */
export function quizPageRange(currentPage: number): { from: number; to: number } {
  return { from: currentPage >= 10 ? Math.max(1, currentPage - 10) : 1, to: currentPage };
}

export type Countdown = {
  /** Length in seconds. */
  duration: number;
  /** Clock time it finishes, while running. A timestamp survives reloads and sleeping tabs. */
  endsAt: number | null;
  /** Seconds left while paused. */
  left: number;
  done: boolean;
};
export type StudyTimer = Countdown & { id: string };
export type StudyTask = Countdown & {
  id: string;
  title: string;
  /** Local day it's planned for (2026-12-25). */
  day: string;
  /** Local start time (09:30). Missing when it can be done any time that day. */
  start?: string;
  /** Minutes before the start to be reminded. Missing for no reminder. */
  remind?: number;
  bookId?: string;
  /** Dropped on purpose, so it isn't counted as missed. */
  cancelled?: boolean;
  /** The reminder already given, so it isn't given twice. */
  reminded?: string;
  /** Shared by the copies of a repeated item. */
  series?: string;
};

export const newCountdown = (minutes: number): Countdown => ({ duration: minutes * 60, endsAt: null, left: minutes * 60, done: false });
export const secondsLeft = (c: Countdown, now: number) => (c.endsAt ? Math.min(c.duration, Math.max(0, Math.ceil((c.endsAt - now) / 1000))) : c.left);
export const startCountdown = <T extends Countdown>(c: T, now: number): T => {
  const left = c.done || c.left <= 0 ? c.duration : c.left;
  return { ...c, left, done: false, endsAt: now + left * 1000 };
};
export const pauseCountdown = <T extends Countdown>(c: T, now: number): T => ({ ...c, left: secondsLeft(c, now), endsAt: null });
export const resetCountdown = <T extends Countdown>(c: T): T => ({ ...c, left: c.duration, endsAt: null, done: false });
/** Marks finished countdowns. Returns the same array when nothing changed. */
export function settle<T extends Countdown>(items: T[], now: number): T[] {
  if (!items.some((c) => c.endsAt && c.endsAt <= now)) return items;
  return items.map((c) => (c.endsAt && c.endsAt <= now ? { ...c, endsAt: null, left: 0, done: true } : c));
}

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function checkMinutes(minutes: number): string | null {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) return "Enter a whole number of minutes from 1 to 180.";
  return null;
}
export function checkNewTimer(timers: StudyTimer[], minutes: number, editingId?: string): string | null {
  const others = timers.filter((t) => t.id !== editingId);
  if (checkMinutes(minutes)) return checkMinutes(minutes);
  if (!editingId && timers.length >= LIMITS.timers) return `You can have up to ${LIMITS.timers} timers. Delete one to add another.`;
  if (others.some((t) => t.duration === minutes * 60)) return `You already have a ${minutes}-minute timer. Choose a different length.`;
  return null;
}
export function checkNewTask(tasks: StudyTask[], minutes: number, day: string): string | null {
  if (checkMinutes(minutes)) return checkMinutes(minutes);
  if (tasks.filter((t) => t.day === day && !t.cancelled).length >= LIMITS.tasksPerDay) return `You've reached ${LIMITS.tasksPerDay} tasks for ${day === dayKey() ? "today" : "that day"}.`;
  return null;
}
export function checkStartTask(tasks: StudyTask[]): string | null {
  return tasks.filter((t) => t.endsAt).length >= LIMITS.runningTasks ? `Only ${LIMITS.runningTasks} tasks can run at once. Pause one first.` : null;
}

export type CardKind = "missed" | "concepts";
export type CardPoint = { text: string; answer?: string };
export type StudyCard = { id: string; kind: CardKind; title: string; from: number; to: number; points: CardPoint[]; createdAt: string };
export function checkNewCard(cards: StudyCard[]): string | null {
  return cards.length >= LIMITS.cards ? `You have ${LIMITS.cards} cards, the maximum. Delete one to save another.` : null;
}
