import type { DocElement, ElementType } from "@/lib/document/model";
import { isElementType, linkElements } from "@/lib/document/model";

/** Turns Gemini's page transcription into document elements, rejecting anything malformed. */
export function elementsFromGemini(raw: unknown, pageNumber: number): DocElement[] {
  const list = Array.isArray(raw) ? raw : (raw as { elements?: unknown })?.elements;
  if (!Array.isArray(list)) throw new Error("answer didn't match the format");
  const out: DocElement[] = [];
  list.forEach((r: Record<string, unknown>) => {
    const type: ElementType = isElementType(r?.type) ? r.type : "paragraph";
    const text = typeof r?.text === "string" ? r.text.trim() : "";
    const rows = Array.isArray(r?.rows) ? r.rows.filter(Array.isArray).map((row) => (row as unknown[]).map((c) => String(c ?? "").trim())) : [];
    if (type === "table" ? !rows.length && !text : type !== "figure" && !text) return;
    const box = Array.isArray(r?.box_2d) && r.box_2d.length === 4 ? r.box_2d.map(Number) : null;
    const el: DocElement = { id: `p${pageNumber}_g${out.length + 1}`, type: type === "table" && !rows.length ? "paragraph" : type, text };
    if (box && box.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000) && box[2] > box[0] && box[3] > box[1])
      el.bbox = [box[1] / 1000, box[0] / 1000, box[3] / 1000, box[2] / 1000]; // Gemini gives top, left, bottom, right
    if (type === "heading") el.level = Math.min(3, Math.max(1, Number(r?.level) || 2));
    if (el.type === "table") {
      const width = Math.max(...rows.map((x) => x.length));
      el.rows = rows.map((x) => [...x, ...Array(width - x.length).fill("")]);
      el.hasHeader = r?.has_header !== false;
      el.text = el.rows.map((x) => x.join(" | ")).join("\n");
    }
    if (r?.uncertain === true || /\[illegible\]|\[unclear\]/i.test(el.text)) el.uncertain = true;
    out.push(el);
  });
  return linkElements(out);
}
