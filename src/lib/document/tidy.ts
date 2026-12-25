import { linkElements, type BBox, type DocElement, type ElementType } from "./model";

/**
 * Turning extracted text into a clean ebook page. AI reads the text (not a
 * picture) and returns only what should change: pieces to join, their type, and
 * corrected scanning mistakes. Everything it proposes is checked here, so it
 * can't drop, reword or invent anything.
 */
export type TidyBlock = { ids: string[]; type: ElementType; level?: number; text?: string };
export type TidyPage = { page: number; scanned: boolean; elements: DocElement[] };

const TEXT_TYPES = new Set<ElementType>(["heading", "paragraph", "list_item", "caption", "footnote", "furniture"]);
export const isTextual = (e: DocElement) => TEXT_TYPES.has(e.type) && !!e.text.trim() && !e.html;

/** One line per piece of text: its number, type and words. */
export function tidyLines({ page, scanned, elements }: TidyPage): string {
  return [`# Page ${page}${scanned ? " (scanned)" : ""}`, ...elements.flatMap((e, i) => (isTextual(e) ? [`${i + 1} ${e.type}: ${e.text.replace(/\s+/g, " ").trim()}`] : e.type === "furniture" ? [] : [`${i + 1} ${e.type} (keep)`]))].join("\n");
}

const numbers = (s: string) => (s.match(/\p{Nd}+/gu) ?? []).join(" ");
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** 1 when two texts have the same letters, 0 when they share nothing. */
export function similarity(a: string, b: string): number {
  const [x, y] = [letters(a), letters(b)];
  const longest = Math.max(x.length, y.length);
  if (!longest) return 1;
  if (Math.abs(x.length - y.length) / longest > 0.3) return 0;
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[y.length] / longest;
}

/** Joins pieces of one paragraph, closing words that were split at a line end. */
export const joinText = (parts: string[]) =>
  parts.reduce((all, p) => (!all ? p : /\p{L}-$/u.test(all) && /^\p{Ll}/u.test(p) ? all.slice(0, -1) + p : `${all} ${p}`), "");

function around(boxes: (BBox | undefined)[]): BBox | undefined {
  const b = boxes.filter((x): x is BBox => !!x);
  return b.length ? [Math.min(...b.map((x) => x[0])), Math.min(...b.map((x) => x[1])), Math.max(...b.map((x) => x[2])), Math.max(...b.map((x) => x[3]))] : undefined;
}

const HEADER_MAX = 120;

/** Applies the changes that pass every check, and keeps the original wherever one doesn't. */
export function applyTidy({ elements, scanned }: TidyPage, blocks: TidyBlock[]): DocElement[] {
  const used = new Set<number>();
  const change = new Map<number, { members: number[]; block: TidyBlock }>();
  const size = (at: number[]) => at.reduce((n, i) => n + (elements[i]?.text.length ?? 0), 0);
  const labelled = new Set(blocks.filter((b) => b.type === "furniture").map((b) => b.ids.map((id) => Number(id) - 1)).filter((at) => size(at) <= HEADER_MAX).flat());
  for (const block of blocks) {
    const at = Array.from(new Set(block.ids.map((id) => Number(id) - 1))).sort((a, b) => a - b);
    if (!at.length || !TEXT_TYPES.has(block.type) || at.some((i) => !elements[i] || !isTextual(elements[i]) || used.has(i))) continue;
    // Only neighbours can be one paragraph. A page header in between doesn't count.
    const neighbours = at.every((i, k) => !k || elements.slice(at[k - 1] + 1, i).every((e, d) => e.type === "furniture" || labelled.has(at[k - 1] + 1 + d)));
    if (!neighbours) continue;
    const length = size(at);
    // A long passage is never a page header (which isn't read aloud) or a heading.
    if (block.type === "furniture" ? length > HEADER_MAX : block.type === "heading" && length > 220) continue;
    at.forEach((i) => used.add(i));
    change.set(at[0], { members: at, block });
  }

  const out: DocElement[] = [];
  elements.forEach((e, i) => {
    const plain = { ...e };
    // Links are worked out again at the end.
    delete plain.linkedId;
    delete plain.refs;
    const c = change.get(i);
    if (!c) {
      if (!used.has(i)) out.push(plain);
      return;
    }
    const parts = c.members.map((k) => elements[k]);
    const original = joinText(parts.map((p) => p.text.trim()));
    let text = original;
    let uncertain = parts.some((p) => p.uncertain);
    const fix = c.block.text?.replace(/\s+/g, " ").trim();
    if (fix && fix !== original) {
      const sameNumbers = numbers(fix) === numbers(original);
      if (sameNumbers && similarity(original, fix) >= (scanned ? 0.85 : 0.985)) text = fix;
      // AI read a number differently. Nobody can tell who is right without the page, so say so.
      else if (scanned && !sameNumbers) uncertain = true;
    }
    const next: DocElement = { ...plain, type: c.block.type, text, bbox: around(parts.map((p) => p.bbox)) };
    if (!next.bbox) delete next.bbox;
    if (c.block.type === "heading") next.level = c.block.level ?? plain.level ?? 2;
    else delete next.level;
    if (uncertain) next.uncertain = true;
    out.push(next);
  });
  return linkElements(out);
}

/** Reads the AI's answer. Pages it leaves out had nothing to change. */
export function cleanTidy(raw: unknown, asked: number[]): Record<number, TidyBlock[]> {
  const pages = Array.isArray(raw) ? raw : (raw as { pages?: unknown } | null)?.pages;
  if (!Array.isArray(pages)) throw new Error("answer didn't match the format");
  const out: Record<number, TidyBlock[]> = Object.fromEntries(asked.map((n) => [n, []]));
  pages.forEach((p: Record<string, unknown>) => {
    const n = Number(p?.page);
    if (!out[n] || !Array.isArray(p.changes)) return;
    out[n] = p.changes.flatMap((c: Record<string, unknown>): TidyBlock[] => {
      const ids = (Array.isArray(c?.lines) ? c.lines : []).map(String).filter((x) => /^\d+$/.test(x));
      if (!ids.length || typeof c.type !== "string") return [];
      const level = Math.round(Number(c.level));
      return [{ ids, type: c.type as ElementType, ...(level >= 1 && level <= 3 ? { level } : {}), ...(typeof c.text === "string" && c.text.trim() ? { text: c.text } : {}) }];
    });
  });
  return out;
}
