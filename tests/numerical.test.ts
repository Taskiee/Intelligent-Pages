import { describe, expect, it } from "vitest";
import type { Rect, TextFragment } from "@/lib/document/pdfStructure";
import { cleanNumericals, usesGiven } from "@/lib/ai/numerical";
import { cleanFilled } from "@/lib/ai/paper";
import { cleanQuestions, type QuizQuestion } from "@/lib/ai/quiz";
import { toQuestions } from "@/lib/quiz/importPaper";
import { questionPictures, readLayoutPaper } from "@/lib/quiz/layoutPaper";
import { toItems } from "@/lib/quiz/paper";
import { layoutPage } from "@/lib/quiz/paperLayout";
import { clock, countIn, isTyped, markTyped, pickQuestions, suggestedMinutes } from "@/lib/quiz/setup";
import { playFile, readPlayFile } from "@/lib/share/play";

/** Words on a page: x, y, text, size. */
type Word = [number, number, string, number?, boolean?];
const page = (n: number, words: Word[], vectors: Rect[] = []) => layoutPage(n, words.map(([x, y, str, size = 10, bold]): TextFragment => ({ str, x, y, w: str.length * size * 0.48, size, bold })), [], vectors, 595, 842);
const options = (y: number, all: string[], x = 60): Word[] => all.map((o, i) => [x + i * 110, y, `${"ABCD"[i]}) ${o}`]);
const read = (...pages: ReturnType<typeof page>[]) => { const p = readLayoutPaper(pages); return p && toItems(p).items; };

const questions: Word[] = [
  [60, 100, "Q1. Bond pricing", 10, true], [480, 100, "[1 mark]"], [60, 116, "A bond pays 80 a year for 3 years and 1,000 at the end."], [60, 129, "The yield is 10%. What is its price?"], ...options(150, ["890.16", "950.26", "949.24"]),
  [60, 190, "Q2. Portfolio", 10, true], [480, 190, "[1 mark]"], [60, 206, "Find the average duration of these holdings."],
  [60, 226, "Holding"], [160, 226, "Weight"], [230, 226, "Duration"], [60, 240, "Bonds"], [160, 240, "40%"], [230, 240, "6.8"], [60, 254, "Bills"], [160, 254, "60%"], [230, 254, "0.5"], ...options(276, ["3.02", "3.65", "4.28"]),
];
const solutions: Word[] = [
  [60, 100, "Part B: Answer key", 13, true], [60, 125, "1"], [90, 125, "2"], [60, 145, "B", 10, true], [90, 145, "A", 10, true],
  [60, 180, "Part C: Explanations", 13, true], [60, 205, "Q1. Bond pricing", 10, true], [420, 205, "Answer: B) 950.26", 10, true],
  [100, 225, "80"], [60, 232, "P ="], [90, 232, "+ ... = 950.26"], [96, 239, "1.10"], [60, 262, "Discount each cash flow at the yield."], [60, 277, "Excel: =PV(10%,3,-80,-1000)"],
  [60, 310, "Q2. Portfolio", 10, true], [420, 310, "Answer: A) 3.02", 10, true], [60, 326, "Weight each duration by its share."], [60, 341, "Excel: =40%*6.8+60%*0.5"],
];

describe("papers read from their layout", () => {
  const items = read(page(1, questions), page(2, solutions))!;
  it("titles, tables, options, a key in a grid and solutions in their own part", () => {
    expect(items.map((x) => [x.topic, x.options[x.correctIndex!], x.calc])).toEqual([["Bond pricing", "950.26", "=PV(10%,3,-80,-1000)"], ["Portfolio", "3.02", "=40%*6.8+60%*0.5"]]);
    expect(items[0].prompt).toBe("A bond pays 80 a year for 3 years and 1,000 at the end. The yield is 10%. What is its price?");
    expect(items[1].tables).toEqual([[["Holding", "Weight", "Duration"], ["Bonds", "40%", "6.8"], ["Bills", "60%", "0.5"]]]);
  });
  it("keeps fractions as pictures, apart from the words", () => {
    const [formula, words] = items[0].steps!;
    expect("crop" in formula && formula.crop.page).toBe(2);
    expect(words).toEqual({ text: "Discount each cash flow at the yield." });
    expect(items[0].explanation).toBe("Discount each cash flow at the yield.\nExcel: =PV(10%,3,-80,-1000)");
  });
  it("checks each answer with its formula", () => {
    const qs = toQuestions(items, new Map());
    expect(qs.map((q) => q.check)).toEqual([{ ok: true, value: "950.26" }, { ok: true, value: "3.02" }]);
    expect(toQuestions([{ ...items[0], correctIndex: 2 }], new Map())[0].check).toEqual({ ok: false, value: "950.26" });
  });
  it("reads two columns in order", () => {
    const col = (x: number, from: number): Word[] => [0, 1].flatMap((k): Word[] => [[x, 100 + k * 90, `${from + k}. What is ${from + k} times 3?`], ...["3", "6", "9"].map((o, i): Word => [x, 114 + k * 90 + i * 14, `(${"abc"[i]}) ${o}${from + k}`])]);
    expect(read(page(1, [...col(50, 1), ...col(320, 3)]))!.map((x) => x.prompt)).toEqual([1, 2, 3, 4].map((n) => `What is ${n} times 3?`));
  });
  it("takes papers where the answer is a number to type", () => {
    const got = read(page(1, [[60, 100, "1. Find 12.5% of 640."], [60, 130, "2. Find 9% of 500."], [60, 170, "Answer Key", 12, true], [60, 190, "1) 80"], [60, 205, "2) 45"]]))!;
    expect(got.map((x) => [x.answerText, x.explanation])).toEqual([["80", null], ["45", null]]);
    const qs = toQuestions(got, new Map(), true);
    expect(qs.map((q) => isTyped({}, q))).toEqual([true, true]);
  });
  it("raised numbers stay raised", () => expect(read(page(1, [[60, 100, "1. Find the area in m"], [160, 96, "2", 6], ...options(120, ["1", "2"]), [60, 150, "2. Next one here?"], ...options(170, ["3", "4"])]))![0].prompt).toBe("Find the area in m²"));
  it("leaves doubtful papers to AI, but keeps the look of formulas", () => {
    const odd = page(1, [[60, 100, "1. Simplify"], [110, 93, "x + 1"], [115, 107, "2"], [60, 150, "2. Explain why bonds fall."]]);
    expect(readLayoutPaper([odd])).toBeNull();
    expect([...questionPictures([odd]).keys()]).toEqual([1]);
  });
});

describe("numerical questions from a book", () => {
  const good = { topic: "Price", prompt: "A bond pays a coupon of 80 for 3 years and 1,000 at the end. The yield is 10%. Find its price.", calc: "=PV(10%,3,-80,-1000)", unit: "INR", decimals: 2, wrong: [{ calc: "=PV(5%,3,-80,-1000)", why: "halves the yield" }, { calc: "=PV(10%,3,-80,0)", why: "forgets the face value" }, { calc: "nonsense(" }], why: "Discount.", page: 7 };
  it("works every option out itself", () => {
    const [q] = cleanNumericals([good], { from: 1, to: 9 }, () => 0.5);
    expect(q.options[q.correctIndex]).toBe("INR 950.26");
    expect([...q.options].sort()).toEqual(["INR 1,081.70", "INR 198.95", "INR 950.26"]);
    expect(q.explanation).toContain("INR 198.95: forgets the face value");
  });
  it("drops questions whose numbers don't add up", () => {
    const none = (change: object) => expect(cleanNumericals([{ ...good, ...change }], { from: 1, to: 9 })).toEqual([]);
    none({ calc: "=PV(12%,3,-80,-1000)" }); // 12% isn't in the question
    none({ calc: "=PV(" });
    none({ wrong: [good.wrong[0]] });
  });
  it("knows which numbers were given", () => {
    expect([usesGiven("=10*10^7*2%", "INR 10 crore at 2%"), usesGiven("=10*1e7", "INR 10 crore"), usesGiven("=5*0.0075", "duration 5, up 75 bps"), usesGiven("=1.08^3", "8% for 3 years"), usesGiven("=7*3", "8% for 3 years")]).toEqual([true, true, true, true, false]);
  });
  it("trusts arithmetic over AI's pick", () => {
    const [f] = cleanFilled({ items: [{ id: "a", answer: "A", calc: "=PV(10%,3,-80,-1000)" }] }, [{ id: "a", prompt: "?", options: ["890.16", "950.26"], answer: null }]);
    expect(f.correctIndex).toBe(1);
  });
});

describe("a reader's own prompt", () => {
  it("finds how many questions it asks for", () => expect(["Make 15 MCQs on duration", "Create 10 very tough case based questions", "Give 12 questions", "CFA level 1 questions", "Chapter 3 questions please", "hard ones", "From pages 4 to 9 questions on yield"].map(countIn)).toEqual([15, 10, 12, null, null, null, null]));
  const one = (options: string[], extra = {}) => cleanQuestions([{ prompt: "?", options, correctIndex: 1, explanation: "", ...extra }], { from: 1, to: 2 }, () => 0, true);
  it("allows other kinds of options, and keeps the order when it matters", () => {
    expect(one(["True", "False"])[0]).toMatchObject({ options: ["True", "False"], correctIndex: 1 });
    expect(one(["Price falls", "Yield rises", "Both A and B", "None of the above"])[0]).toMatchObject({ options: ["Price falls", "Yield rises", "Both A and B", "None of the above"], correctIndex: 1 });
    expect(one(["a", "b", "c"], { passage: "A case." })[0]).toMatchObject({ passage: "A case." });
    const [q] = one(["w", "x", "y", "z", "v"]);
    expect([q.options[q.correctIndex], q.options.length]).toEqual(["x", 5]);
    expect(one(["only"])).toEqual([]);
  });
  it("changes nothing without one", () => expect(cleanQuestions([{ prompt: "?", options: ["True", "False"], correctIndex: 1 }], { from: 1, to: 2 })).toEqual([]));
});

describe("setting up a quiz", () => {
  const q = { id: "a", prompt: "?", options: ["98.24", "98.20", "98.28"], correctIndex: 0, explanation: "", kind: "reasoning" } as QuizQuestion;
  it("time, clock and choice of questions", () => {
    expect([suggestedMinutes(15, true), suggestedMinutes(15, false), suggestedMinutes(200, true)]).toEqual([30, 15, 180]);
    expect([clock(1800), clock(59.2), clock(3725), clock(-3)]).toEqual(["30:00", "1:00", "1:02:05", "0:00"]);
    expect(pickQuestions([1, 2, 3, 4], 2, false)).toEqual([1, 2]);
    expect(new Set(pickQuestions([1, 2, 3, 4], 4, true)).size).toBe(4);
  });
  it("marks typed answers", () => expect([markTyped(q, "98.24"), markTyped(q, "98.2"), isTyped({ entry: "type" }, q), isTyped({}, q), isTyped({ entry: "type" }, { ...q, options: ["Buy", "Sell"] })]).toEqual([0, -1, true, false, false]));
  it("shares tables and formula pictures, and nothing unsafe", () => {
    const file = playFile("T", "S", [{ ...q, tables: [["a", "b"], ["1", "2"]].map((r) => [r]) , figures: ["f"], steps: [{ pic: "s" }, { text: "So." }] } as unknown as QuizQuestion], { f: "data:image/webp;base64,AAAA", s: "javascript:alert(1)" });
    const got = readPlayFile(JSON.parse(JSON.stringify(file)))!;
    expect(got.pics).toEqual({ f: "data:image/webp;base64,AAAA" });
    expect(got.questions[0]).toMatchObject({ figures: ["f"], steps: [{ text: "So." }] });
  });
});
