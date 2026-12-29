/**
 * Reading question papers. A paper may hold questions alone, or with options,
 * answers, a key at the end and explanations, in any mix.
 */
/** A part of a page, in points from its top left. */
export type Crop = { page: number; rect: [number, number, number, number] };
/** One piece of a worked answer. Formulas are shown as they're printed. */
export type Step = { text: string } | { crop: Crop; alt?: string };
/** What a paper's layout gives besides words. */
export type Extras = {
  /** "Bond pricing", when questions have a title. */
  topic?: string;
  tables?: string[][][];
  /** Charts and formulas the question needs. */
  figures?: Crop[];
  steps?: Step[];
  /** The printed Excel formula, used to check the answer. */
  calc?: string | null;
  /** A number AI copied isn't in the file. */
  doubt?: boolean;
};
export type PaperQuestion = Extras & {
  number: number | null;
  prompt: string;
  /** A case or passage the question depends on. */
  passage?: string;
  options: string[];
  /** As printed: a letter, or the answer in words. */
  answer: string | null;
  explanation: string | null;
};
export type KeyEntry = { number: number; answer: string; explanation: string | null };
export type Paper = { questions: PaperQuestion[]; key: KeyEntry[] };

/** A question with its printed answer matched to an option. Gaps are left for AI to fill. */
export type PaperItem = Extras & {
  id: string;
  prompt: string;
  passage?: string;
  options: string[];
  correctIndex: number | null;
  /** The printed answer, when there are no options to match it with. */
  answerText: string | null;
  explanation: string | null;
};

export const PAPER_LIMITS = { questions: 100, pages: 80, chunk: 6500, batch: 8 } as const;

const LETTERS = "ABCDEFGHIJ";
export const letter = (i: number) => LETTERS[i] ?? String(i + 1);
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%.]+/gu, " ").replace(/\.(?=\s|$)/g, "").trim();
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

const MULTI = /^\(?[a-j]\)?(\s*(,|&|and|\/|\+)\s*\(?[a-j]\)?)+\.?$/i;
/** "A, C" and the like. The quiz takes one answer per question. */
export const hasSeveralAnswers = (answer: string | null) => !!answer && MULTI.test(answer.trim());

/** Which option a printed answer means: "B", "(b)", "B. Paris", "Option 2" or "Paris". */
export function matchAnswer(answer: string | null, options: string[]): number | null {
  if (!answer || !options.length) return null;
  const text = squash(answer).replace(/^(option|choice)\s*/i, "");
  const same = options.findIndex((o) => norm(o) === norm(text));
  if (same >= 0) return same;
  const m = /^\(?([a-j]|\d{1,2})\)?\s*(?:[.):\]–-]\s*(.*))?$/i.exec(text) ?? /^\(?([a-j])\)?\s+(.+)$/i.exec(text);
  if (m) {
    const i = /\d/.test(m[1]) ? Number(m[1]) - 1 : LETTERS.indexOf(m[1].toUpperCase());
    // "A dog" is words, not the letter A, unless the words are option A.
    const bare = !/^\(?[a-j]\)?\s*[.):\]–-]|^\(?([a-j]|\d{1,2})\)?$/i.test(text);
    if (i >= 0 && i < options.length && (!bare || norm(m[2] ?? "") === norm(options[i]))) return i;
  }
  const inside = options.flatMap((o, i) => (norm(o).length > 3 && ` ${norm(text)} `.includes(` ${norm(o)} `) ? [i] : []));
  return inside.length === 1 ? inside[0] : null;
}

/** Joins a key printed apart from its questions. Numbers that restart per section are matched in order. */
export function joinKey({ questions, key }: Paper): PaperQuestion[] {
  const left = [...key];
  return questions.map((q) => {
    if (q.number === null) return q;
    const i = left.findIndex((k) => k.number === q.number);
    if (i < 0) return q;
    const [entry] = left.splice(i, 1);
    return { ...q, answer: q.answer || entry.answer, explanation: q.explanation || entry.explanation };
  });
}

const EXCEL_IN = /\bexcel\s*[:–-]\s*(=\S+)/i;
export function toItems(paper: Paper): { items: PaperItem[]; several: number; trimmed: number } {
  const seen = new Set<string>();
  let several = 0;
  const items = joinKey(paper).flatMap((q): PaperItem[] => {
    const prompt = q.prompt.trim();
    const options = q.options.map(squash).filter(Boolean);
    const same = norm(`${q.passage ?? ""} ${prompt} ${options.join(" ")} ${q.tables?.flat(2).join(" ") ?? ""}`);
    if (!norm(prompt) || seen.has(same)) return [];
    seen.add(same);
    if (options.length > 1 && hasSeveralAnswers(q.answer)) return several++, [];
    const usable = options.length >= 2 && new Set(options.map((o) => o.toLowerCase())).size === options.length ? options : [];
    const correctIndex = matchAnswer(q.answer, usable);
    return [{
      id: "", prompt, options: usable, correctIndex,
      ...(q.passage?.trim() ? { passage: q.passage.trim() } : {}),
      // A lone letter means nothing without the options it points to.
      answerText: !usable.length && q.answer && !/^\(?[a-j]\)?\.?$/i.test(q.answer.trim()) ? squash(q.answer) : null,
      explanation: q.explanation?.trim() || null,
      ...(q.topic ? { topic: q.topic } : {}), ...(q.tables ? { tables: q.tables } : {}), ...(q.figures ? { figures: q.figures } : {}), ...(q.doubt ? { doubt: true } : {}), ...(q.steps?.length ? { steps: q.steps } : {}),
      ...(q.calc ?? EXCEL_IN.exec(q.explanation ?? "")?.[1] ? { calc: q.calc ?? EXCEL_IN.exec(q.explanation ?? "")![1] } : {}),
    }];
  });
  return { items: items.slice(0, PAPER_LIMITS.questions).map((x, i) => ({ ...x, id: `q${i + 1}` })), several, trimmed: Math.max(0, items.length - PAPER_LIMITS.questions) };
}

/** Any sign that the file prints answers. Without one, an "answer" the AI reports is its own guess. */
export const mentionsAnswers = (text: string) =>
  /\b(ans(wers?)?|key|solutions?|correct|explanations?|rationale)\b|[✓✔☑]/i.test(text) || (text.match(/^\s*\(?\d{1,3}\)?\s*[.):–-]?\s*\(?[a-j]\)?\s*$/gim)?.length ?? 0) >= 3;

// ── Reading clean papers without AI ──────────────────────────────────────────

export const QUESTION = /^(?:q(?:ues(?:tion)?)?\s*[.:]?\s*(\d{1,3})\s*[.):–-]*|(\d{1,3})\s*[.)])\s*(.*)$/i;
export const ANSWER = /^(?:the\s+)?(?:correct\s+)?(?:ans(?:wer)?|correct\s+option|correct\s+choice)\s*(?:key)?\s*(?:is)?\s*[.:–-]+\s*(.+)$/i;
export const WHY = /^(?:explanation|reason|rationale|solution)\s*[:–-]\s*(.*)$/i;
const KEY_HEAD = /^(?:answer\s*key|answers?|solutions?|key|answers?\s*(?:and|&|with)\s*(?:explanations?|solutions?))\s*:?$/i;
export const PASSAGE = /^\s*directions?\s*(:|\(|\bfor\b)|\b(read the (following )?(passage|case|text|paragraph|extract|information))\b|\bquestions?\s*(nos?\.?\s*)?\d+\s*(-|–|to|and)\s*\d+/im;

/** Splits "(a) one (b) two (c) three" by looking for each next letter in turn. */
export function splitOptions(line: string, from: number): { head: string; options: string[] } {
  const cuts: { at: number; end: number }[] = [];
  let pos = 0;
  for (let i = from; i < LETTERS.length; i++) {
    const L = LETTERS[i];
    const re = new RegExp(`(^|\\s)(?:\\([${L}${L.toLowerCase()}]\\)|[${L}${L.toLowerCase()}][.)])\\s*(?=\\S)`, "g");
    re.lastIndex = pos;
    const m = re.exec(line);
    if (!m) break;
    cuts.push({ at: m.index, end: re.lastIndex });
    pos = re.lastIndex;
  }
  return { head: cuts.length ? line.slice(0, cuts[0].at).trim() : line, options: cuts.map((c, i) => line.slice(c.end, cuts[i + 1]?.at).trim()) };
}

/** Puts printed answers and explanations on lines of their own; PDFs often run them into the last option. */
export const tidyPaper = (text: string) =>
  text.replace(/[ \t]+((?:correct\s+)?answer\s*:|ans\s*[.:]|(?:explanation|rationale|solution)\s*:)/gi, "\n$1");

/** Returns null whenever the layout leaves any doubt, and AI reads the paper instead. */
export function readCleanPaper(text: string): Paper | null {
  if (PASSAGE.test(text)) return null;
  const lines = tidyPaper(text).split(/\n+/).map(squash).filter(Boolean);
  const questions: PaperQuestion[] = [];
  const key: KeyEntry[] = [];
  let q: PaperQuestion | null = null;
  let part: "prompt" | "options" | "answer" | "why" = "prompt";
  let inKey = false;
  let before = 0;

  for (const line of lines) {
    if (questions.length && KEY_HEAD.test(line)) { inKey = true; continue; }
    if (inKey) {
      const found = Array.from(line.matchAll(/(?:^|[\s,;|])(\d{1,3})\s*[.):|–-]*\s*\(?([A-Ja-j])\)?(?=$|[\s.,;:)|–-])/g));
      const starts = found[0]?.index === 0;
      if (starts && found.length === 1) {
        const rest = line.slice(found[0][0].length).replace(/^[\s.,;:)|–-]+/, "");
        key.push({ number: Number(found[0][1]), answer: found[0][2], explanation: rest || null });
      } else if (starts) found.forEach((m) => key.push({ number: Number(m[1]), answer: m[2], explanation: null }));
      else if (key.length) {
        const last = key[key.length - 1];
        last.explanation = squash(`${last.explanation ?? ""} ${line.replace(WHY, "$1")}`);
      } else return null;
      continue;
    }
    const start = QUESTION.exec(line);
    const number = start ? Number(start[1] ?? start[2]) : 0;
    if (start && number === questions.length + 1) {
      q = { number, prompt: "", options: [], answer: null, explanation: null };
      questions.push(q);
      part = "prompt";
      const { head, options } = splitOptions(start[3], 0);
      if (options.length > 1) { q.prompt = head; q.options = options; part = "options"; }
      else q.prompt = start[3];
      continue;
    }
    if (!q) { before += line.length; continue; }
    if (/^(section|part|unit|chapter|module)\b/i.test(line)) return null;
    const answer = ANSWER.exec(line);
    if (answer) {
      if (q.answer) return null;
      const said = /^\(?([a-j])\)?\s*(?:[.):–-]\s*|\s+|$)(.*)$/i.exec(answer[1]);
      const i = said ? LETTERS.indexOf(said[1].toUpperCase()) : -1;
      if (said && i < q.options.length && !hasSeveralAnswers(answer[1])) {
        q.answer = said[1];
        if (said[2] && norm(said[2]) !== norm(q.options[i])) q.explanation = said[2];
      } else q.answer = answer[1];
      part = "answer";
      continue;
    }
    const why = WHY.exec(line);
    if (why) { q.explanation = squash(`${q.explanation ?? ""} ${why[1]}`); part = "why"; continue; }
    if (part === "prompt" || part === "options") {
      const { head, options } = splitOptions(line, q.options.length);
      if (options.length && (!head || q.options.length)) {
        if (head) q.options[q.options.length - 1] += ` ${head}`;
        q.options.push(...options);
        part = "options";
        continue;
      }
    }
    if (part === "prompt") q.prompt = `${q.prompt} ${line}`.trim();
    else if (part === "options") q.options[q.options.length - 1] += ` ${line}`;
    else if (part === "why") q.explanation = squash(`${q.explanation} ${line}`);
    else return null; // Loose text after an answer.
  }

  const joined = joinKey({ questions, key });
  const answered = joined.filter((x) => matchAnswer(x.answer, x.options) !== null).length;
  const clean =
    questions.length >= 2 && before < 500 &&
    questions.every((x) => x.prompt.length > 3 && x.prompt.length < 1200 && x.options.length >= 2 && x.options.every((o) => o && o.length < 350)) &&
    (answered === questions.length || (answered === 0 && !key.length && !mentionsAnswers(lines.slice(1).join("\n"))));
  return clean ? { questions, key } : null;
}

/** Cuts a long paper just before a question starts, so none is split between two requests. */
export function chunkPaper(text: string, size: number = PAPER_LIMITS.chunk): string[] {
  const lines = text.split("\n");
  const out: string[] = [];
  let current: string[] = [];
  let length = 0;
  let lastStart = -1;
  const flush = (upTo: number) => {
    out.push(current.slice(0, upTo).join("\n").trim());
    current = current.slice(upTo);
    length = current.reduce((n, l) => n + l.length + 1, 0);
    lastStart = -1;
  };
  for (const raw of lines) {
    for (const line of raw.length > size ? raw.match(new RegExp(`.{1,${size}}(?:\\s|$)|.{1,${size}}`, "g"))! : [raw]) {
      if (length + line.length > size && current.length) flush(lastStart > 0 ? lastStart : current.length);
      if (QUESTION.test(line.trim())) lastStart = current.length;
      current.push(line);
      length += line.length + 1;
    }
  }
  if (current.length) flush(current.length);
  return out.filter(Boolean);
}

export type PaperKind = { total: number; options: number; answers: number; explanations: number };
/** What the file itself provides. */
export const paperKind = (items: PaperItem[]): PaperKind => ({
  total: items.length,
  options: items.filter((x) => x.options.length).length,
  answers: items.filter((x) => x.correctIndex !== null || x.answerText).length,
  explanations: items.filter((x) => x.explanation).length,
});
export const isPlayable = (x: PaperItem) => x.options.length >= 2 && x.correctIndex !== null;
