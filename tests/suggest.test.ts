import { describe, expect, it } from "vitest";
import { age, cleanTopics, mixResults, needsTopics, planRows, readBox, roughTopics, seconds, spread, views, type BookTopics, type FoundVideo } from "@/lib/suggest";

const t = (name: string) => ({ name, query: `${name} explained` });
const book = (topics: string[], more: string[] = []): BookTopics => ({ topics: topics.map(t), more: more.map(t), pages: 50, at: "2026-12-26T00:00:00Z" });
const v = (id: string, length = 600) => ({ id, length, title: id, channel: "", views: 0, published: "" }) as FoundVideo;

describe("video suggestions", () => {
  it("tells links from words", () => {
    expect(readBox("https://youtu.be/dQw4w9WgXcQ")).toEqual({ link: true });
    expect(readBox("https://vimeo.com/1")).toEqual({ wrong: true });
    expect(readBox("youtube.com/@channel")).toEqual({ wrong: true });
    for (const q of ["derivatives", "bond duration", "what is WACC?", "S&P 500", "node.js", "youtube.com seo"]) expect(readBox(q)).toEqual({ search: q });
    expect(readBox("  ")).toBeNull();
  });
  it("fills the rows without repeating a topic, books taking turns", () => {
    const rows = planRows(["a", "b"], { a: book(["WACC", "Beta", "CAPM"], ["LBO"]), b: book(["Duration", "wacc", "Convexity"], ["Swaps"]) }, []);
    expect(rows.learning.map((x) => x.name)).toEqual(["WACC", "Beta"]);
    expect(rows.books.map((x) => x.name)).toEqual(["Duration", "CAPM", "Convexity"]);
    expect(rows.explore.map((x) => x.name)).toEqual(["LBO", "Swaps"]);
    expect(planRows(["a"], { a: book(["WACC"]) }, [t("Money multiplier")]).learning.map((x) => x.name)).toEqual(["Money multiplier"]);
    expect(planRows([], {}, []).books).toEqual([]);
  });
  it("mixes results across topics and leaves out ones already seen", () => {
    expect(mixResults([[v("a1"), v("a2")], [v("b1"), v("a1"), v("b2")]], 4, new Set(["b1"])).map((x) => x.id)).toEqual(["a1", "a2", "b2"]);
  });
  it("falls back to the book's headings", () => {
    expect(roughTopics("fixed_income-notes", ["Contents", "Chapter 3: Duration and Convexity", "2.1 Yield curves", "Introduction", "Exercises"]).map((x) => x.name)).toEqual(["Duration and Convexity", "Yield curves", "fixed income notes"]);
    expect(cleanTopics([{ name: "A" }, { name: "Beta" }, { name: "beta", query: "x" }, null, { query: "x" }], 5)).toEqual([{ name: "Beta", query: "Beta" }]);
  });
  it("knows when to look at a book again, and which pages", () => {
    const now = Date.parse("2026-12-28T00:00:00Z");
    expect([needsTopics(undefined, now), needsTopics(book([]), now), needsTopics({ ...book([]), rough: true }, now), needsTopics({ ...book([]), pages: 1 }, now)]).toEqual([true, false, true, true]);
    expect(spread(Array.from({ length: 100 }, (_, i) => i + 1), 5)).toEqual([1, 26, 51, 75, 100]);
  });
  it("reads YouTube's numbers", () => {
    expect([seconds("PT15M24S"), seconds("PT1H2M"), seconds("P1DT1S"), seconds("P0D")]).toEqual([924, 3720, 86401, 0]);
    expect([views(10_400_000), views(1), views(532)]).toEqual(["10.4M views", "1 view", "532 views"]);
    expect(age("2023-12-01T00:00:00Z", Date.parse("2026-12-26T00:00:00Z"))).toBe("3 years ago");
  });
});
