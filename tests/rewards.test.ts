import { describe, expect, it } from "vitest";
import { Deck, buildBank } from "@/lib/arcade/bank";
import { playSource, playUrl, readPlayFile } from "@/lib/share/play";
import { NO_REWARDS, badges, give, level, longestStreak, mergeRewards, streak, totalOf, type Rewards } from "@/lib/study/rewards";

const at = (d: number, h = 10) => new Date(2026, 11, d, h);
const over = (days: number[]) => days.reduce((r, d) => give(r, at(d), "task", 1, `t${d}`), NO_REWARDS);

describe("points", () => {
  it("pays once a day for each thing, up to the day's limit", () => {
    let r = give(NO_REWARDS, at(25), "right", 4, "quiz a");
    expect(r.days["2026-12-25"]).toEqual({ p: 40, right: 4 });
    expect(give(r, at(25), "right", 4, "quiz a")).toBe(r);
    for (let i = 0; i < 30; i++) r = give(r, at(25), "game", 1, `g${i}`);
    expect(r.days["2026-12-25"]).toEqual({ p: 140, right: 4, game: 20 });
    expect(give(r, at(26), "right", 1, "quiz a").days["2026-12-26"].p).toBe(10);
  });
  it("keeps a streak alive until the day is over", () => {
    const r = over([20, 22, 23, 24]);
    expect([streak(r, "2026-12-24"), streak(r, "2026-12-25"), streak(r, "2026-12-26"), longestStreak(r)]).toEqual([3, 3, 0, 3]);
    expect(longestStreak(over([30, 31]))).toBe(2);
  });
  it("levels up and unlocks badges", () => {
    expect([level(0), level(99), level(100), level(250)].map((l) => l.level)).toEqual([1, 1, 2, 3]);
    expect(level(120)).toEqual({ level: 2, into: 20, size: 150 });
    expect(badges(over([22, 23, 24])).filter((b) => b.have >= b.need).map((b) => b.id)).toEqual(["start", "streak3"]);
  });
  it("adds up two devices without counting twice", () => {
    const base = over([24]);
    const a = give(base, at(25), "right", 5, "a");
    const b: Rewards = give(base, at(25), "task", 1, "b");
    const both = mergeRewards(a, b);
    expect(totalOf(both, "p")).toBe(10 + 50 + 10);
    expect(both.got.keys).toEqual(["a", "b"]);
    expect(totalOf(mergeRewards(both, a), "p")).toBe(70);
  });
});

describe("quiz to play", () => {
  const id = "11111111-1111-1111-1111-111111111111";
  it("round-trips a link and refuses any other address", () => {
    const signed = `https://x.supabase.co/storage/v1/object/sign/books/${id}/shared/${id}.json?token=ab.c-d_e`;
    const link = playUrl("https://app", signed);
    expect(link).toBe(`https://app/play#${id}/shared/${id}.json?token=ab.c-d_e`);
    expect(playSource("https://x.supabase.co", link.split("/play")[1])).toBe(signed);
    for (const bad of ["", "#https://evil.test/a.json?token=x", `#${id}/book.pdf?token=x`, `#${id}/shared/../${id}.json?token=x`]) expect(playSource("https://x", bad)).toBeNull();
  });
  it("drops broken questions", () => {
    const q = { prompt: "Q", options: ["a", "b"], correctIndex: 1, explanation: "" };
    expect(readPlayFile({ v: 1, title: "T", questions: [q, { ...q, correctIndex: 5 }, { ...q, options: ["a"] }, null] })!.questions).toHaveLength(1);
    expect(readPlayFile({ v: 1, questions: [] })).toBeNull();
    expect(readPlayFile("x")).toBeNull();
  });
});

describe("arcade questions", () => {
  const q = (id: string, extra = {}) => ({ id, prompt: `Question ${id}`, options: ["a", "b", "c", "d"], correctIndex: 2, explanation: "", kind: "reasoning" as const, ...extra });
  it("merges quizzes and marks missed ones as hard", () => {
    const bank = buildBank([{ source: "A", questions: [q("1"), q("2"), q("3", { prompt: "x".repeat(600) })], answers: { 1: 0, 2: 2 } }, { source: "B", questions: [q("1"), q("4")], answers: {} }], ["question  4"]);
    expect(bank.map((x) => [x.prompt, x.hard])).toEqual([["Question 1", true], ["Question 2", false], ["Question 4", true]]);
  });
  it("deals every question before repeating, and brings a missed one back sooner", () => {
    const deck = new Deck(buildBank([{ source: "A", questions: Array.from({ length: 12 }, (_, i) => q(String(i))), answers: { 3: 0 } }], []));
    const hard = deck.next(true);
    expect(hard.prompt).toBe("Question 3");
    expect(hard.shown.find((o) => o.right)!.text).toBe("c");
    expect(hard.shown.filter((o) => o.right)).toHaveLength(1);
    deck.again(hard);
    const next = Array.from({ length: 12 }, () => deck.next(false).prompt);
    expect(new Set(next.slice(0, 11)).size).toBe(11);
    expect(next).toContain("Question 3");
    const one = new Deck(buildBank([{ source: "A", questions: [q("only")], answers: {} }], []));
    expect([one.next(true).prompt, one.next(false).prompt]).toEqual(["Question only", "Question only"]);
  });
});
