import { findFigures, findGutter, looksLikeEquation, type Rect, type Segment, type TextFragment } from "@/lib/document/pdfStructure";

/**
 * Lines of a question paper as they sit on the page. Working from places, not
 * loose text, keeps tables as tables and tells a formula from a sentence.
 */
export type PaperLine = {
  page: number;
  segs: Segment[];
  text: string;
  rect: Rect;
  bold: boolean;
  size: number;
  /** Part of a formula that can't be written on one line, such as a fraction. */
  math: boolean;
};
export type PaperPage = { page: number; width: number; height: number; lines: PaperLine[]; figures: Rect[] };

const UP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "(": "⁽", ")": "⁾", n: "ⁿ", t: "ᵗ", m: "ᵐ", "/": "ᐟ" };
const DOWN: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "−": "₋", a: "ₐ", e: "ₑ", i: "ᵢ", m: "ₘ", n: "ₙ", p: "ₚ", t: "ₜ", x: "ₓ" };
/** "10" raised 3 becomes "10³"; anything without a small letter of its own gets ^ or _. */
function small(text: string, up: boolean): string {
  const t = text.trim();
  const map = up ? UP : DOWN;
  if (Array.from(t).every((c) => map[c])) return Array.from(t).map((c) => map[c]).join("");
  return `${up ? "^" : "_"}${t.length > 1 ? `(${t})` : t}`;
}

type Piece = TextFragment & { shift?: "up" | "down" };
type Group = { base: number; size: number; items: Piece[] };

function groupRows(fragments: TextFragment[]): Group[] {
  const byLine = (list: TextFragment[]) => {
    const groups: Group[] = [];
    [...list].sort((a, b) => a.y - b.y || a.x - b.x).forEach((f) => {
      const last = groups[groups.length - 1];
      if (last && Math.abs(f.y - last.base) <= 0.3 * Math.max(f.size, last.size)) {
        last.items.push(f);
        last.size = Math.max(last.size, f.size);
      } else groups.push({ base: f.y, size: f.size, items: [f] });
    });
    return groups;
  };
  const count = new Map<number, number>();
  fragments.forEach((f) => count.set(Math.round(f.size), (count.get(Math.round(f.size)) ?? 0) + f.str.trim().length));
  const body = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
  const groups = byLine(fragments.filter((f) => f.size >= body * 0.84));
  // Small print beside a word is raised or lowered from its line. Otherwise it's a line of its own.
  const alone: TextFragment[] = [];
  fragments.filter((f) => f.size < body * 0.84).forEach((f) => {
    const home = groups
      .filter((g) => Math.abs(f.y - g.base) < 0.6 * g.size && g.items.some((o) => !o.shift && f.x >= o.x - 1 && f.x <= o.x + o.w + g.size * 0.5))
      .sort((a, b) => Math.abs(f.y - a.base) - Math.abs(f.y - b.base))[0];
    if (!home) return void alone.push(f);
    const by = (home.base - f.y) / home.size;
    home.items.push({ ...f, shift: by > 0.1 ? "up" : by < -0.06 ? "down" : undefined });
  });
  return [...groups, ...byLine(alone)].sort((a, b) => a.base - b.base);
}

function toLine(page: number, g: Group): PaperLine {
  const segs: Segment[] = [];
  g.items.sort((a, b) => a.x - b.x).forEach((f) => {
    const text = f.shift ? small(f.str, f.shift === "up") : f.str;
    const last = segs[segs.length - 1];
    const gap = last ? f.x - last.x1 : 0;
    if (last && gap < g.size * 0.8) {
      last.text += (gap > g.size * 0.12 && !f.shift && !/\s$/.test(last.text) && !/^\s/.test(text) ? " " : "") + text;
      last.x1 = Math.max(last.x1, f.x + f.w);
      last.bold = last.bold && !!f.bold;
    } else segs.push({ text, x0: f.x, x1: f.x + f.w, base: g.base, size: g.size, bold: !!f.bold });
  });
  segs.forEach((s) => (s.text = s.text.replace(/\s+/g, " ").trim()));
  return fromSegs(page, segs.filter((s) => s.text), g);
}
function fromSegs(page: number, segs: Segment[], g: { base: number; size: number }): PaperLine {
  const text = segs.map((s) => s.text).join(" ");
  return {
    page, segs, text, size: g.size, bold: segs.every((s) => s.bold),
    rect: [Math.min(...segs.map((s) => s.x0)), g.base - g.size * 0.85, Math.max(...segs.map((s) => s.x1)), g.base + g.size * 0.28],
    math: looksLikeEquation(text) && /[\^_]/.test(text) && !/^excel\b/i.test(text),
  };
}

/** Where the second column starts, going by where question numbers and options sit. */
function questionGutter(rows: PaperLine[], width: number): number | null {
  const starts = rows.flatMap((r) => r.segs.filter((s) => /^(?:q(?:uestion)?\s*[.:]?\s*)?\d{1,3}\s*[.):]\s*\S/i.test(s.text)).map((s) => s.x0));
  const right = starts.filter((x) => x > width * 0.4 && x < width * 0.65);
  const left = starts.filter((x) => x < width * 0.25);
  if (!left.length || !right.length) return null;
  const at = Math.min(...right);
  // All in one line down the page, with next to nothing running across the gap.
  if (right.some((x) => x > at + 14)) return null;
  const across = rows.filter((r) => r.segs.some((s) => s.x0 < at - 12 && s.x1 > at - 4)).length;
  return across <= rows.length * 0.2 ? at - 6 : null;
}

/** One page's lines in reading order, without running headers and page numbers. */
export function layoutPage(page: number, fragments: TextFragment[], images: Rect[], vectors: Rect[], width: number, height: number): PaperPage {
  const words = fragments.filter((f) => f.str.trim());
  const sizes = words.map((f) => f.size).sort((a, b) => a - b);
  const usual = sizes[Math.floor(sizes.length / 2)] ?? 11;
  // The small labels just outside a chart's axes belong to it.
  const figures = findFigures(images, vectors, words, width, height).map((r): Rect => {
    const labels = words.filter((f) => f.size < usual * 0.86 && f.str.trim().length < 16 && f.x + f.w > r[0] - 26 && f.x < r[2] + 26 && f.y > r[1] - 8 && f.y - f.size < r[3] + 14);
    return labels.reduce((o, f): Rect => [Math.min(o[0], f.x), Math.min(o[1], f.y - f.size), Math.max(o[2], f.x + f.w), Math.max(o[3], f.y + 2)], r);
  });
  const drawn = (f: TextFragment) => figures.some((r) => f.x >= r[0] - 4 && f.x + f.w <= r[2] + 4 && f.y >= r[1] - 4 && f.y <= r[3] + 4);
  const rows = groupRows(words.filter((f) => !drawn(f))).map((g) => toLine(page, g)).filter((l) => {
    const edge = l.rect[3] < height * 0.07 || l.rect[1] > height * 0.925;
    return l.segs.length && !(edge && (l.text.length < 110 || /^\W*(page\s*)?\d+/i.test(l.text)));
  });

  // Two columns are read one after the other.
  const mid = questionGutter(rows, width) ?? findGutter(rows.map((r) => r.segs), width);
  let lines = rows;
  if (mid !== null) {
    lines = [];
    let left: PaperLine[] = [];
    let right: PaperLine[] = [];
    const flush = () => (lines.push(...left, ...right), (left = []), (right = []));
    rows.forEach((r) => {
      if (r.segs.some((s) => s.x0 < mid - 4 && s.x1 > mid + 4)) return flush(), void lines.push(r);
      const g = { base: r.segs[0].base, size: r.size };
      const l = r.segs.filter((s) => (s.x0 + s.x1) / 2 < mid);
      const rr = r.segs.filter((s) => (s.x0 + s.x1) / 2 >= mid);
      if (l.length) left.push(fromSegs(page, l, g));
      if (rr.length) right.push(fromSegs(page, rr, g));
    });
    flush();
  }
  // Lines of prose never sit this close. The parts of a fraction do.
  lines.forEach((l, i) => {
    const next = lines[i + 1];
    if (!next) return;
    const gap = next.segs[0].base - l.segs[0].base;
    if (gap >= 0 && gap < 0.92 * Math.max(l.size, next.size)) l.math = next.math = true;
  });
  return { page, width, height, lines, figures };
}

/** Rows whose cells line up, as cells. Null when they don't make a table. */
export function asTable(lines: PaperLine[]): string[][] | null {
  if (lines.length < 2 || lines.some((l) => l.segs.length < 2 || l.math)) return null;
  const spans = lines.flatMap((l) => l.segs.map((s): [number, number] => [s.x0, s.x1])).sort((a, b) => a[0] - b[0]);
  const cols: [number, number][] = [];
  spans.forEach(([a, b]) => {
    const last = cols[cols.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else cols.push([a, b]);
  });
  if (cols.length < 2) return null;
  return lines.map((l) => {
    const cells = cols.map(() => "");
    l.segs.forEach((s) => { const c = cols.findIndex(([a, b]) => s.x0 >= a - 1 && s.x1 <= b + 1); if (c >= 0) cells[c] = cells[c] ? `${cells[c]} ${s.text}` : s.text; });
    return cells;
  });
}

/** Plain text for AI, with tables kept in rows and formulas in the order they're read. */
export function layoutText(pages: PaperPage[]): string {
  return pages.map(({ lines }) => lines.map((l, i) => {
    const cells = l.segs.length > 1 && !l.math && [lines[i - 1], lines[i + 1]].some((o) => o && !o.math && o.segs.length === l.segs.length);
    return l.segs.map((s) => s.text).join(cells ? " | " : " ");
  }).join("\n")).join("\n\n").trim();
}
