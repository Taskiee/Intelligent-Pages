import { describe, expect, it } from "vitest";
import { mergeCopies } from "@/lib/study/merge";

describe("copies changed on two devices", () => {
  it("keeps everything from both lists", () => {
    expect(mergeCopies("bookmarks", [{ page: 1 }, { page: 6, label: "here" }], [{ page: 6, label: "there" }, { page: 3 }])).toEqual([{ page: 1 }, { page: 3 }, { page: 6, label: "here" }]);
    expect(mergeCopies("favorites", ["a"], ["a", "b"])).toEqual(["a", "b"]);
    expect(mergeCopies("opened", { a: "2" }, { a: "1", b: "1" })).toEqual({ a: "2", b: "1" });
    expect(mergeCopies("quiz", { at: 2 }, { at: 1, x: 1 })).toEqual({ at: 2 });
  });
});
import { cleanConcepts, cleanQuestions, fitPages } from "@/lib/ai/quiz";
import { elementsFromGemini } from "@/lib/ai/extraction";
import { parseJson } from "@/lib/ai/providers";
import { generateFallbackQuiz } from "@/lib/quiz/fallbackGenerator";
import { checkNewCard, checkNewTask, checkNewTimer, checkStartTask, newCountdown, pauseCountdown, quizPageRange, secondsLeft, settle, startCountdown, type StudyCard, type StudyTask, type StudyTimer } from "@/lib/study/rules";

const timer = (m: number): StudyTimer => ({ id: `t${m}`, ...newCountdown(m) });
const task = (i: number, day = "2026-01-01"): StudyTask => ({ id: `k${i}`, title: `${i}`, day, ...newCountdown(10) });

describe("limits", () => {
  it("quiz range matches the requirements' examples", () => {
    expect(quizPageRange(50)).toEqual({ from: 40, to: 50 });
    expect(quizPageRange(5)).toEqual({ from: 1, to: 5 });
    expect(quizPageRange(10)).toEqual({ from: 1, to: 10 });
    expect(quizPageRange(1)).toEqual({ from: 1, to: 1 });
  });
  it("allows five timers of different lengths", () => {
    expect(checkNewTimer([timer(25)], 25)).toMatch(/already have/);
    expect(checkNewTimer([timer(25)], 15)).toBeNull();
    expect(checkNewTimer([5, 10, 15, 20, 25].map(timer), 30)).toMatch(/up to 5/);
    expect(checkNewTimer([timer(25), timer(15)], 15, "t25")).toMatch(/already have/);
    expect(checkNewTimer([timer(25)], 25, "t25")).toBeNull();
    expect(checkNewTimer([], 0)).toBeTruthy();
    expect(checkNewTimer([], 2.5)).toBeTruthy();
  });
  it("allows 20 tasks a day and two running", () => {
    const many = Array.from({ length: 20 }, (_, i) => task(i));
    expect(checkNewTask(many, 10, "2026-01-01")).toMatch(/20 tasks/);
    expect(checkNewTask(many, 10, "2026-01-02")).toBeNull();
    const running = many.map((t, i) => (i < 2 ? startCountdown(t, 0) : t));
    expect(checkStartTask(running)).toMatch(/Only 2/);
    expect(checkStartTask(running.slice(1))).toBeNull();
  });
  it("allows 200 cards", () => {
    const cards = Array.from({ length: 200 }, () => ({}) as StudyCard);
    expect(checkNewCard(cards)).toMatch(/maximum/);
    expect(checkNewCard(cards.slice(1))).toBeNull();
  });
  it("counts down by the clock, never below zero", () => {
    const t = startCountdown(timer(1), 1000);
    expect(secondsLeft(t, 1000)).toBe(60);
    expect(secondsLeft(t, 31_000)).toBe(30);
    expect(secondsLeft(t, 999_000)).toBe(0);
    expect(pauseCountdown(t, 31_000)).toMatchObject({ left: 30, endsAt: null });
    expect(settle([t], 60_000)[0].done).toBe(false);
    expect(settle([t], 61_000)[0]).toMatchObject({ done: true, left: 0, endsAt: null });
  });
});

describe("AI answers", () => {
  const good = { prompt: "Why?", options: ["a", "b", "c", "d"], correctIndex: 2, explanation: "x", page: 41 };
  it("keeps the right answer right after shuffling, and drops bad questions", () => {
    for (let i = 0; i < 40; i++) {
      const [q] = cleanQuestions([good], { from: 40, to: 50 });
      expect(q.options[q.correctIndex]).toBe("c");
      expect(q.page).toBe(41);
    }
    const bad = [{ ...good, options: ["a", "b", "c"] }, { ...good, prompt: "A?", options: ["a", "a", "b", "c"] }, { ...good, prompt: "B?", correctIndex: 4 }, { ...good, prompt: "C?", options: ["a", "b", "c", "All of the above"] }, null];
    expect(cleanQuestions(bad, { from: 1, to: 2 })).toEqual([]);
    expect(cleanQuestions([good, good], { from: 1, to: 2 })).toHaveLength(1);
  });
  it("limits cards to ten points", () => {
    expect(cleanConcepts({ title: "T", points: Array(14).fill("p") })?.points).toHaveLength(10);
    expect(cleanConcepts({ points: [] })).toBeNull();
  });
  it("trims pages evenly instead of dropping the last ones", () => {
    const text = fitPages([{ page: 1, text: "a".repeat(9000) }, { page: 2, text: "b".repeat(9000) }], 9000);
    expect(text.length).toBeLessThan(9100);
    expect(text).toContain("[Page 2]\nbbb");
  });
  it("reads JSON wrapped in a code fence", () => expect(parseJson('```json\n{"a":1}\n```')).toEqual({ a: 1 }));
  it("converts Gemini boxes and flags unreadable text", () => {
    const els = elementsFromGemini({ elements: [
      { type: "heading", text: "H", level: 9, box_2d: [100, 200, 150, 800] },
      { type: "table", rows: [["Y", "R"], ["2024"]], text: "" },
      { type: "paragraph", text: "Rate was [illegible]%." },
      { type: "nonsense", text: "kept" }, { type: "paragraph", text: " " },
    ] }, 4);
    expect(els).toHaveLength(4);
    expect(els[0]).toMatchObject({ level: 3, bbox: [0.2, 0.1, 0.8, 0.15] });
    expect(els[1].rows).toEqual([["Y", "R"], ["2024", ""]]);
    expect(els[2].uncertain).toBe(true);
    expect(els[3].type).toBe("paragraph");
    expect(() => elementsFromGemini("no", 1)).toThrow();
  });
  it("basic practice marks the right answer", () => {
    const text = "The central bank lowered reserve requirements during winter. Commercial lenders responded cautiously because demand remained weak. Households preferred holding currency instead.";
    generateFallbackQuiz([text], 5).forEach((q) => {
      const original = q.explanation.match(/"(.*)"/)![1];
      const blanked = q.prompt.match(/"([\s\S]*)"/)![1];
      expect(original).toContain(q.options[q.correctIndex]);
      expect(blanked).not.toBe(original);
    });
  });
});
