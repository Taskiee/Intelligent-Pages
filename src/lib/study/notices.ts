import { dayLabel, dueReminders, overdue, reminderKey, reminderText } from "./plan";
import { dayKey, type StudyTask } from "./rules";

export type Notice = {
  id: string;
  text: string;
  detail?: string;
  at: string;
  read: boolean;
  /** Closed with the cross. It's kept under Hidden. */
  hidden?: boolean;
  /** The planned item it's about, which can be finished or cancelled from here. */
  taskId?: string;
};
export const MAX_NOTICES = 60;

/** Newest first. One already in the list isn't added again, even from another tab or device. */
export function addNotices(prev: Notice[], next: Notice[]): Notice[] {
  const fresh = next.filter((n) => !prev.some((p) => p.id === n.id));
  return fresh.length ? [...fresh, ...prev].slice(0, MAX_NOTICES) : prev;
}

const missedKey = (t: StudyTask) => `missed ${t.day}`;
/** What the planner has to say right now: things about to start, and things a day went by without. */
export function planNotices(tasks: StudyTask[], now: number): { notices: Notice[]; told: Map<string, string> } {
  const today = dayKey(new Date(now));
  const told = new Map<string, string>();
  const make = (t: StudyTask, key: string, detail: string): Notice => {
    told.set(t.id, key);
    return { id: `${t.id} ${key}`, text: t.title, detail, at: new Date(now).toISOString(), read: false, taskId: t.id };
  };
  const notices = [
    ...dueReminders(tasks, now).map((t) => make(t, reminderKey(t), reminderText(t, now))),
    ...overdue(tasks, today).filter((t) => t.reminded !== missedKey(t) && !t.endsAt).map((t) => make(t, missedKey(t), `Not finished ${dayLabel(t.day, today).replace(/^(Yesterday)$/, "yesterday")}`)),
  ];
  return { notices, told };
}
