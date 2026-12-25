import type { QuizQuestion } from "@/lib/ai/quiz";

/** A quiz a friend can play. It leaves out the owner's answers. */
export type PlayFile = { v: 1; title: string; from: string; questions: QuizQuestion[] };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export const playFile = (title: string, from: string, questions: QuizQuestion[]): PlayFile => ({ v: 1, title, from, questions: questions.map(({ id, prompt, options, correctIndex, explanation, passage, kind }) => ({ id, prompt, options, correctIndex, explanation, kind, ...(passage ? { passage } : {}) })) });

/** The file came over a link, so nothing in it is taken on trust. */
export function readPlayFile(raw: unknown): PlayFile | null {
  const f = raw as Partial<PlayFile> | null;
  if (!f || f.v !== 1 || !Array.isArray(f.questions)) return null;
  const questions = f.questions.slice(0, 200).flatMap((q, i): QuizQuestion[] => {
    const options = Array.isArray(q?.options) ? q.options.slice(0, 8).map((o) => text(o, 600)).filter(Boolean) : [];
    if (!text(q?.prompt, 1) || options.length < 2 || !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= options.length) return [];
    return [{ id: `p${i}`, prompt: text(q.prompt, 3000), options, correctIndex: q.correctIndex, explanation: text(q.explanation, 3000), kind: "reasoning", ...(q.passage ? { passage: text(q.passage, 20_000) } : {}) }];
  });
  return questions.length ? { v: 1, title: text(f.title, 200) || "Quiz", from: text(f.from, 60), questions } : null;
}

const FOLDER = "/storage/v1/object/sign/books/";
/** Keeps the storage address out of the link: "…/play#<file>?token=…". */
export const playUrl = (origin: string, signedUrl: string) => `${origin}/play#${signedUrl.split(FOLDER)[1]}`;
/** Only ever reads shared quizzes from this app's own storage, whatever the link says. */
export function playSource(base: string, hash: string): string | null {
  const at = hash.replace(/^#/, "");
  return /^[0-9a-f-]{36}\/shared\/[0-9a-f-]{36}\.json\?token=[\w.-]+$/i.test(at) ? `${base}${FOLDER}${at}` : null;
}
