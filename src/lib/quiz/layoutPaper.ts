import type { Rect } from "@/lib/document/pdfStructure";
import { ANSWER, PASSAGE, QUESTION, WHY, hasSeveralAnswers, matchAnswer, splitOptions, type Crop, type Paper, type PaperQuestion, type Step } from "./paper";
import { amountIn } from "./calc";
import { asTable, type PaperLine, type PaperPage } from "./paperLayout";

/** "Answer key", "Part C: Explanations", "Hints and Solutions". */
const HEAD = /^(?:(?:part|section)\s+[a-z\d]+\s*[:.–-]?\s*)?(?:(?:detailed|worked|full|hints?\s*(?:and|&))\s*)?(answer\s*keys?|answers?|key|solutions?|explanations?)(?:\s*(?:and|&|with)\s*(?:detailed\s*)?(?:explanations?|solutions?|answers?))?\s*:?$/i;
const SECTION = /^(?:(?:part|section)\s+[a-z\d]+\b|questions?\s*:?$)/i;
const MARKS = /\s*[[(]\s*\d+(?:\.\d+)?\s*(?:marks?|points?|pts?|m)?\s*[\])]\s*$/i;
const EXCEL = /^(?:(?:in\s+)?excel|spreadsheet)(?:\s+formula)?\s*[:–-]?\s*(=.+)$/i;
const SAID = /(?:^|\s)(?:correct\s+)?(?:answer|ans)\s*[.:–-]+\s*(.+)$/i;

const join = (lines: string[]) => lines.reduce((a, l) => (!a ? l : /[a-z]-$/.test(a) && /^[a-z]/.test(l) ? a.slice(0, -1) + l : `${a} ${l}`), "").replace(/\s+/g, " ").trim();
const union = (a: Rect, b: Rect): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const startOf = (l: PaperLine) => { const m = QUESTION.exec(l.text); return m ? { number: Number(m[1] ?? m[2]), rest: m[3] ?? "" } : null; };

/** The part of the page that holds these lines, without cutting into the ones around them. */
function cropOf(all: PaperLine[], from: number, to: number): Crop {
  const lines = all.slice(from, to + 1);
  const { page } = lines[0];
  let r = lines[0].rect;
  lines.forEach((l) => l.page === page && (r = union(r, l.rect)));
  const beside = (l: PaperLine | undefined) => (l?.page === page && l.rect[0] < r[2] && l.rect[2] > r[0] ? l : null);
  const above = beside(all[from - 1]);
  const below = beside(all[to + 1]);
  return { page, rect: [r[0] - 6, Math.max(r[1] - 7, above ? above.rect[3] : 0), r[2] + 8, Math.min(r[3] + 7, below ? below.rect[1] : Infinity)] };
}

/** Prose as text, and formulas and tables as pictures of the page, in the order they're printed. */
function blocks(all: PaperLine[], from: number, to: number): { steps: Step[]; calc: string | null } {
  const steps: Step[] = [];
  let calc: string | null = null;
  let prose: string[] = [];
  const flush = () => { const text = join(prose); if (text) steps.push({ text }); prose = []; };
  for (let i = from; i <= to; i++) {
    const l = all[i];
    const drawn = (x: PaperLine | undefined) => !!x && x.page === l.page && (x.math || (l.segs.length > 2 && x.segs.length === l.segs.length));
    if (l.math || (l.segs.length > 2 && i < to && drawn(all[i + 1]))) {
      let end = i;
      while (end < to && drawn(all[end + 1])) end++;
      flush();
      steps.push({ crop: cropOf(all, i, end), alt: all.slice(i, end + 1).map((x) => x.text).join(" ").slice(0, 300) });
      i = end;
      continue;
    }
    const excel = EXCEL.exec(l.text);
    if (excel) {
      let formula = excel[1];
      const open = () => (formula.match(/\(/g)?.length ?? 0) > (formula.match(/\)/g)?.length ?? 0);
      while (open() && i < to) formula += all[++i].text;
      flush();
      steps.push({ text: `Excel: ${formula.replace(/\s+/g, "")}` });
      calc ??= formula.replace(/\s+/g, "");
      continue;
    }
    prose.push(l.text);
  }
  flush();
  return { steps, calc };
}
const wordsOf = (steps: Step[]) => steps.flatMap((s) => ("text" in s ? [s.text] : [])).join("\n") || null;

/** An answer key laid out as a grid or list. */
function readKey(lines: PaperLine[], count: number): Map<number, string> {
  const out = new Map<number, string>();
  const isNumber = (s: string) => /^(?:q\.?\s*)?\d{1,3}[.)]?$/i.test(s) && Number(s.replace(/\D/g, "")) <= count;
  const isLetter = (s: string) => /^\(?[a-j]\)?$/i.test(s);
  const set = (n: string, a: string) => { const k = Number(n.replace(/\D/g, "")); if (k && k <= count && !out.has(k)) out.set(k, a.replace(/[()]/g, "")); };
  for (let i = 0; i < lines.length; i++) {
    const cells = lines[i].segs.flatMap((s) => (/^[\d\s]+$|^(?:[a-j]\s+)+[a-j]$/i.test(s.text) ? s.text.split(/\s+/) : [s.text]));
    const next = lines[i + 1]?.segs.flatMap((s) => (/^(?:[a-j]\s+)+[a-j]$/i.test(s.text) ? s.text.split(/\s+/) : [s.text])) ?? [];
    // "1 2 3" above "B D A", with or without a label in front of each row.
    const numbers = cells.filter(isNumber);
    const letters = next.filter(isLetter);
    if (numbers.length > 1 && numbers.length === letters.length && cells.length - numbers.length <= 1 && next.length - letters.length <= 1) {
      numbers.forEach((n, k) => set(n, letters[k]));
      i++;
      continue;
    }
    // "1 B 2 D" or "1. B   2. D".
    if (cells.length > 1 && cells.length % 2 === 0 && cells.every((c, k) => (k % 2 ? isLetter(c) : isNumber(c)))) {
      cells.forEach((c, k) => k % 2 && set(cells[k - 1], c));
      continue;
    }
    for (const m of lines[i].text.matchAll(/(?:^|[\s,;|])q?\.?\s*(\d{1,3})\s*[.):|–-]*\s*\(?([A-Ja-j])\)?(?=$|[\s.,;:)|–-])/g)) set(m[1], m[2]);
    const plain = /^(?:q\.?\s*)?(\d{1,3})\s*[.):–-]\s*(\S.*)$/i.exec(lines[i].text);
    if (plain && !out.has(Number(plain[1])) && amountIn(plain[2])) out.set(Number(plain[1]), plain[2].trim());
  }
  return out;
}

type Draft = PaperQuestion & { from: number; to: number };

/**
 * Reads a paper from where things sit on the page: questions with their
 * tables, options, an answer key, and worked solutions printed after each
 * question or in a part of their own. Returns null when the layout leaves any
 * doubt, and AI reads the paper instead.
 */
export function readLayoutPaper(pages: PaperPage[]): Paper | null {
  const all = pages.flatMap((p) => p.lines);
  const questions: Draft[] = [];
  let i = 0;
  while (i < all.length && startOf(all[i])?.number !== 1) i++;
  if (i === all.length) return null;
  // Ends where the key or the solutions start.
  const heads: { at: number; key: boolean }[] = [];
  for (let k = i; k < all.length; k++) {
    const m = HEAD.exec(all[k].text);
    if (m) heads.push({ at: k, key: /key|^answers?$/i.test(m[1]) });
  }
  let end = heads[0]?.at ?? all.length;
  const starts: number[] = [];
  for (let k = i; k < end; k++) {
    const s = startOf(all[k]);
    if (!s) continue;
    // It opens with a fraction, whose parts can't be told from the question above.
    if (all[k].math && s.number === starts.length + 1) return null;
    if (all[k].math) continue;
    if (s.number === starts.length + 1) starts.push(k);
    // Numbered from 1 again, with answers: the solutions, though nothing says so.
    else if (s.number === 1 && starts.length > 1) {
      if (!all.slice(k, k + 12).some((l) => SAID.test(l.text))) return null;
      heads.unshift({ at: k - 1, key: false });
      end = k;
    }
  }
  if (starts.length < 2) return null;
  if (PASSAGE.test(all.slice(Math.max(0, i - 25), end).map((l) => l.text).join("\n"))) return null;

  // A picture comes just before the line under it, even at the top of the next column.
  const pictures = pages.flatMap((p) => p.figures.map((r) => {
    const beside = all.flatMap((l, at) => (l.page === p.page && l.rect[0] < r[2] && l.rect[2] > r[0] ? [{ l, at }] : []));
    const under = beside.filter(({ l }) => l.rect[1] >= r[3] - 6).sort((a, b) => a.l.rect[1] - b.l.rect[1])[0];
    const over = beside.filter(({ l }) => l.rect[3] <= r[1] + 6).sort((a, b) => b.l.rect[3] - a.l.rect[3])[0];
    return { before: under ? under.at : over ? over.at + 1 : -1, crop: { page: p.page, rect: [r[0] - 6, Math.max(r[1] - 6, over ? over.l.rect[3] : 0), r[2] + 6, Math.min(r[3] + 6, under ? under.l.rect[1] - 1 : Infinity)] } as Crop };
  }));

  for (const [n, from] of starts.entries()) {
    let to = (starts[n + 1] ?? end) - 1;
    while (to > from && (SECTION.test(all[to].text) || HEAD.test(all[to].text))) to--;
    const q: Draft = { number: n + 1, prompt: "", options: [], answer: null, explanation: null, from, to };
    const first = startOf(all[from])!.rest.replace(MARKS, "").trim();
    const { segs } = all[from];
    const next = all[from + 1];
    // A short title before the question: "Q3. Money market pricing   [1 mark]".
    const titled = to > from && first.length > 2 && first.length < 70 && !/[.?:!]$/.test(first) && !splitOptions(next.text, 0).options.length && (segs[0].bold ? !next.bold : segs.length > 1 && MARKS.test(all[from].text));
    const prompt: string[] = [];
    if (titled) q.topic = first;
    let at = from;
    const crops: Crop[] = [];
    const tables: string[][][] = [];

    // The question, up to its first option.
    const isOptions = (l: PaperLine, first: boolean) => { const o = splitOptions(first ? startOf(l)!.rest : l.text, 0); return o.options.length > 0 && (!o.head || (first && o.options.length > 1)); };
    const reads = (k: number) => splitOptions(all[k].text, 0);
    let begins = -1;
    for (let k = from; k <= to; k++) if (isOptions(all[k], k === from) && (reads(k).options.length > 1 || (k < to && all.slice(k + 1, to + 1).some((l) => /^\(?b[.)]/i.test(l.text))))) { begins = k; break; }
    const says = all.slice(from, to + 1).findIndex((l, k) => k > 0 && (ANSWER.test(l.text) || WHY.test(l.text)));
    const stop = begins >= 0 ? begins : says >= 0 ? from + says : to + 1;
    for (at = from; at < stop; at++) {
      const l = all[at];
      if (at === from) { if (!titled && first) prompt.push(first); continue; }
      if (l.math) {
        let last = at;
        while (last + 1 < stop && all[last + 1].math && all[last + 1].page === l.page) last++;
        crops.push(cropOf(all, at, last));
        at = last;
        continue;
      }
      if (l.segs.length > 1) {
        let last = at;
        while (last + 1 < stop && all[last + 1].segs.length > 1 && !all[last + 1].math && all[last + 1].page === l.page) last++;
        const table = asTable(all.slice(at, last + 1));
        if (table) { tables.push(table); at = last; continue; }
      }
      prompt.push(/^(?:\(?[ivx]+[.)]|[•●▪–])\s/i.test(l.text) ? `\n${l.text}` : l.text);
    }
    q.prompt = join(prompt.map((p) => p.replace(/^\n/, "\u0001"))).replace(/\s*\u0001/g, "\n").replace(MARKS, "").trim();

    // Options, one or several to a line, and long ones running on.
    let options = 0;
    for (; at <= to && !ANSWER.test(all[at].text) && !WHY.test(all[at].text); at++) {
      const l = all[at];
      const { head, options: found } = splitOptions(at === from ? startOf(l)!.rest : l.text, q.options.length);
      if (at === from) q.prompt = head;
      else if (head && q.options.length) q.options[q.options.length - 1] = join([q.options[q.options.length - 1], head]);
      q.options.push(...found);
      if (l.math) options++;
    }
    if (options) {
      // Options set as fractions can't be typed out, so the picture is shown beside their letters.
      crops.push(cropOf(all, begins, at - 1));
      q.options = q.options.map((_, k) => `Option ${"ABCDEFGHIJ"[k]}`);
    }

    // An answer and explanation printed straight after.
    if (at <= to) {
      const said = ANSWER.exec(all[at].text);
      if (said) { q.answer = said[1]; at++; }
      if (at <= to) {
        const { steps, calc } = blocks(all, at, to);
        if (steps[0] && "text" in steps[0]) steps[0].text = steps[0].text.replace(WHY, "$1").trim() || steps[0].text;
        Object.assign(q, { steps, calc, explanation: wordsOf(steps) });
      }
    }
    if (tables.length) q.tables = tables;
    // Charts and pictures printed inside the question.
    const asks = says >= 0 ? from + says : to + 1;
    pictures.forEach((c) => c.before > from && c.before <= asks && crops.push(c.crop));
    if (crops.length) q.figures = crops;
    questions.push(q);
  }

  heads.forEach((h, k) => {
    const from = h.at + 1;
    const to = (heads[k + 1]?.at ?? all.length) - 1;
    if (h.key) readKey(all.slice(from, to + 1), questions.length).forEach((a, n) => (questions[n - 1].answer ??= a));
    // Solutions: numbered like the questions.
    const at: number[] = [];
    let last = 0;
    for (let x = from; x <= to; x++) { const s = startOf(all[x]); if (s && !all[x].math && s.number > last && s.number <= questions.length && s.number <= last + 3) { at.push(x); last = s.number; } }
    at.forEach((x, n) => {
      const until = (at[n + 1] ?? to + 1) - 1;
      const s = startOf(all[x])!;
      const q = questions[s.number - 1];
      const said = SAID.exec(all[x].text);
      let rest = (said ? s.rest.slice(0, Math.max(0, s.rest.length - said[0].trimStart().length)) : s.rest).trim();
      let answer = said?.[1] ?? null;
      if (/^\(?[a-j]\)?[\s,;|]*\d{1,3}\s*[.):–-]?\s*\(?[a-j]\b/i.test(rest)) return; // "1. B  2. D  3. A"
      if (!answer && !q.options.length && amountIn(rest)) [answer, rest] = [rest, ""];
      if (!answer) {
        const m = /^\(?([a-j])\)?(?:[\s.):–-]+(.*))?$/i.exec(rest);
        if (m && q.options.length && (/^\(?[a-j]\)?\s*[.):–-]|^\(?[a-j]\)?$/i.test(rest))) [answer, rest] = [m[1], m[2] ?? ""];
      }
      let begin = x + 1;
      while (!answer && begin <= until && ANSWER.test(all[begin].text)) answer = ANSWER.exec(all[begin++].text)![1];
      if (h.key && until === x && !rest) return; // Only a line of the key.
      const { steps, calc } = begin <= until ? blocks(all, begin, until) : { steps: [], calc: null };
      if (rest && rest !== q.topic && rest !== q.prompt && !q.prompt.startsWith(rest)) steps.unshift({ text: rest });
      if (steps[0] && "text" in steps[0]) steps[0].text = steps[0].text.replace(WHY, "$1").trim() || steps[0].text;
      q.answer ??= answer;
      if (steps.length && !q.explanation) Object.assign(q, { steps, calc, explanation: wordsOf(steps) });
    });
  });

  const choice = questions.every((q) => q.options.length >= 2 && q.options.every((o) => o && o.length < 350));
  const typed = questions.every((q) => (q.options.length >= 2 ? matchAnswer(q.answer, q.options) !== null : !!q.answer && !!amountIn(q.answer)));
  const answered = questions.filter((q) => q.options.length < 2 || matchAnswer(q.answer, q.options) !== null || hasSeveralAnswers(q.answer)).length;
  const signs = all.slice(end).length > 0 || all.slice(i, end).some((l) => ANSWER.test(l.text));
  const sound = questions.every((q) => q.prompt.length > 3 && q.prompt.length < 1600);
  if (!sound || !(typed || (choice && (answered === questions.length || (!answered && !signs))))) return null;
  return { questions: questions.map((q) => { const { number, prompt, options, answer, explanation, topic, tables, figures, steps, calc } = q; return { number, prompt, options, answer, explanation, topic, tables, figures, steps, calc }; }), key: [] };
}

/** For papers AI has to read: the printed look of each question that has a formula, a chart or a table. */
export function questionPictures(pages: PaperPage[]): Map<number, Crop> {
  const all = pages.flatMap((p) => p.lines);
  const out = new Map<number, Crop>();
  const twice = new Set<number>();
  const starts = all.flatMap((l, at) => { const s = startOf(l); if (!s || l.rect[0] >= 200) return [];
    // The top of a fraction sits above the line the question starts on.
    let top = at;
    while (l.math && all[top - 1]?.math && all[top - 1].page === l.page && all[at].rect[1] - all[top - 1].rect[1] < l.size) top--;
    return [{ at: top, n: s.number }]; });
  starts.forEach(({ at, n }, k) => {
    if (out.has(n) || twice.has(n)) return;
    const lines = all.slice(at, starts[k + 1]?.at ?? at + 30).filter((l) => l.page === all[at].page);
    const cut = lines.findIndex((l, x) => x > 0 && (ANSWER.test(l.text) || WHY.test(l.text) || HEAD.test(l.text)));
    const own = cut > 0 ? lines.slice(0, cut) : lines;
    const crop = cropOf(all, at, at + own.length - 1);
    const p = pages.find((x) => x.page === crop.page)!;
    const below = starts[k + 1] && all[starts[k + 1].at].page === crop.page ? all[starts[k + 1].at].rect[1] : p.height;
    const drawn = p.figures.filter((r) => r[1] >= crop.rect[1] - 4 && r[1] < below);
    drawn.forEach((r) => (crop.rect = union(crop.rect, [r[0] - 6, r[1] - 6, r[2] + 6, r[3] + 6])));
    twice.add(n);
    if (drawn.length || own.some((l) => l.math)) out.set(n, crop);
  });
  return out;
}
