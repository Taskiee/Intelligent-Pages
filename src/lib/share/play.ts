import type { QuizQuestion } from "@/lib/ai/quiz";

/** A quiz a friend can play. It leaves out the owner's answers. */
export type PlayFile = { v: 1; title: string; from: string; questions: QuizQuestion[]; /** Formulas and charts, as pictures. */ pics?: Record<string, string> };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export const playFile = (title: string, from: string, questions: QuizQuestion[], pics: Record<string, string> = {}): PlayFile => ({ v: 1, title, from, questions: questions.map(({ id, prompt, options, correctIndex, explanation, passage, kind, topic, tables, figures, steps }) => ({ id, prompt, options, correctIndex, explanation, kind, ...(passage ? { passage } : {}), ...(topic ? { topic } : {}), ...(tables ? { tables } : {}), ...(figures ? { figures } : {}), ...(steps ? { steps } : {}) })), ...(Object.keys(pics).length ? { pics } : {}) });

/** The file came over a link, so nothing in it is taken on trust. */
export function readPlayFile(raw: unknown): PlayFile | null {
  const f = raw as Partial<PlayFile> | null;
  if (!f || f.v !== 1 || !Array.isArray(f.questions)) return null;
  const pics = Object.fromEntries(Object.entries(f.pics ?? {}).filter(([k, v]) => k.length <= 40 && typeof v === "string" && v.length < 1_500_000 && /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v)).slice(0, 400));
  const questions = f.questions.slice(0, 200).flatMap((q, i): QuizQuestion[] => {
    const options = Array.isArray(q?.options) ? q.options.slice(0, 8).map((o) => text(o, 600)).filter(Boolean) : [];
    if (!text(q?.prompt, 1) || !options.length || !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= options.length) return [];
    const names = (v: unknown) => (Array.isArray(v) ? v : []).map((n) => text(n, 40)).filter((n) => n in pics).slice(0, 10);
    const tables = (Array.isArray(q.tables) ? q.tables : []).slice(0, 5).map((t) => (Array.isArray(t) ? t.slice(0, 40).map((r) => (Array.isArray(r) ? r.slice(0, 12).map((c) => text(c, 200)) : [])) : [])).filter((t) => t.length);
    const steps = (Array.isArray(q.steps) ? q.steps : []).slice(0, 40).flatMap((s: { text?: unknown; pic?: unknown }): ({ text: string } | { pic: string })[] => (text(s?.text, 3000) ? [{ text: text(s.text, 3000) }] : names([s?.pic]).map((pic) => ({ pic }))));
    return [{ ...(text(q.topic, 80) ? { topic: text(q.topic, 80) } : {}), ...(tables.length ? { tables } : {}), ...(names(q.figures).length ? { figures: names(q.figures) } : {}), ...(steps.length ? { steps } : {}), id: `p${i}`, prompt: text(q.prompt, 3000), options, correctIndex: q.correctIndex, explanation: text(q.explanation, 3000), kind: "reasoning", ...(q.passage ? { passage: text(q.passage, 20_000) } : {}) }];
  });
  return questions.length ? { v: 1, title: text(f.title, 200) || "Quiz", from: text(f.from, 60), questions, ...(Object.keys(pics).length ? { pics } : {}) } : null;
}

const FOLDER = "/storage/v1/object/sign/books/";
/** Keeps the storage address out of the link: "…/play#<file>?token=…". */
export const playUrl = (origin: string, signedUrl: string) => `${origin}/play#${signedUrl.split(FOLDER)[1]}`;
/** Only ever reads shared quizzes from this app's own storage, whatever the link says. */
export function playSource(base: string, hash: string): string | null {
  const at = hash.replace(/^#/, "");
  return /^[0-9a-f-]{36}\/shared\/[0-9a-f-]{36}\.json\?token=[\w.-]+$/i.test(at) ? `${base}${FOLDER}${at}` : null;
}
