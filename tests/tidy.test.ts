import { describe, expect, it } from "vitest";
import { Improver, PageError, type ImproverSource } from "@/lib/document/improver";
import type { DocElement } from "@/lib/document/model";
import { applyTidy, cleanTidy, joinText, tidyLines } from "@/lib/document/tidy";

const el = (id: string, type: DocElement["type"], text: string, extra = {}): DocElement => ({ id, type, text, ...extra });
const page = (elements: DocElement[], scanned = false) => ({ page: 1, scanned, elements });
const words = (e: DocElement[]) => e.map((x) => x.text);

describe("tidying a page", () => {
  const els = [el("a", "paragraph", "The Reserve"), el("b", "paragraph", "Banks lend money and re-"), el("c", "furniture", "Page 9"), el("d", "paragraph", "lend it to others."), el("t", "table", "", { rows: [["x"]] })];
  it("joins neighbours, sets types and keeps everything else", () => {
    const out = applyTidy(page(els), [{ ids: ["1"], type: "heading", level: 1 }, { ids: ["2", "4"], type: "paragraph" }]);
    expect(words(out)).toEqual(["The Reserve", "Banks lend money and relend it to others.", "Page 9", ""]);
    expect(out[0]).toMatchObject({ id: "a", type: "heading", level: 1 });
    expect(out[3].rows).toEqual([["x"]]);
  });
  it("ignores anything that would lose or move text", () => {
    const long = el("l", "paragraph", "word ".repeat(60));
    const src = [els[0], long, els[1], els[4]];
    const out = applyTidy(page(src), [{ ids: ["1", "3"], type: "paragraph" }, { ids: ["2"], type: "furniture" }, { ids: ["4"], type: "paragraph" }, { ids: ["99"], type: "paragraph" }, { ids: ["2"], type: "table" }]);
    expect(out.map((e) => [e.type, e.text])).toEqual(src.map((e) => [e.type, e.text]));
  });
  it("accepts scanning fixes, but never a changed number or a rewrite", () => {
    const scan = [el("a", "paragraph", "The rnoney supp1y grew by 4.5 percent in 2024.", { uncertain: false })];
    const fix = (text: string, scanned = true) => applyTidy(page([el("a", "paragraph", "The rnoney supply grew by 4.5 percent in 2024.")], scanned), [{ ids: ["1"], type: "paragraph", text }])[0];
    expect(fix("The money supply grew by 4.5 percent in 2024.").text).toBe("The money supply grew by 4.5 percent in 2024.");
    expect(fix("The money supply grew by 4.6 percent in 2024.")).toMatchObject({ text: "The rnoney supply grew by 4.5 percent in 2024.", uncertain: true });
    expect(fix("Money growth was strong, at 4.5 percent in 2024.").text).toContain("rnoney");
    expect(fix("The money supply grew by 4.5 percent in 2024.", false).text).toContain("rnoney"); // printed text is trusted
    expect(applyTidy(page(scan, true), []).length).toBe(1);
  });
  it("reads answers and shows AI numbered lines", () => {
    expect(tidyLines(page(els, true))).toBe("# Page 1 (scanned)\n1 paragraph: The Reserve\n2 paragraph: Banks lend money and re-\n3 furniture: Page 9\n4 paragraph: lend it to others.\n5 table (keep)");
    expect(cleanTidy({ pages: [{ page: 1, changes: [{ lines: [1, "2"], type: "paragraph" }, { type: "x" }] }, { page: 7, changes: [] }] }, [1, 2])).toEqual({ 1: [{ ids: ["1", "2"], type: "paragraph" }], 2: [] });
    expect(() => cleanTidy({}, [1])).toThrow();
    expect(joinText(["well-", "Known", "x"])).toBe("well- Known x");
  });
});

describe("working through a book", () => {
  function setup(pageCount: number, fail: (batch: number[], call: number) => string | null = () => null, method: "ebook" | "gemini" = "ebook") {
    const calls: number[][] = [];
    const source: ImproverSource = {
      pageCount, finished: async () => new Set([2]), readStandard: async (n) => (n === 4 ? 0 : 1000),
      improve: async (batch) => {
        calls.push(batch);
        await new Promise((r) => setTimeout(r, 2));
        const code = fail(batch, calls.length);
        if (code) throw new PageError("Busy", code);
      },
    };
    return { w: new Improver(source, method), calls };
  }
  const until = async (test: () => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (!test() && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
    expect(test()).toBe(true);
  };
  it("asks for each Gemini page once, though two go side by side", async () => {
    const { w, calls } = setup(9, () => null, "gemini");
    w.start(1);
    await until(() => w.getSnapshot().ready === 9);
    w.stop();
    expect(calls.flat().sort()).toEqual([1, 3, 4, 5, 6, 7, 8, 9]);
  });
  it("covers a 60 page book in about 12 requests, starting at your page", async () => {
    const { w, calls } = setup(60);
    w.start(11);
    await until(() => w.getSnapshot().ready === 60);
    expect(calls[0]).toEqual([11, 12, 13, 14, 15]);
    expect(calls.length).toBeLessThanOrEqual(13);
    expect(calls.flat()).toHaveLength(58); // one was saved earlier, one is blank
    expect(w.getSnapshot()).toMatchObject({ total: 60, read: 60, problem: null });
    w.stop();
  });
  it("passes over a page Gemini refuses, without making the others wait", async () => {
    const { w, calls } = setup(6, (b) => (b[0] === 3 ? "blocked" : null), "gemini");
    w.start(1);
    await until(() => w.getSnapshot().ready === 5);
    expect(w.getSnapshot()).toMatchObject({ total: 5, refused: [3], problem: null });
    expect(calls.filter((c) => c[0] === 3)).toHaveLength(1);
    w.stop();
  });
  it("stays ten pages ahead in a long book, and follows you", async () => {
    const { w, calls } = setup(400);
    w.start(1);
    await until(() => w.getSnapshot().ready === 11);
    expect(Math.max(...calls.flat())).toBe(11);
    w.setPage(200);
    await until(() => w.getSnapshot().ready === 11);
    expect(calls.flat().filter((n) => n > 11)).toEqual(Array.from({ length: 11 }, (_, i) => 200 + i));
    w.stop();
  });
  it("waits when AI is busy, then carries on", async () => {
    const { w, calls } = setup(10, (_, call) => (call === 1 ? "failed" : null));
    w.start(1);
    await until(() => !!w.getSnapshot().problem);
    expect(w.getSnapshot().problem!.retryAt).toBeGreaterThan(Date.now() + 10_000);
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toHaveLength(1);
    w.retry();
    await until(() => w.getSnapshot().ready === 10);
    w.stop();
  });
  it("stops for the day at the daily limit", async () => {
    const { w, calls } = setup(10, () => "daily_limit", "gemini");
    w.start(1);
    await until(() => w.getSnapshot().problem?.retryAt === null);
    w.setPage(5);
    await new Promise((r) => setTimeout(r, 40));
    expect(calls.length).toBeLessThanOrEqual(2);
    w.stop();
  });
});
