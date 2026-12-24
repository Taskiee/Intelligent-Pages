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
  ai?: { options?: boolean; answer?: boolean; explanation?: boolean; unsure?: boolean };
};
export type Concepts = { title: string; points: CardPoint[] };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Drops malformed questions and shuffles options, because models favour certain positions. */
export function cleanQuestions(raw: unknown, range: { from: number; to: number }, random: () => number = Math.random): QuizQuestion[] {
  const items = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  return items.flatMap((q, i): QuizQuestion[] => {
    const prompt = str(q?.prompt);
    const options: string[] = Array.isArray(q?.options) ? q.options.map(str).filter(Boolean) : [];
    const correct = Number(q?.correctIndex);
    if (!prompt || seen.has(prompt.toLowerCase()) || options.length !== 4 || new Set(options.map((o) => o.toLowerCase())).size !== 4 || !Number.isInteger(correct) || correct < 0 || correct > 3) return [];
    if (options.some((o) => /^(all|none|both) of the (above|below)/i.test(o))) return [];
    seen.add(prompt.toLowerCase());
    const order = [0, 1, 2, 3];
    for (let k = 3; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [order[k], order[j]] = [order[j], order[k]];
    }
    const page = Number(q?.page);
    return [{
      id: `q${i + 1}`, prompt, options: order.map((o) => options[o]), correctIndex: order.indexOf(correct),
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
