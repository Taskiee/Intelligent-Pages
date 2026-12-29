import type { BBox, DocElement, ElementType } from "./model";
import { isCaptionText, linkElements } from "./model";

/** A run of text in top-left page coordinates (points). `y` is the baseline. */
export type TextFragment = { str: string; x: number; y: number; w: number; size: number; bold?: boolean };
/** left, top, right, bottom in points. */
export type Rect = [number, number, number, number];

export type Segment = { text: string; x0: number; x1: number; base: number; size: number; bold: boolean };
export type Row = Segment[];
type Region = { rect: Rect; lines: Segment[] };

const BULLET = /^([•◦▪‣●○■–—-]|\(?\d{1,3}[.)]|\(?[a-zA-Z][.)]|\([ivx]+\))\s+\S/;
const MATH_SYMBOL = /[=≈≠≤≥±×÷∑∏∫√∞∂∆^/+]|[α-ωΑ-Ω]/g;
const NUMERIC = /^[₹$€£(+−-]?\s*[\d.,]+\s*(%|cr|crore|lakh|mn|bn|m|k|x|\))?\.?$/i;

/**
 * Rebuilds headings, paragraphs, lists, tables, equations and figures from the
 * positioned text and graphics of one PDF page, in reading order.
 */
export function structurePage(
  pageNumber: number,
  fragments: TextFragment[],
  images: Rect[],
  vectors: Rect[],
  pageW: number,
  pageH: number
): DocElement[] {
  const counters = new Map<string, number>();
  const id = (kind: string) => {
    const next = (counters.get(kind) ?? 0) + 1;
    counters.set(kind, next);
    return `p${pageNumber}_${kind}${next}`;
  };
  const norm = (r: Rect): BBox => [clamp(r[0] / pageW), clamp(r[1] / pageH), clamp(r[2] / pageW), clamp(r[3] / pageH)];
  const body = dominantSize(fragments);

  // 1. Graphics. Labels inside a drawn chart belong to the chart, not the prose.
  const figureRects = images.filter((r) => isFigureSized(r, pageW, pageH));
  const charts = clusterVectors(vectors, fragments, pageW, pageH).filter(
    (c) => !figureRects.some((f) => overlapArea(c, f) > 0.5)
  );
  const inChart = (f: TextFragment) => charts.some((c) => f.x >= c[0] - 4 && f.x + f.w <= c[2] + 4 && f.y >= c[1] - 4 && f.y <= c[3] + 4);
  const figures: { rect: Rect; text: string }[] = [
    ...figureRects.map((rect) => ({ rect, text: "" })),
    ...charts.map((rect) => ({
      rect,
      text: fragments.filter((f) => inChart(f) && overlapPoint(rect, f)).map((f) => f.str.trim()).filter(Boolean).join(" "),
    })),
  ];

  // 2. Lines, minus the page's running header and footer.
  const furniture: DocElement[] = [];
  const rows = toRows(fragments.filter((f) => !inChart(f))).filter((row) => {
    const text = rowText(row);
    const inMargin = row[0].base < pageH * 0.065 || row[0].base - row[0].size > pageH * 0.925;
    if (!inMargin || text.length > 110 || row.some((s) => s.size > body * 1.15)) return true;
    furniture.push({ id: id("m"), type: "furniture", text, bbox: norm(rectOf(row)) });
    return false;
  });

  // 3. Tables come out before columns are detected, or their columns look like page columns.
  const { tables, rest } = extractTables(rows, pageW);

  // 4. Reading order, then paragraphs within each region.
  type Block = { rect: Rect; element: DocElement };
  const regions = readingOrder(rest, pageW).map((region) => ({
    rect: region.rect,
    blocks: toParagraphs(region, body).map((lines): Block => {
      const rect = rectOf(lines);
      const text = joinLines(lines);
      const type = classify(text, lines, body, pageW, region.rect);
      const size = Math.max(...lines.map((l) => l.size));
      const kind = { heading: "h", equation: "eq", caption: "cap", list_item: "li", footnote: "fn" }[type as string] ?? "p";
      return {
        rect,
        element: {
          id: id(kind), type, text, bbox: norm(rect),
          ...(type === "heading" ? { level: size >= body * 1.6 ? 1 : size >= body * 1.25 ? 2 : 3 } : {}),
        },
      };
    }),
  }));

  // 5. Tables and figures go where they sit on the page.
  const floats: Block[] = [
    ...tables.map((t): Block => ({
      rect: t.rect,
      element: {
        id: id("t"), type: "table", text: t.rows.map((r) => r.join(" | ")).join("\n"),
        rows: t.rows, hasHeader: t.hasHeader, bbox: norm(t.rect),
      },
    })),
    ...figures.map((f): Block => ({ rect: f.rect, element: { id: id("fig"), type: "figure", text: f.text, bbox: norm(f.rect) } })),
  ];
  floats.forEach((f) => {
    let best: (typeof regions)[number] | null = null;
    let bestScore = Infinity;
    regions.forEach((r) => {
      const gapY = Math.max(0, Math.max(f.rect[1], r.rect[1]) - Math.min(f.rect[3], r.rect[3]));
      const outsideX = 1 - overlapX(f.rect, r.rect);
      const score = gapY + outsideX * pageH * 0.5;
      if (score < bestScore) [best, bestScore] = [r, score];
    });
    if (best) (best as (typeof regions)[number]).blocks.push(f);
    else regions.push({ rect: f.rect, blocks: [f] });
  });

  const elements = regions.flatMap((r) => r.blocks.sort((a, b) => a.rect[1] - b.rect[1]).map((b) => b.element));
  return linkElements([...elements, ...furniture]);
}

// ── Lines ───────────────────────────────────────────────────────────────────

function toRows(fragments: TextFragment[]): Row[] {
  const sorted = fragments.filter((f) => f.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const groups: { base: number; size: number; items: TextFragment[] }[] = [];
  sorted.forEach((f) => {
    const last = groups[groups.length - 1];
    if (last && Math.abs(f.y - last.base) <= 0.45 * Math.max(f.size, last.size)) {
      last.items.push(f);
      last.size = Math.max(last.size, f.size);
    } else groups.push({ base: f.y, size: f.size, items: [f] });
  });

  return groups.map((g) => {
    const row: Row = [];
    g.items.sort((a, b) => a.x - b.x).forEach((f) => {
      const last = row[row.length - 1];
      const gap = last ? f.x - last.x1 : 0;
      if (last && gap < Math.max(last.size, f.size) * 1.1) {
        const needsSpace = gap > f.size * 0.12 && !/\s$/.test(last.text) && !/^\s/.test(f.str);
        last.text += (needsSpace ? " " : "") + f.str;
        last.x1 = Math.max(last.x1, f.x + f.w);
        last.size = Math.max(last.size, f.size);
        last.bold = last.bold && !!f.bold;
      } else {
        row.push({ text: f.str, x0: f.x, x1: f.x + f.w, base: f.y, size: f.size, bold: !!f.bold });
      }
    });
    row.forEach((s) => (s.text = s.text.replace(/\s+/g, " ").trim()));
    return row;
  });
}

const rowText = (row: Row) => row.map((s) => s.text).join(" ").trim();

function mergeSegments(segs: Segment[]): Segment {
  return {
    text: segs.map((s) => s.text).join(" "),
    x0: Math.min(...segs.map((s) => s.x0)), x1: Math.max(...segs.map((s) => s.x1)),
    base: Math.max(...segs.map((s) => s.base)), size: Math.max(...segs.map((s) => s.size)),
    bold: segs.every((s) => s.bold),
  };
}

// ── Tables ──────────────────────────────────────────────────────────────────

type FoundTable = { rows: string[][]; rect: Rect; hasHeader: boolean };

function extractTables(rows: Row[], pageW: number): { tables: FoundTable[]; rest: Row[] } {
  const tables: FoundTable[] = [];
  const rest: Row[] = [];
  const isCells = (r: Row) => r.length >= 2 && r.reduce((s, c) => s + (c.x1 - c.x0), 0) / r.length < pageW * 0.28;

  let i = 0;
  while (i < rows.length) {
    let j = i;
    while (j < rows.length) {
      const close = j === i || rows[j][0].base - rows[j - 1][0].base < rows[j][0].size * 3.2;
      const wrapped = j > i && rows[j].length === 1 && j + 1 < rows.length && isCells(rows[j + 1]) &&
        rows[j][0].x1 - rows[j][0].x0 < pageW * 0.3 && rows[j][0].base - rows[j - 1][0].base < rows[j][0].size * 1.5;
      if (!close || !(isCells(rows[j]) || wrapped)) break;
      j++;
    }
    const table = j - i >= 3 ? buildTable(rows.slice(i, j)) : null;
    if (table) {
      tables.push(table);
      i = j;
    } else {
      rest.push(rows[i]);
      i++;
    }
  }
  return { tables, rest };
}

function buildTable(rows: Row[]): FoundTable | null {
  // Columns are the gaps no cell crosses.
  const spans = rows.flat().map((s): [number, number] => [s.x0, s.x1]).sort((a, b) => a[0] - b[0]);
  const cols: [number, number][] = [];
  spans.forEach(([a, b]) => {
    const last = cols[cols.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else cols.push([a, b]);
  });
  if (cols.length < 2) return null;

  const grid: string[][] = [];
  rows.forEach((row) => {
    const cells = cols.map(() => "");
    row.forEach((s) => {
      const c = cols.findIndex(([a, b]) => s.x0 >= a - 1 && s.x1 <= b + 1);
      if (c >= 0) cells[c] = cells[c] ? `${cells[c]} ${s.text}` : s.text;
    });
    if (row.length === 1 && grid.length) {
      const prev = grid[grid.length - 1];
      cells.forEach((t, c) => t && (prev[c] = prev[c] ? `${prev[c]} ${t}` : t));
    } else grid.push(cells);
  });

  const all = grid.flat();
  const filled = all.filter(Boolean);
  const numeric = filled.filter((t) => NUMERIC.test(t)).length / filled.length;
  if (grid.length < 3 || filled.length / all.length < 0.6 || (cols.length < 3 && numeric < 0.25)) return null;

  const share = (r: string[]) => r.filter((t) => NUMERIC.test(t)).length / r.length;
  const years = grid[0].filter((t) => /^(FY\s?)?(19|20)\d{2}/.test(t)).length;
  const hasHeader = rows[0].every((s) => s.bold) || years >= 2 || (numeric > 0.2 && share(grid[0]) < 0.2);
  return { rows: grid, rect: rectOf(rows.flat()), hasHeader };
}

// ── Reading order ───────────────────────────────────────────────────────────

function readingOrder(rows: Row[], pageW: number): Region[] {
  const mid = findGutter(rows, pageW);
  const regions: Region[] = [];
  const push = (lines: Segment[]) => {
    if (lines.length) regions.push({ lines, rect: rectOf(lines) });
  };
  if (mid === null) {
    push(rows.map(mergeSegments));
    return regions;
  }
  let full: Segment[] = [];
  let left: Segment[] = [];
  let right: Segment[] = [];
  const flushColumns = () => {
    // Short lines with nothing beside them are part of the full-width text.
    if (!right.length) full.push(...left);
    else {
      push(full);
      full = [];
      push(left);
      push(right);
    }
    left = [];
    right = [];
  };
  rows.forEach((row) => {
    if (row.some((s) => s.x0 < mid - 4 && s.x1 > mid + 4)) {
      flushColumns();
      full.push(mergeSegments(row));
      return;
    }
    const l = row.filter((s) => (s.x0 + s.x1) / 2 < mid);
    const r = row.filter((s) => (s.x0 + s.x1) / 2 >= mid);
    if (l.length) left.push(mergeSegments(l));
    if (r.length) right.push(mergeSegments(r));
  });
  flushColumns();
  push(full);
  return regions;
}

/** The x position of the gap between two text columns, or null for one column. */
export function findGutter(rows: Row[], pageW: number): number | null {
  const segs = rows.flat();
  let best: { x: number; crossing: number } | null = null;
  for (let f = 0.36; f <= 0.64; f += 0.01) {
    const x = pageW * f;
    const crossing = rows.filter((r) => r.some((s) => s.x0 < x && s.x1 > x)).length;
    if (!best || crossing < best.crossing || (crossing === best.crossing && Math.abs(f - 0.5) < Math.abs(best.x / pageW - 0.5)))
      best = { x, crossing };
  }
  if (!best) return null;
  const x = best.x;
  const wide = (s: Segment) => s.x1 - s.x0 > pageW * 0.18;
  const left = segs.filter((s) => s.x1 <= x && wide(s)).length;
  const right = segs.filter((s) => s.x0 >= x && wide(s)).length;
  return left >= 4 && right >= 4 && best.crossing < rows.length * 0.6 ? x : null;
}

// ── Paragraphs ──────────────────────────────────────────────────────────────

function toParagraphs(region: Region, body: number): Segment[][] {
  const { lines, rect } = region;
  const gaps = lines.slice(1).map((l, i) => l.base - lines[i].base).filter((g) => g > 0).sort((a, b) => a - b);
  const leading = gaps[Math.floor(gaps.length * 0.4)] ?? body * 1.3;
  const out: Segment[][] = [];

  lines.forEach((line, i) => {
    const prev = lines[i - 1];
    const current = out[out.length - 1];
    if (!prev || !current) {
      out.push([line]);
      return;
    }
    const gap = line.base - prev.base;
    const sizeJump = Math.abs(line.size - prev.size) > Math.max(prev.size, line.size) * 0.12;
    const blockLeft = Math.min(...current.map((l) => l.x0));
    const indented = line.x0 > blockLeft + line.size * 0.9 && prev.x0 <= blockLeft + 2;
    const prevShort = prev.x1 < rect[2] - (rect[2] - rect[0]) * 0.12;
    const prevEnded = /[.!?:;"”)]$/.test(prev.text);
    const inList = BULLET.test(current[0].text);
    const starts =
      gap > leading * 1.45 || gap < 0 || sizeJump || line.bold !== prev.bold && (prevShort || prevEnded) ||
      BULLET.test(line.text) || isCaptionText(line.text) && prevEnded ||
      (indented && !inList && prevEnded) || (prevShort && prevEnded && !inList && /^[A-Z“"0-9]/.test(line.text)) ||
      looksLikeEquation(line.text) !== looksLikeEquation(prev.text);
    if (starts) out.push([line]);
    else current.push(line);
  });
  return out;
}

function joinLines(lines: Segment[]): string {
  return lines
    .reduce((acc, l) => {
      if (!acc) return l.text;
      if (/[a-z]-$/.test(acc) && /^[a-z]/.test(l.text)) return acc.slice(0, -1) + l.text;
      return `${acc} ${l.text}`;
    }, "")
    .replace(/\s+/g, " ")
    .trim();
}

function classify(text: string, lines: Segment[], body: number, pageW: number, region: Rect): ElementType {
  const size = Math.max(...lines.map((l) => l.size));
  if (isCaptionText(text) && text.length < 400 && (size < body * 0.98 || /^\S+\s*[\d.\-]+\s*[:.–—-]|^\S+\s*[\d.\-]+\s+[A-Z]/.test(text)) && !/^\S+\s*[\d.\-]+\s+(shows|illustrates|presents|gives|is|are|depicts|lists|and|above|below)\b/i.test(text))
    return "caption";
  if (looksLikeEquation(text)) return "equation";
  if (BULLET.test(text) && !(size >= body * 1.12)) return "list_item";
  const short = text.length < 160 && lines.length <= 3;
  const numbered = /^\d+(\.\d+)*\s+[A-Z]/.test(text);
  if (short && !/[.;,]$/.test(text) && /[A-Za-z]/.test(text) && (size >= body * 1.12 || (lines.every((l) => l.bold) && (text.length < 100 || numbered))))
    return "heading";
  if (size <= body * 0.86 && region[3] === rectOf(lines)[3] && /^(\d{1,3}|[*†‡])\s*\S/.test(text) && pageW > 0) return "footnote";
  return "paragraph";
}

export function looksLikeEquation(text: string): boolean {
  const t = text.trim().replace(/\(\d+(\.\d+)*\)$/, "").trim();
  if (t.length < 3 || t.length > 160 || !/[=≈≤≥]/.test(t)) return false;
  const words = t.match(/[A-Za-z]{4,}/g) ?? [];
  const symbols = t.match(MATH_SYMBOL) ?? [];
  return symbols.length >= 1 && words.length <= 3 + symbols.length && !/[a-z]{3,}\s[a-z]{2,}\s[a-z]{3,}\s[a-z]{2,}/.test(t) && !/[a-z]\.$/.test(t);
}

// ── Graphics ────────────────────────────────────────────────────────────────

/** Pictures and drawn charts on a page, without ruled tables. */
export function findFigures(images: Rect[], vectors: Rect[], fragments: TextFragment[], pageW: number, pageH: number): Rect[] {
  const pictures = images.filter((r) => isFigureSized(r, pageW, pageH));
  return [...pictures, ...clusterVectors(vectors, fragments, pageW, pageH).filter((c) => !pictures.some((f) => overlapArea(c, f) > 0.5))];
}

function isFigureSized(r: Rect, pageW: number, pageH: number) {
  const w = (r[2] - r[0]) / pageW;
  const h = (r[3] - r[1]) / pageH;
  return w > 0.06 && h > 0.03 && w * h < 0.85;
}

/** Groups drawn shapes that sit together into one chart or diagram. */
function clusterVectors(vectors: Rect[], fragments: TextFragment[], pageW: number, pageH: number): Rect[] {
  const pad = Math.min(pageW, pageH) * 0.02;
  let clusters = vectors
    .filter((r) => (r[2] - r[0]) * (r[3] - r[1]) < pageW * pageH * 0.7)
    .slice(0, 1500)
    .map((rect) => ({ rect, count: 1 }));
  for (let changed = true; changed; ) {
    changed = false;
    const next: typeof clusters = [];
    clusters.forEach((c) => {
      const hit = next.find((o) =>
        c.rect[0] - pad <= o.rect[2] && c.rect[2] + pad >= o.rect[0] && c.rect[1] - pad <= o.rect[3] && c.rect[3] + pad >= o.rect[1]);
      if (hit) {
        hit.rect = union(hit.rect, c.rect);
        hit.count += c.count;
        changed = true;
      } else next.push({ ...c });
    });
    clusters = next;
  }
  return clusters
    .filter(({ rect, count }) => {
      if (count < 5 || !isFigureSized(rect, pageW, pageH) || rect[3] - rect[1] < pageH * 0.07) return false;
      // Ruled tables and boxed prose are also "many lines"; charts carry only short labels.
      const inside = fragments.filter((f) => overlapPoint(rect, f) && f.str.trim());
      const chars = inside.reduce((s, f) => s + f.str.trim().length, 0);
      const density = chars / (((rect[2] - rect[0]) * (rect[3] - rect[1])) / 1000);
      const rowsInside = toRows(inside);
      const gridLike = rowsInside.filter((r) => r.length >= 2).length;
      return density < 6 && !(gridLike >= 3 && gridLike / rowsInside.length > 0.7);
    })
    .map((c) => c.rect);
}

// ── Geometry ────────────────────────────────────────────────────────────────

const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;

function rectOf(segs: Segment[]): Rect {
  return [
    Math.min(...segs.map((s) => s.x0)), Math.min(...segs.map((s) => s.base - s.size * 0.85)),
    Math.max(...segs.map((s) => s.x1)), Math.max(...segs.map((s) => s.base + s.size * 0.25)),
  ];
}
const union = (a: Rect, b: Rect): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const overlapPoint = (r: Rect, f: TextFragment) => f.x >= r[0] - 4 && f.x <= r[2] + 4 && f.y >= r[1] - 4 && f.y <= r[3] + 4;
function overlapX(a: Rect, b: Rect) {
  return Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) / Math.max(1, a[2] - a[0]);
}
function overlapArea(a: Rect, b: Rect) {
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])) / Math.max(1, a[3] - a[1]);
  return overlapX(a, b) * h;
}
function dominantSize(fragments: TextFragment[]) {
  const counts = new Map<number, number>();
  fragments.forEach((f) => {
    const k = Math.round(f.size * 2) / 2;
    counts.set(k, (counts.get(k) ?? 0) + f.str.trim().length);
  });
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 11;
}
