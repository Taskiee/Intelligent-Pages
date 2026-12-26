import type { SavedQuiz } from "@/hooks/useQuiz";
import { cleanQuestions, type QuizQuestion } from "@/lib/ai/quiz";
import { cleanTopics, type Topic } from "./suggest";

/** What AI made of one video. `quiz` also holds the reader's answers. */
export type Part = { t: number; title: string };
export type LessonFacts = { questions: QuizQuestion[]; parts: Part[]; terms: Topic[] };
export type Lesson = { title: string; parts: Part[]; terms: Topic[]; quiz: SavedQuiz; at: string };

/** Shorter is a clip. Longer would use up the free AI allowance in one go. */
export const LESSON_SECONDS = { least: 120, most: 90 * 60 };
export const canStudy = (seconds: number) => seconds >= LESSON_SECONDS.least && seconds <= LESSON_SECONDS.most;

/** 75, "75", "1:15" or "1:01:15" to seconds. */
export function toSeconds(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  if (typeof v !== "string" || !/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(v.trim())) return null;
  return Math.floor(v.trim().split(":").reduce((n, p) => n * 60 + Number(p), 0));
}
export function cleanParts(raw: unknown, length: number): Part[] {
  const out = (Array.isArray(raw) ? raw : []).flatMap((p): Part[] => {
    const t = toSeconds(p?.t);
    const title = typeof p?.title === "string" ? p.title.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    return t === null || !title || t > length ? [] : [{ t, title }];
  }).sort((a, b) => a.t - b.t);
  // Two within a few seconds are the same moment.
  return out.filter((p, i) => !i || p.t - out[i - 1].t >= 8).slice(0, 10);
}
export function cleanLesson(raw: unknown, length: number): LessonFacts {
  const r = raw as { questions?: unknown; moments?: unknown; terms?: unknown } | null;
  const questions = cleanQuestions(r?.questions, { from: 0, to: 0 }).slice(0, 5);
  if (questions.length < 3) throw new Error("too few questions");
  return { questions, parts: cleanParts(r?.moments, length), terms: cleanTopics(r?.terms, 5) };
}

// ── Watching ─────────────────────────────────────────────────────────────────

/** How much of a video has to be played to count as watched. */
const SHARE = 0.8;
/**
 * Seconds really played since the last look. Jumping ahead adds nothing, and
 * playing at double speed counts in full.
 */
export const played = (from: number, to: number, wall: number) => (to > from && to - from <= wall * 2.2 + 1 ? to - from : 0);
export const leftToEarn = (seen: number, length: number) => Math.max(0, Math.ceil(length * SHARE - seen));

export type PageHit = { bookId: string; page: number; text: string; score: number };
const plain = (s: string) => s.toLowerCase();
/** Pages that mention the most of a lesson's terms, at most two from a book. */
export function bestPages(rows: { book_id: string; page_number: number; content: string }[], terms: string[], most = 4): PageHit[] {
  const pages = new Map<string, PageHit>();
  for (const r of rows) {
    const text = plain(r.content);
    const hits = terms.map((t) => text.split(plain(t)).length - 1);
    const score = hits.filter(Boolean).length * 10 + Math.min(9, hits.reduce((a, b) => a + b, 0));
    const first = terms[hits.findIndex(Boolean)];
    if (!first) continue;
    const at = text.indexOf(plain(first));
    const start = Math.max(0, r.content.lastIndexOf(" ", Math.max(0, at - 40)));
    const id = `${r.book_id} ${r.page_number}`;
    if ((pages.get(id)?.score ?? 0) < score) pages.set(id, { bookId: r.book_id, page: r.page_number, score, text: `${start ? "…" : ""}${r.content.slice(start, start + 130).replace(/\s+/g, " ").trim()}…` });
  }
  const taken = new Map<string, number>();
  return [...pages.values()].sort((a, b) => b.score - a.score || a.page - b.page).filter((p) => (taken.set(p.bookId, (taken.get(p.bookId) ?? 0) + 1), taken.get(p.bookId)! <= 2)).slice(0, most);
}

// ── Transcript ───────────────────────────────────────────────────────────────

export type Line = { t: number; text: string };
/** `upTo` is how far into the video it has been written. */
export type Transcript = { title: string; lines: Line[]; upTo: number };
/** Written a piece at a time, so the start can be read while the rest is on its way. */
export const PIECE = 15 * 60;

/** AI may count a piece's times from the start of the video or of the piece. Both end up as video times. */
export function cleanLines(raw: unknown, from: number, to: number): Line[] {
  const lines = (Array.isArray(raw) ? raw : []).flatMap((l): Line[] => {
    const t = toSeconds(l?.t);
    const text = typeof l?.text === "string" ? l.text.replace(/\s+/g, " ").trim() : "";
    return t === null || !text ? [] : [{ t, text }];
  });
  const fromPiece = from > 0 && lines.length > 0 && lines.filter((l) => l.t < from - 5).length > lines.length / 2;
  let last = from;
  return lines.map((l) => ({ ...l, t: l.t + (fromPiece ? from : 0) })).filter((l) => l.t >= from - 5 && l.t <= to + 5).map((l) => ({ ...l, t: (last = Math.max(last, Math.min(l.t, to))) }));
}
/** The line being spoken. */
export const lineAt = (lines: Line[], t: number) => lines.reduce((at, l, i) => (l.t <= t + 0.4 ? i : at), -1);
export const transcriptText = (tr: Transcript, clock: (s: number) => string) => tr.lines.map((l) => `${clock(l.t)}  ${l.text}`).join("\n");

/** What to search for when a video was added by its link: its title without the channel's decoration. */
export const titleTopic = (title: string) => (title.split(/\s[|–—•]\s|\s-\s/)[0].replace(/[#"“”]|\p{Extended_Pictographic}/gu, " ").replace(/\s+/g, " ").trim() || title).slice(0, 80);
