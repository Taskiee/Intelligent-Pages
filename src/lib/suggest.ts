import { readYouTube } from "./videos";

/** A YouTube result as its card shows it. */
export type FoundVideo = { id: string; title: string; channel: string; length: number; views: number; published: string };
export type Topic = { name: string; query: string };
/** What one book is about, and where to go next from it. `pages` is how many pages it was worked out from. */
export type BookTopics = { topics: Topic[]; more: Topic[]; pages: number; at: string; rough?: boolean };
export type Learning = { topics: Topic[]; key: string; at: string };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Keeps only well-formed topics, once each. */
export function cleanTopics(raw: unknown, most: number): Topic[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : []).flatMap((t): Topic[] => {
    const name = str(t?.name, 48);
    const query = str(t?.query, 90) || name;
    const id = name.toLowerCase();
    if (name.length < 3 || seen.has(id)) return [];
    seen.add(id);
    return [{ name, query }];
  }).slice(0, most);
}

/** Pages spread through a book, so topics cover all of it and not only the start. */
export function spread(pages: number[], most: number): number[] {
  const all = [...new Set(pages)].sort((a, b) => a - b);
  return all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.round((i * (all.length - 1)) / (most - 1))]);
}

/** When no AI answers: the book's own headings, leaving out ones every book has. */
export function roughTopics(title: string, headings: string[]): Topic[] {
  const dull = /^(contents|table of contents|index|preface|foreword|introduction|summary|conclusion|references|bibliography|appendix|acknowledge?ments?|exercises?|questions|notes|glossary|copyright|about the author|learning objectives|key terms)\b/i;
  const names = headings.map((h) => h.replace(/^(chapter|section|part|unit|module)?\s*[\divxlc]+([.:)\-–]|\.\d+)*\s+/i, "").trim()).filter((h) => h.length > 4 && h.length < 48 && h.split(" ").length < 8 && /[a-z]/i.test(h) && !dull.test(h));
  const name = title.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 48);
  return cleanTopics([...names, name].map((n) => ({ name: n, query: `${n} explained` })), 6);
}

const DAY = 86_400_000;
/** Worked out again when it was a guess, came from almost no text, or is a month old. */
export const needsTopics = (t: BookTopics | undefined, now: number) => !t || now - Date.parse(t.at) > (t.rough || t.pages < 4 ? 1 : 30) * DAY;

export type Row = "learning" | "books" | "explore";
/**
 * Topics for the three rows. Nothing appears in two rows, and books take
 * turns, the last opened first.
 */
export function planRows(order: string[], byBook: Record<string, BookTopics>, learning: Topic[]): Record<Row, (Topic & { bookId?: string })[]> {
  const used = new Set<string>();
  const take = (list: (Topic & { bookId?: string })[]) => list.filter((t) => !used.has(t.name.toLowerCase()) && used.add(t.name.toLowerCase()));
  const turns = (of: "topics" | "more") => {
    const lists = order.flatMap((id) => (byBook[id] ? [byBook[id][of].map((t) => ({ ...t, bookId: id }))] : []));
    return Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
  };
  const recent = byBook[order[0]]?.topics.slice(0, 2).map((t) => ({ ...t, bookId: order[0] })) ?? [];
  return { learning: take(learning.length ? learning : recent), books: take(turns("topics")), explore: take(turns("more")) };
}

/** One from each topic in turn, so a row isn't four versions of the same lesson. */
export function mixResults(lists: FoundVideo[][], most: number, skip: Set<string>): FoundVideo[] {
  const out = new Map<string, FoundVideo>();
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)) && out.size < most; i++) for (const l of lists) if (l[i] && !skip.has(l[i].id) && out.size < most) out.set(l[i].id, l[i]);
  return [...out.values()];
}
/** A lesson, not a Short or a day-long stream. */
export const isLesson = (v: FoundVideo) => v.length >= 120 && v.length <= 4 * 3600;

/** PT1H2M3S to seconds. */
export function seconds(iso: string): number {
  const m = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return m ? Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0;
}
export const views = (n: number) => `${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n)} ${n === 1 ? "view" : "views"}`;
export function age(date: string, now = Date.now()): string {
  const days = Math.max(0, Math.floor((now - Date.parse(date)) / DAY));
  const [n, unit] = days >= 365 ? [Math.floor(days / 365), "year"] : days >= 30 ? [Math.floor(days / 30), "month"] : days >= 7 ? [Math.floor(days / 7), "week"] : [days, "day"];
  return n === 0 ? "today" : `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

/** The one box takes a link or words. */
export const readBox = (text: string): { link: true } | { search: string } | { wrong: true } | null => {
  const t = text.trim();
  if (!t) return null;
  if (readYouTube(t)) return { link: true };
  return /^(https?:\/\/|www\.)/i.test(t) || /^(m\.)?(youtube\.com|youtu\.be)\//i.test(t) ? { wrong: true } : { search: t.slice(0, 120) };
};
export const youtubeSearch = (q: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
