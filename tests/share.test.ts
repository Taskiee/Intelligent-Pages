import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { pagesPdf } from "@/lib/share/files";
import { whatsappUrl } from "@/lib/share/links";
import { quizHtml } from "@/lib/share/quiz";

const q = (id: string, correctIndex: number, extra = {}) => ({ id, prompt: `Is ${id} < 5?`, options: ["One", "Two", "Three", "Four"], correctIndex, explanation: `Because ${id}.`, kind: "reasoning" as const, ...extra });
const quiz = { questions: [q("q1", 0, { passage: "Read this" }), q("q2", 1, { passage: "Read this" }), q("q3", 2)], answers: { q1: 0, q2: 3 } };

describe("sharing", () => {
  it("never gives answers away in a questions-only quiz", () => {
    const html = quizHtml(quiz, "questions");
    expect(html).not.toMatch(/strong|answer|Because|Score/i);
    expect(html).toContain("Is q1 &lt; 5?");
    expect(html.match(/Read this/g)).toHaveLength(1);
  });
  it("shows the attempt and the right answers", () => {
    const html = quizHtml(quiz, "mine");
    expect(html).toContain("Score: 1 of 3");
    expect(html).toContain("My answer: A, right.");
    expect(html).toContain("My answer: D, wrong. Right answer: B.");
    expect(html).toContain("Not answered. Right answer: C.");
    expect(quizHtml(quiz, "answers")).not.toMatch(/My answer|Score/);
  });
  it("puts the whole link in the message", () => {
    const url = "https://x.supabase.co/object/sign/books/a.pdf?token=a.b-c_d&download=My%20notes%20%26%20more.pdf";
    const text = new URL(whatsappUrl({ id: "1", title: "My notes.pdf", url, until: "" })).searchParams.get("text")!;
    expect(text.split("\n").slice(0, 2)).toEqual(["*My notes*", url]);
  });
  it("merges only the chosen pages", async () => {
    const out = await pagesPdf(new Blob([readFileSync("tests/fixtures/book.pdf")]), [2, 5, 9]);
    expect((await PDFDocument.load(await out.arrayBuffer())).getPageCount()).toBe(3);
  });
});
