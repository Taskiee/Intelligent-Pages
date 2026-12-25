import { describe, expect, it } from "vitest";
import { addDays, dayScore, dueReminders, monthWeeks, overdue, placeDay, reminderKey, reminderText, repeatDays, shiftMonth, weekOf } from "@/lib/study/plan";
import { addNotices, planNotices } from "@/lib/study/notices";
import { NO_FILTER, findBooks, matches } from "@/lib/library";
import type { Book } from "@/lib/types/database.types";
import { newCountdown, type StudyTask } from "@/lib/study/rules";

const task = (id: string, day: string, extra: Partial<StudyTask> = {}, minutes = 30): StudyTask => ({ id, title: id, day, ...newCountdown(minutes), ...extra });

describe("planner", () => {
  it("lays out a month from Monday", () => {
    const weeks = monthWeeks("2026-12-25");
    expect(weeks[0][0]).toBe("2026-11-30");
    expect(weeks.at(-1)!.at(-1)).toBe("2027-01-03");
    expect(weeks).toHaveLength(5);
    expect(monthWeeks("2027-02-10")).toHaveLength(4); // starts on a Monday, 28 days
    expect(monthWeeks("2026-08-01")).toHaveLength(6);
    expect([shiftMonth("2026-12-31", 1), shiftMonth("2026-01-31", -1), addDays("2028-02-28", 1)]).toEqual(["2027-01-01", "2025-12-01", "2028-02-29"]);
    expect(weekOf("2026-12-27")[0]).toBe("2026-12-21");
  });
  it("puts overlapping items side by side", () => {
    const placed = placeDay([task("b", "d", { start: "09:30" }, 60), task("a", "d", { start: "09:00" }, 60), task("c", "d", { start: "10:30" }), task("any", "d"), task("late", "d", { start: "23:50" }, 60)]);
    expect(placed.map((p) => [p.task.id, p.column, p.columns])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 0, 1], ["late", 0, 1]]);
    expect(placed[3].height).toBe(10);
  });
  it("repeats on the right days", () => {
    expect(repeatDays("2026-12-25", "daily", 1)).toHaveLength(7);
    expect(repeatDays("2026-12-25", "weekdays", 1)).toEqual(["2026-12-25", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]);
    expect(repeatDays("2026-12-25", "weekly", 3)).toEqual(["2026-12-25", "2027-01-01", "2027-01-08"]);
    expect(repeatDays("2026-12-25", "none", 4)).toEqual(["2026-12-25"]);
  });
  it("reminds once, on time, and again only when moved", () => {
    const at = (h: number, m: number, d = 25) => new Date(2026, 11, d, h, m).getTime();
    const t = task("a", "2026-12-25", { start: "09:00", remind: 10 });
    expect(dueReminders([t], at(8, 49))).toEqual([]);
    expect(dueReminders([t], at(8, 50))).toEqual([t]);
    expect(reminderText(t, at(8, 50))).toBe("Starts in 10 minutes");
    expect(reminderText(t, at(9, 0))).toBe("Starts now");
    expect(reminderText(t, at(15, 0))).toMatch(/^Was planned for 9:00/);
    const told = { ...t, reminded: reminderKey(t) };
    expect(dueReminders([told], at(9, 0))).toEqual([]);
    expect(dueReminders([{ ...told, start: "11:00" }], at(11, 0))).toHaveLength(1);
    expect(dueReminders([t], at(9, 0, 26))).toEqual([]); // the next day it's overdue instead
    for (const off of [{ done: true }, { cancelled: true }, { remind: undefined }, { start: undefined }, { endsAt: 1 }]) expect(dueReminders([{ ...t, ...off }], at(9, 0))).toEqual([]);
    expect(dueReminders([task("n", "2026-12-26", { start: "00:05", remind: 30 })], at(23, 40))).toHaveLength(1);
  });
  it("counts cancelled items as neither missed nor planned", () => {
    const items = [task("a", "2026-12-24"), task("b", "2026-12-24", { cancelled: true }), task("c", "2026-12-24", { done: true }), task("d", "2026-12-25")];
    expect(overdue(items, "2026-12-25").map((t) => t.id)).toEqual(["a"]);
    expect(dayScore(items, "2026-12-24")).toEqual({ planned: 2, done: 1 });
  });
  it("tells each thing once, from whichever tab notices first", () => {
    const now = new Date(2026, 11, 25, 9, 0).getTime();
    const items = [task("soon", "2026-12-25", { start: "09:05", remind: 5 }), task("old", "2026-12-24"), task("dropped", "2026-12-24", { cancelled: true })];
    const { notices, told } = planNotices(items, now);
    expect(notices.map((n) => [n.taskId, n.detail])).toEqual([["soon", "Starts in 5 minutes"], ["old", "Not finished yesterday"]]);
    expect(planNotices(items.map((t) => ({ ...t, reminded: told.get(t.id) })), now).notices).toEqual([]);
    const once = addNotices([], notices);
    expect(addNotices(once, planNotices(items, now + 1000).notices)).toBe(once);
  });
});

describe("finding books", () => {
  const book = (title: string, format: Book["format"], last_page: number, page_count = 100, created_at = "2026-01-01") => ({ id: title, title, format, last_page, page_count, created_at }) as Book;
  const books = [book("Corporate Finance 10", "pdf", 40), book("Résumé guide", "docx", 1, 5, "2026-03-01"), book("Corporate Finance 2", "epub", 100)];
  const titles = (f: Partial<typeof NO_FILTER>) => findBooks(books, { ...NO_FILTER, ...f }).map((b) => b.title);
  it("matches words in any order, without accents", () => {
    expect(matches("Résumé guide", "guide resume")).toBe(true);
    expect(titles({ query: "finance corp" })).toHaveLength(2);
  });
  it("filters and sorts", () => {
    expect(titles({ format: "word" })).toEqual(["Résumé guide"]);
    expect([titles({ progress: "new" }), titles({ progress: "reading" }), titles({ progress: "finished" })]).toEqual([["Résumé guide"], ["Corporate Finance 10"], ["Corporate Finance 2"]]);
    expect(titles({ sort: "title" })[0]).toBe("Corporate Finance 2");
    expect(titles({ sort: "added" })[0]).toBe("Résumé guide");
    expect(books[0].title).toBe("Corporate Finance 10");
  });
});
