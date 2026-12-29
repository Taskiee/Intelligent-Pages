import type { QuizQuestion } from "@/lib/ai/quiz";

export type ArcadeQuestion = { id: string; prompt: string; passage?: string; options: string[]; correct: number; explanation: string; hard: boolean; source: string; bookId?: string; page?: number };
export type BankQuiz = { source: string; bookId?: string; questions: QuizQuestion[]; answers: Record<string, number>; submitted?: boolean };
const plain = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
/** Longer ones can't be read in the middle of a game. */
const MOST = { prompt: 460, passage: 500, option: 170 };

/**
 * Every question from saved quizzes, once each. "Hard" ones are those got
 * wrong before. If there are none, it's the longest third.
 */
export function buildBank(quizzes: BankQuiz[], missed: string[]): ArcadeQuestion[] {
  const wrong = new Set(missed.map(plain));
  const out = new Map<string, ArcadeQuestion>();
  for (const quiz of quizzes)
    for (const q of quiz.questions ?? []) {
      // A game can't show a formula or chart cut from a page.
      if (q?.figures?.length) continue;
      if (!q?.prompt || !Array.isArray(q.options) || q.options.length < 2 || !q.options[q.correctIndex]) continue;
      const passage = [q.passage, ...(q.tables ?? []).map((t) => t.map((r) => r.join(" | ")).join("\n"))].filter(Boolean).join("\n\n") || undefined;
      if (q.prompt.length > MOST.prompt || (passage?.length ?? 0) > MOST.passage || q.options.some((o) => o.length > MOST.option)) continue;
      const id = plain(q.prompt);
      const mine = quiz.answers?.[q.id];
      if (mine !== undefined && mine !== q.correctIndex) wrong.add(id);
      if (!out.has(id)) out.set(id, { id, prompt: q.prompt, passage, options: q.options, correct: q.correctIndex, explanation: q.explanation ?? "", hard: false, source: quiz.source, bookId: quiz.bookId, page: q.page });
    }
  const all = [...out.values()];
  all.forEach((q) => (q.hard = wrong.has(q.id)));
  if (all.length > 2 && !all.some((q) => q.hard)) [...all].sort((a, b) => b.prompt.length - a.prompt.length).slice(0, Math.ceil(all.length / 3)).forEach((q) => (q.hard = true));
  return all;
}

export type Asked = ArcadeQuestion & { /** Shuffled, so a place can't be learned instead of the answer. */ shown: { text: string; right: boolean }[] };
/** Deals questions without repeating one until the rest have been used. A missed one comes back sooner. */
export class Deck {
  private waiting: ArcadeQuestion[] = [];
  private last = "";
  constructor(private all: ArcadeQuestion[], private random: () => number = Math.random) {}
  private shuffle<T>(items: T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  next(hard: boolean): Asked {
    if (!this.waiting.length) {
      this.waiting = this.shuffle(this.all);
      if (this.waiting.length > 1 && this.waiting[0].id === this.last) this.waiting.push(this.waiting.shift()!);
    }
    const at = Math.max(0, this.waiting.findIndex((q) => q.hard === hard && (q.id !== this.last || this.waiting.length === 1)));
    const [q] = this.waiting.splice(at, 1);
    this.last = q.id;
    return { ...q, shown: this.shuffle(q.options.map((text, i) => ({ text, right: i === q.correct }))) };
  }
  again(q: ArcadeQuestion) {
    const { id } = q;
    const back = this.all.find((x) => x.id === id);
    if (back && !this.waiting.some((x) => x.id === id)) this.waiting.splice(Math.min(this.waiting.length, 4), 0, { ...back, hard: true });
  }
}
