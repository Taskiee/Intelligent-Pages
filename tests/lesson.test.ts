import { describe, expect, it } from "vitest";
import { bestPages, canStudy, cleanLesson, cleanParts, leftToEarn, played, toSeconds } from "@/lib/lesson";

const q = (n: number) => ({ prompt: `Q${n}`, options: ["a", "b", "c", "d"], correctIndex: 1, explanation: "e" });
describe("video lessons", () => {
  it("reads times and drops bad moments", () => {
    expect([toSeconds("1:15"), toSeconds("1:01:15"), toSeconds(75), toSeconds("75"), toSeconds("soon"), toSeconds(-1), toSeconds("1:2:3:4")]).toEqual([75, 3675, 75, 75, null, null, null]);
    expect(cleanParts([{ t: "2:00", title: "Formula" }, { t: "0:05", title: "What it is" }, { t: "0:09", title: "Same place" }, { t: "50:00", title: "Past the end" }, { t: "1:00" }], 300)).toEqual([{ t: 5, title: "What it is" }, { t: 120, title: "Formula" }]);
  });
  it("needs at least three good questions", () => {
    const made = cleanLesson({ questions: [1, 2, 3, 4, 5, 6].map(q), moments: null, terms: [{ name: "Duration" }] }, 300);
    expect(made.questions).toHaveLength(5);
    expect(made.questions.every((x) => x.options[x.correctIndex] === "b")).toBe(true);
    expect(() => cleanLesson({ questions: [q(1), q(1), { ...q(2), options: ["a"] }] }, 300)).toThrow();
    expect([canStudy(60), canStudy(300), canStudy(6000)]).toEqual([false, true, false]);
  });
  it("pays for watching, not for skipping to the end", () => {
    expect([played(10, 11, 1), played(10, 12, 1), played(10, 280, 1), played(50, 20, 1)]).toEqual([1, 2, 0, 0]);
    expect([leftToEarn(0, 300), leftToEarn(200, 300), leftToEarn(240, 300), leftToEarn(300, 300)]).toEqual([240, 40, 0, 0]);
  });
  it("finds the pages that cover most of the lesson", () => {
    const rows = [{ book_id: "a", page_number: 3, content: "Duration measures price risk. Convexity adds to duration." }, { book_id: "a", page_number: 3, content: "Duration measures price risk. Convexity adds to duration." }, { book_id: "a", page_number: 9, content: "Duration again" }, { book_id: "a", page_number: 1, content: "The duration of the exam" }, { book_id: "b", page_number: 2, content: "nothing" }];
    const hits = bestPages(rows, ["Duration", "Convexity"]);
    expect(hits.map((h) => [h.bookId, h.page])).toEqual([["a", 3], ["a", 1]]);
    expect(hits[0].text).toMatch(/^Duration measures/);
  });
});
