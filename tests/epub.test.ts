import { describe, expect, it } from "vitest";
import type { DocElement } from "@/lib/document/model";
import { epubFiles, flowPages, splitChapters, xml } from "@/lib/export/epub";

const el = (id: string, type: DocElement["type"], text: string, extra = {}): DocElement => ({ id, type, text, ...extra });
const pages = [
  { page: 1, elements: [el("a", "heading", "One", { level: 1 }), el("b", "paragraph", "A bank lends to"), el("n", "footnote", "1 See later."), el("f", "furniture", "1")] },
  { page: 2, elements: [el("a", "paragraph", "many people & firms <5%."), el("t", "table", "", { rows: [["Year", "Rate"], ["2024", "6.5"]], hasHeader: true })] },
  { page: 3, elements: [el("a", "heading", "Two", { level: 1 }), el("b", "heading", "Part", { level: 2 }), el("g", "figure", "", { bbox: [0, 0, 1, 1] })] },
];
describe("EPUB", () => {
  it("joins a paragraph cut by a page turn and drops page numbers", () => {
    const flow = flowPages(pages);
    expect(flow.map((p) => p.text)).toEqual(["One", "A bank lends to many people & firms <5%.", "1 See later.", "", "Two", "Part", ""]);
    expect(flow[1].starts).toEqual([2]);
  });
  it("finds chapters from headings, or from the file's contents list", () => {
    const flow = flowPages(pages);
    expect(splitChapters(flow, [], "Book").map((c) => [c.title, c.sections.length])).toEqual([["One", 0], ["Two", 1]]);
    expect(splitChapters(flow, [{ title: "Start", page: 1, level: 1 }, { title: "Later", page: 3, level: 1 }], "Book").map((c) => c.title)).toEqual(["Start", "Later"]);
    expect(splitChapters(flowPages([{ page: 1, elements: [el("a", "paragraph", "x")] }]), [], "Book")).toMatchObject([{ title: "Book" }]);
  });
  it("writes safe markup with every page marked once", () => {
    const files = epubFiles({ title: "A & B", id: "x" }, pages, [], new Map([["3:g", { name: "p.jpg", data: "", base64: true }]]));
    const all = files.filter((f) => /xhtml$/.test(f.path)).map((f) => f.data).join("");
    expect(all).toContain("firms &lt;5%");
    expect(all).toContain("<th>Year</th>");
    expect(all).toContain('src="images/p.jpg"');
    for (const n of [1, 2, 3]) expect(all.split(`id="page-${n}"`)).toHaveLength(2);
    expect(xml("a\u0001b")).toBe("ab");
  });
});
