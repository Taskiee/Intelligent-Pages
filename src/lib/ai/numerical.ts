import { amountOf, tryCalculate, writeAmount } from "@/lib/quiz/calc";
import type { QuizQuestion } from "./quiz";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
/** Constants that needn't be printed in a question: days, months, and the 1 in (1 + r). */
const USUAL = new Set([0, 1, 2, 4, 12, 30, 52, 100, 360, 365, 1000, 10_000]);
const SCALE: Record<string, number> = { crore: 1e7, lakh: 1e5, lac: 1e5, million: 1e6, billion: 1e9, thousand: 1e3 };

/** Every number a formula uses should be in the question, or the reader couldn't have worked it out. */
export function usesGiven(calc: string, question: string): boolean {
  const given = new Set<number>();
  for (const m of question.replace(/[−–]/g, "-").matchAll(/(\d+(?:,\d{2,3})+|\d+)(\.\d+)?\s*(crore|lakh|lac|million|billion|thousand|bps|basis points?)?/gi)) {
    const n = Number(m[1].replace(/,/g, "") + (m[2] ?? ""));
    const by = SCALE[(m[3] ?? "").toLowerCase()];
    [n, n / 100, n / 10_000, ...(by ? [n * by] : [])].forEach((x) => given.add(Number(x.toPrecision(10))));
  }
  // Powers of ten only turn crores and lakhs into rupees.
  const used = Array.from(calc.replace(/\b10\^\d+/g, "1").matchAll(/(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)\s*(%?)/gi));
  return used.map((m) => ({ n: Number(m[1]), rate: !!m[2] })).every(({ n, rate }) => (!rate && (USUAL.has(n) || /^10*$/.test(String(n)))) || given.has(Number(n.toPrecision(10))) || (n < 1 && [1 + n, 1 - n].some((x) => given.has(x))) || (n > 1 && n < 2 && given.has(Number((n - 1).toPrecision(10)))));
}

/**
 * Numerical questions. AI writes the problem and the formulas, and every
 * number shown as an answer is worked out here from those formulas.
 */
export function cleanNumericals(raw: unknown, range: { from: number; to: number }, random: () => number = Math.random): QuizQuestion[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : []).flatMap((q: Record<string, unknown>, n): QuizQuestion[] => {
    const prompt = str(q?.prompt);
    const calc = str(q?.calc);
    const unit = str(q?.unit);
    const right = tryCalculate(calc);
    if (!prompt || right === null || seen.has(prompt.toLowerCase())) return [];
    const rows = (Array.isArray(q.table) ? q.table : []).map((r) => (Array.isArray(r) ? r.map(str) : [])).filter((r) => r.length > 1);
    const table = rows.length > 1 && rows.every((r) => r.length === rows[0].length) ? rows : null;
    if (!usesGiven(calc, `${prompt} ${table?.flat().join(" ") ?? ""}`)) return [];
    const decimals = Number.isInteger(q.decimals) ? Math.min(4, Math.max(0, q.decimals as number)) : 2;
    const answer = writeAmount(right, unit, decimals);
    const own = amountOf(answer);
    if (!own || (own.value === 0 && right !== 0)) return [];
    const options = [answer];
    const slips: string[] = [];
    (Array.isArray(q.wrong) ? q.wrong : []).forEach((w: Record<string, unknown>) => {
      const value = tryCalculate(str(w?.calc));
      if (value === null || options.length === 4) return;
      const text = writeAmount(value, unit, decimals);
      if (options.includes(text)) return;
      options.push(text);
      if (str(w.why)) slips.push(`${text}: ${str(w.why)}`);
    });
    if (options.length < 3) return [];
    seen.add(prompt.toLowerCase());
    for (let k = options.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [options[k], options[j]] = [options[j], options[k]];
    }
    const page = Number(q.page);
    const why = [str(q.why), str(q.formula), `Excel: ${calc.startsWith("=") ? calc : `=${calc}`}, which gives ${answer}.`, slips.length && `Where the other options come from:\n${slips.join("\n")}`].filter(Boolean).join("\n");
    return [{
      id: `q${n + 1}`, prompt, options, correctIndex: options.indexOf(answer), explanation: why, kind: "reasoning", check: { value: answer, ok: true },
      ...(str(q.topic) ? { topic: str(q.topic).slice(0, 80) } : {}), ...(table ? { tables: [table] } : {}),
      ...(Number.isInteger(page) && page >= range.from && page <= range.to ? { page } : {}),
    }];
  });
}
