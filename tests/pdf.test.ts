import { readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import { beforeAll, describe, expect, it } from "vitest";
import { readPdfOutline, readPdfPage } from "@/lib/document/pdf";
import type { DocElement } from "@/lib/document/model";

let pdf: PDFDocumentProxy;
const page = async (n: number) => (await readPdfPage(pdf, n)).elements;
const body = (els: DocElement[]) => els.filter((e) => e.type !== "furniture");

beforeAll(async () => {
  pdf = (await pdfjs.getDocument({ data: new Uint8Array(readFileSync("tests/fixtures/book.pdf")), verbosity: 0 }).promise) as unknown as PDFDocumentProxy;
});

describe("PDF structure", () => {
  it("finds headings, equations, charts and captions, and links them", async () => {
    const els = await page(1);
    if (process.env.SHOW) console.log(JSON.stringify([els, await page(2), await page(3)], null, 1));
    expect(els.find((e) => e.text === "3 Money Multiplier")).toMatchObject({ type: "heading", level: 1 });
    expect(els.find((e) => e.text === "3.1 Reserve ratio")?.type).toBe("heading");
    expect(els.find((e) => e.type === "equation")?.text).toBe("m = (1+c)/(r+c)");
    const figure = els.find((e) => e.type === "figure")!;
    const caption = els.find((e) => e.type === "caption")!;
    expect(caption.text).toMatch(/^Figure 3.2/);
    expect(caption.linkedId).toBe(figure.id);
    expect(els.find((e) => e.text.includes("Figure 3.2 illustrates"))?.refs).toEqual([figure.id]);
  });
  it("keeps headers and page numbers out of the narration", async () => {
    const furniture = (await page(1)).filter((e) => e.type === "furniture").map((e) => e.text).join(" ");
    expect(furniture).toContain("Banking and Money");
    expect(body(await page(1)).some((e) => /Banking and Money/.test(e.text))).toBe(false);
  });
  it("reads two columns one after the other", async () => {
    const text = body(await page(2)).map((e) => e.text).join("\n");
    expect(text.indexOf("LEFTSTART")).toBeLessThan(text.indexOf("Deposits come first"));
    expect(text.indexOf("Deposits come first")).toBeLessThan(text.indexOf("RIGHTSTART"));
    expect(text.trim().endsWith("RIGHTEND.")).toBe(true);
    expect(text).toContain("the share of deposits a bank must hold back, and on the currency ratio");
  });
  it("keeps tables as rows and columns", async () => {
    const els = await page(3);
    const table = els.find((e) => e.type === "table")!;
    expect(table.rows).toEqual([["Year", "Revenue", "EBITDA"], ["2024", "100 Cr", "20 Cr"], ["2025", "120 Cr", "27 Cr"], ["2026", "145 Cr", "34 Cr"]]);
    expect(table.hasHeader).toBe(true);
    expect(els.filter((e) => e.type === "list_item")).toHaveLength(3);
  });
  it("loses no words", async () => {
    for (let n = 1; n <= 3; n++) {
      const raw = (await (await pdf.getPage(n)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ").split(/\s+/).filter(Boolean).sort();
      const got = (await page(n)).map((e) => (e.rows ? e.rows.flat().join(" ") : e.text)).join(" ").split(/\s+/).filter(Boolean).sort();
      expect(got).toEqual(raw);
    }
  });
  it("reads the outline", async () => {
    expect(await readPdfOutline(pdf)).toEqual([{ title: "Money Multiplier", page: 1, level: 1 }, { title: "Two columns", page: 2, level: 2 }]);
  });
  it("recognises a scan", async () => {
    const scan = (await pdfjs.getDocument({ data: new Uint8Array(readFileSync("tests/fixtures/scan.pdf")), verbosity: 0 }).promise) as unknown as PDFDocumentProxy;
    expect((await readPdfPage(scan, 1)).charCount).toBe(0);
  });
});
