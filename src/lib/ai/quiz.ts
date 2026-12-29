import type { CardPoint } from "@/lib/study/rules";

export type QuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  page?: number;
  /** "text-based" questions are made without AI and are labelled as basic practice. */
  kind: "reasoning" | "text-based";
  /** A case or passage to read first (uploaded papers). */
  passage?: string;
  /** Which parts AI supplied because the uploaded file didn't have them. */
  ai?: { options?: boolean; answer?: boolean; explanation?: boolean; unsure?: boolean; /** A number AI read isn't in the file. */ numbers?: boolean };
  /** "Bond pricing", when the question has a title. */
  topic?: string;
  tables?: string[][][];
  /** Names of pictures of the page: charts and formulas the question needs. */
  figures?: string[];
  /** The worked answer in order, with formulas as pictures. `explanation` holds its words alone. */
  steps?: ({ text: string } | { pic: string; alt?: string })[];
  /** What the formula for the answer really gives, and whether that's the answer marked right. */
  check?: { value: string; ok: boolean };
};
export type Concepts = { title: string; points: CardPoint[] };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Drops malformed questions and shuffles options, because models favour certain positions. */
/** `free` is for a reader's own prompt, which may ask for true or false, cases, or options that refer to each other. */
export function cleanQuestions(raw: unknown, range: { from: number; to: number }, random: () => number = Math.random, free = false): QuizQuestion[] {
  const items = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  return items.flatMap((q, i): QuizQuestion[] => {
    const prompt = str(q?.prompt);
    const options: string[] = Array.isArray(q?.options) ? q.options.map(str).filter(Boolean) : [];
    const correct = Number(q?.correctIndex);
    if (!prompt || seen.has(prompt.toLowerCase()) || (free ? options.length < 2 || options.length > 6 : options.length !== 4) || new Set(options.map((o) => o.toLowerCase())).size !== options.length || !Number.isInteger(correct) || correct < 0 || correct >= options.length) return [];
    if (!free && options.some((o) => /^(all|none|both) of the (above|below)/i.test(o))) return [];
    seen.add(prompt.toLowerCase());
    const order = options.map((_, k) => k);
    // "Both A and B", "All of the above" and True or False only make sense in the order given.
    const fixed = free && (options.length < 3 || options.some((o) => /\b(above|below)\b|\b(both|only|neither)\b.*\b([A-F]|[IV]+|[1-6])\b|\bassertion\b|\breason\b/i.test(o)));
    for (let k = fixed ? 0 : order.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [order[k], order[j]] = [order[j], order[k]];
    }
    const page = Number(q?.page);
    const passage = free ? str(q?.passage).slice(0, 4000) : "";
    return [{
      ...(passage ? { passage } : {}), id: `q${i + 1}`, prompt, options: order.map((o) => options[o]), correctIndex: order.indexOf(correct),
      explanation: str(q?.explanation), kind: "reasoning",
      ...(Number.isInteger(page) && page >= range.from && page <= range.to ? { page } : {}),
    }];
  });
}

export function cleanConcepts(raw: unknown): Concepts | null {
  const r = raw as { title?: unknown; points?: unknown } | null;
  const points = (Array.isArray(r?.points) ? r!.points : []).map((p) => str(p)).filter(Boolean).slice(0, 10).map((text) => ({ text }));
  return points.length >= 3 ? { title: str(r?.title) || "Key concepts", points } : null;
}

/** Fits pages into a budget by trimming each page evenly, so late pages aren't dropped. */
export function fitPages(pages: { page: number; text: string }[], budget: number): string {
  const total = pages.reduce((n, p) => n + p.text.length, 0);
  const share = total > budget ? budget / total : 1;
  return pages.map((p) => `[Page ${p.page}]\n${share < 1 ? p.text.slice(0, Math.floor(p.text.length * share)) : p.text}`).join("\n\n");
}
