import { describe, expect, it } from "vitest";
import { cleanFilled, cleanPaper } from "@/lib/ai/paper";
import { chunkPaper, hasSeveralAnswers, matchAnswer, mentionsAnswers, paperKind, readCleanPaper, toItems } from "@/lib/quiz/paper";

const cities = ["Paris", "Rome", "A dog", "Berlin"];
describe("matching printed answers", () => {
  it.each([["B", 1], ["(b)", 1], ["b.", 1], ["B) Rome", 1], ["Option D", 3], ["2", 1], ["rome", 1], ["A dog", 2], ["A Paris", 0], ["It is Berlin", 3], ["Madrid", null], ["E", null], [null, null]])("%s", (said, i) => expect(matchAnswer(said, cities)).toBe(i));
  it("spots several answers", () => {
    expect(["A, C", "A and B", "(a) & (d)"].every(hasSeveralAnswers)).toBe(true);
    expect(["A", "A dog", "Rome and Paris"].some(hasSeveralAnswers)).toBe(false);
  });
});

describe("reading papers without AI", () => {
  const plain = "Practice paper\n1. First question here?\nA) one\nB) two\nC) three\n2. Second question,\nover two lines?\n(a) x (b) y (c) z (d) w (e) v";
  it("questions and options, of any count", () => {
    const { items } = toItems(readCleanPaper(plain)!);
    expect(items.map((q) => q.options.length)).toEqual([3, 5]);
    expect(items[1].prompt).toBe("Second question, over two lines?");
    expect(paperKind(items)).toEqual({ total: 2, options: 2, answers: 0, explanations: 0 });
  });
  it("answers and explanations after each question", () => {
    const { items } = toItems(readCleanPaper("1. Why is it so?\nA. yes\nB. no Answer: B\nExplanation: They move in opposite directions because\nof this.\n2. And this?\nA. up\nB. down\nAns. (a) It rises.")!);
    expect(items.map((q) => q.correctIndex)).toEqual([1, 0]);
    expect(items.map((q) => q.explanation)).toEqual(["They move in opposite directions because of this.", "It rises."]);
  });
  it("a key at the end, in a row or a list", () => {
    expect(toItems(readCleanPaper(`${plain}\nAnswer Key\n1. C 2. E`)!).items.map((q) => q.correctIndex)).toEqual([2, 4]);
    const listed = toItems(readCleanPaper(`${plain}\nAnswers\n1. C - It is the third\nof them.\n2. (b) Second.`)!).items;
    expect(listed.map((q) => [q.correctIndex, q.explanation])).toEqual([[2, "It is the third of them."], [1, "Second."]]);
  });
  it("leaves anything doubtful to AI", () => {
    expect(readCleanPaper("1. Explain bonds.\n2. Define yield.")).toBeNull();
    expect(readCleanPaper(`${plain}\nAnswer Key\n1. C`)).toBeNull(); // half a key
    expect(readCleanPaper(`${plain}\nDirections (Q3 to Q5): choose one`)).toBeNull();
    expect(readCleanPaper(`Read the following passage.\n${plain}`)).toBeNull();
    expect(readCleanPaper("1. Which are right?\n1. this\n2. that\nA) one\nB) both\n3. Next?\nA) x\nB) y")).toBeNull();
    expect(readCleanPaper("A chapter about banks.\nIt has no questions.")).toBeNull();
  });
  it("cuts between questions and loses nothing", () => {
    const long = Array.from({ length: 40 }, (_, i) => `${i + 1}. Question ${i + 1}?\nA) one\nB) two`).join("\n");
    const parts = chunkPaper(long, 300);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => /^\d+\. Question/.test(p) && p.length <= 300)).toBe(true);
    expect(parts.join("\n")).toBe(long);
    expect(chunkPaper("x".repeat(1000), 300).join("")).toHaveLength(1000);
  });
  it("knows when a file prints answers", () => {
    expect(mentionsAnswers(plain)).toBe(false);
    expect(mentionsAnswers("1. B\n2. C\n3. A")).toBe(true);
  });
});

describe("AI answers", () => {
  it("reads questions, passages and a separate key", () => {
    const paper = cleanPaper({ questions: [{ number: "Q1", prompt: "Why?", options: ["A) one", "B) two"], passage: "P1" }, { prompt: "" }], passages: { P1: "A case." }, key: [{ number: 1, answer: "B" }] });
    expect(toItems(paper).items).toEqual([{ id: "q1", prompt: "Why?", passage: "A case.", options: ["one", "two"], correctIndex: 1, answerText: null, explanation: null }]);
    expect(() => cleanPaper({})).toThrow();
  });
  it("fills gaps without changing what was printed", () => {
    const asked = [
      { id: "a", prompt: "?", options: ["x", "y"], answer: null }, { id: "b", prompt: "?", options: ["x", "y"], answer: "A" },
      { id: "c", prompt: "?", options: [], answer: "42" }, { id: "d", prompt: "?", options: [], answer: null }, { id: "e", prompt: "?", options: ["x", "y"], answer: null },
    ];
    const out = cleanFilled({ items: [{ id: "a", answer: "B", unsure: true }, { id: "b", answer: "B", explanation: "e" }, { id: "c", answer: "7", wrong: ["7", "42", "9"] }, { id: "d", answer: "True", wrong: ["False"] }, { id: "e", answer: "Z" }] }, asked);
    expect(out.map((x) => [x.id, x.options[x.correctIndex]])).toEqual([["a", "y"], ["b", "x"], ["c", "42"], ["d", "True"]]);
    expect(out[0].unsure).toBe(true);
    expect([...out[2].options].sort()).toEqual(["42", "7", "9"]);
  });
  it("drops questions with several right answers", () => expect(toItems({ questions: [{ number: 1, prompt: "Pick two", options: ["a1", "b1", "c1"], answer: "A, C", explanation: null }], key: [] })).toMatchObject({ items: [], several: 1 }));
});
