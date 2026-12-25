import type { Book } from "@/lib/types/database.types";
import { percentRead } from "@/lib/progress";

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
/** True when every word typed is somewhere in the text, in any order. */
export const matches = (text: string, query: string) => {
  const at = plain(text);
  return plain(query).split(/\s+/).filter(Boolean).every((w) => at.includes(w));
};

export type Finder = { query: string; format: string; progress: string; sort: string };
export const NO_FILTER: Finder = { query: "", format: "", progress: "", sort: "opened" };
export const isFiltering = (f: Finder) => !!(f.query.trim() || f.format || f.progress || f.sort !== NO_FILTER.sort);

/** Books come in last opened first, which is the order kept when nothing else is chosen. */
export function findBooks(books: Book[], f: Finder): Book[] {
  const kind = (b: Book) => (b.format === "doc" || b.format === "docx" ? "word" : b.format);
  const state = (b: Book) => (b.last_page <= 1 && b.page_count > 1 ? "new" : percentRead(b.last_page, b.page_count) >= 100 ? "finished" : "reading");
  const found = books.filter((b) => matches(b.title, f.query) && (!f.format || kind(b) === f.format) && (!f.progress || state(b) === f.progress));
  if (f.sort === "title") found.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
  if (f.sort === "added") found.sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (f.sort === "long") found.sort((a, b) => b.page_count - a.page_count);
  return found;
}
