import { optionFor, tryCalculate } from "@/lib/quiz/calc";
import type { KeyEntry, Paper, PaperQuestion } from "@/lib/quiz/paper";

/** A gap to fill: what one question has, and what it's missing. */
export type FillRequest = { id: string; prompt: string; passage?: string; options: string[]; answer: string | null; };
export type Filled = { id: string; options: string[]; correctIndex: number; explanation: string | null; unsure: boolean; /** An Excel formula that gives the answer, for calculations. */ calc?: string };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const whole = (v: unknown) => { const n = parseInt(str(v).replace(/^\D+/, ""), 10); return Number.isInteger(n) ? n : null; };
/** "A) Paris" becomes "Paris", but only when every option carries its own label. */
function unlabel(options: string[]): string[] {
  const labelled = options.length > 1 && options.every((o, i) => new RegExp(`^\\(?${"ABCDEFGHIJ"[i] ?? "?"}[.)]\\s*\\S`, "i").test(o));
  return labelled ? options.map((o) => o.replace(/^\(?[a-j][.)]\s*/i, "")) : options;
}

export function cleanPaper(raw: unknown): Paper {
  const r = raw as { questions?: unknown; key?: unknown; passages?: Record<string, unknown> } | null;
  if (!Array.isArray(r?.questions)) throw new Error("answer didn't match the format");
  const questions = r!.questions.flatMap((q: Record<string, unknown>): PaperQuestion[] => {
    const prompt = str(q?.prompt);
    if (!prompt) return [];
    const passage = str(r!.passages?.[str(q.passage)]);
    return [{
      number: whole(q.number), prompt, options: unlabel((Array.isArray(q.options) ? q.options : []).map(str).filter(Boolean).slice(0, 10)),
      answer: str(q.answer) || null, explanation: str(q.explanation) || null, ...(passage ? { passage } : {}),
    }];
  });
  const key = (Array.isArray(r!.key) ? r!.key : []).flatMap((k: Record<string, unknown>): KeyEntry[] => {
    const number = whole(k?.number);
    return number !== null && str(k.answer) ? [{ number, answer: str(k.answer), explanation: str(k.explanation) || null }] : [];
  });
  return { questions, key };
}

/** Keeps only complete answers. Printed options and answers are never changed. */
export function cleanFilled(raw: unknown, asked: FillRequest[], random: () => number = Math.random): Filled[] {
  const list = Array.isArray(raw) ? raw : (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) throw new Error("answer didn't match the format");
  return asked.flatMap((q): Filled[] => {
    const r = list.find((x: Record<string, unknown>) => str(x?.id) === q.id) as Record<string, unknown> | undefined;
    if (!r) return [];
    // Sums are worked out here, because AI slips on arithmetic more often than on method.
    const calc = str(r.calc) ? tryCalculate(str(r.calc)) : null;
    const extra = { id: q.id, explanation: str(r.explanation) || null, unsure: r.unsure === true, ...(calc !== null ? { calc: str(r.calc) } : {}) };
    if (q.options.length) {
      const worked = !q.answer && calc !== null ? optionFor(calc, q.options) : null;
      if (worked !== null) return [{ ...extra, options: q.options, correctIndex: worked }];
      if (!q.answer && calc !== null) extra.unsure = true;
      const said = q.answer ?? str(r.answer);
      const i = /^\(?[a-j]\)?\.?$/i.test(said) ? "ABCDEFGHIJ".indexOf(said.replace(/[^a-j]/gi, "").toUpperCase()) : q.options.findIndex((o) => o.toLowerCase() === said.toLowerCase());
      return i >= 0 && i < q.options.length ? [{ ...extra, options: q.options, correctIndex: i }] : [];
    }
    const right = q.answer ?? str(r.answer);
    const seen = new Set([right.toLowerCase()]);
    const wrong = (Array.isArray(r.wrong) ? r.wrong : []).map(str).filter((w) => w && !seen.has(w.toLowerCase()) && !!seen.add(w.toLowerCase())).slice(0, 3);
    if (!right || !wrong.length) return [];
    const options = [right, ...wrong];
    for (let k = options.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [options[k], options[j]] = [options[j], options[k]];
    }
    return [{ ...extra, options, correctIndex: options.indexOf(right) }];
  });
}
