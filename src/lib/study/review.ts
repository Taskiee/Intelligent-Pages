import { dayKey } from "./rules";

/** Days until a question comes back after each right answer. A wrong one starts again. */
export const GAPS = [1, 3, 7, 16, 35] as const;
export type ReviewItem = {
  id: string;
  question: string;
  answer: string;
  /** Shown above the question: the book or paper it came from. */
  source: string;
  bookId?: string;
  page?: number;
  /** How many times in a row it was right. */
  step: number;
  /** Local day (2026-12-25) it is next asked. */
  due: string;
};
export type NewReview = Pick<ReviewItem, "question" | "answer" | "source" | "bookId" | "page">;

export function daysFrom(day: Date, days: number): string {
  const d = new Date(day);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}
const same = (a: NewReview, b: NewReview) => a.question.trim().toLowerCase() === b.question.trim().toLowerCase() && a.answer === b.answer;

/** Adds missed questions, first asked tomorrow. One that is already there starts again. */
export function addReviews(items: ReviewItem[], missed: NewReview[], now: Date, newId: () => string): ReviewItem[] {
  const due = daysFrom(now, GAPS[0]);
  const out = [...items];
  for (const m of missed) {
    if (!m.question.trim() || !m.answer) continue;
    const i = out.findIndex((x) => same(x, m));
    if (i >= 0) out[i] = { ...out[i], step: 0, due: out[i].due < due ? out[i].due : due };
    else out.push({ ...m, id: newId(), step: 0, due });
  }
  return out;
}
/** Right moves it to the next, longer gap. After the last gap it's learned and leaves the list. */
export function answerReview(items: ReviewItem[], id: string, right: boolean, now: Date): ReviewItem[] {
  return items.flatMap((x) => {
    if (x.id !== id) return [x];
    if (!right) return [{ ...x, step: 0, due: daysFrom(now, GAPS[0]) }];
    return x.step + 1 >= GAPS.length ? [] : [{ ...x, step: x.step + 1, due: daysFrom(now, GAPS[x.step + 1]) }];
  });
}
export const dueReviews = (items: ReviewItem[], now: Date) => items.filter((x) => x.due <= dayKey(now)).sort((a, b) => a.due.localeCompare(b.due));
