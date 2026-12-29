import type { QuizQuestion } from "@/lib/ai/quiz";
import { amountOf, typedRight } from "./calc";

export type QuizStyle = "mixed" | "numerical" | "theory";
export type QuizSetup = {
  /** Questions in a quiz made from a book. */
  count: number;
  style: QuizStyle;
  timed: boolean;
  /** Null follows the number of questions. */
  minutes: number | null;
  /** How answers that are numbers are given. */
  entry: "options" | "type";
};
export const USUAL: QuizSetup = { count: 5, style: "mixed", timed: false, minutes: null, entry: "options" };
export const MOST = { questions: 20, minutes: 180 } as const;

/** Sums need working out, so they get twice as long. */
export const suggestedMinutes = (count: number, numerical: boolean) => Math.min(MOST.minutes, Math.max(1, count * (numerical ? 2 : 1)));
export const minutesFor = (s: Pick<QuizSetup, "minutes">, count: number, numerical: boolean) => s.minutes ?? suggestedMinutes(count, numerical);

/** Seconds. `run` tells one attempt from the next. */
export type Timer = { limit: number; used: number; run: number };
export const newTimer = (minutes: number): Timer => ({ limit: minutes * 60, used: 0, run: Date.now() });
export const clock = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds));
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
};

/** The answer is typed: the person chose to, or the paper has no options. */
export const isTyped = (quiz: { entry?: QuizSetup["entry"] }, q: QuizQuestion) => q.options.length < 2 || (quiz.entry === "type" && !!amountOf(q.options[q.correctIndex]));
/** How a typed answer is kept: the right option's place, or -1 when it's wrong. */
export const markTyped = (q: QuizQuestion, text: string) => (typedRight(text, q.options[q.correctIndex], q.options) ? q.correctIndex : -1);
export const isNumber = (text: string) => !!amountOf(text);

/** Some of a paper's questions, in the printed order or mixed. */
export function pickQuestions<T>(items: T[], count: number, mix: boolean, random: () => number = Math.random): T[] {
  if (!mix) return items.slice(0, count);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.slice(0, count);
}
