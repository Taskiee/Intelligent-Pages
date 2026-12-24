import { describe, expect, it } from "vitest";
import { percentRead, titleFromFile } from "@/lib/progress";

describe("progress", () => {
  it.each([[42, 320, 13], [118, 280, 42], [6, 35, 17], [24, 250, 10], [1, 250, 0], [2, 900, 1], [899, 900, 99], [900, 900, 100], [1, 1, 100]])("page %i of %i is %i%%", (page, total, pct) => expect(percentRead(page, total)).toBe(pct));
  it("makes readable titles", () => {
    expect(titleFromFile("company_sale (pre-read_case2.pdf")).toBe("company sale pre-read case2");
    expect(titleFromFile("Report (final).docx")).toBe("Report (final)");
    expect(titleFromFile("company sale pre-read case2).pdf")).toBe("company sale pre-read case2");
  });
});
