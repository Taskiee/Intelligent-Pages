/** Highlights are saved as words, not positions, so they survive switching between Standard, Ebook and Gemini text. */
export type Bookmark = { page: number; label: string; at: string };
export type Highlight = { id: string; page: number; text: string; /** The words just before it, to tell repeats apart. */ before: string; at: string; /** Missing on highlights made before there were colours, which are yellow. */ color?: MarkColor };

export const MARK_COLORS = ["yellow", "red", "green", "blue", "purple"] as const;
export type MarkColor = (typeof MARK_COLORS)[number];
/** What each colour means. */
export type MarkKey = Record<MarkColor, string>;
export const FIRST_KEY: MarkKey = { yellow: "Important", red: "Revise", green: "Definition", blue: "Numbers", purple: "Example" };
export const colorOf = (h: Highlight): MarkColor => (h.color && MARK_COLORS.includes(h.color) ? h.color : "yellow");
/** Tidies typed names. One left empty goes back to its colour's name. */
export const cleanKey = (key: Partial<MarkKey>): MarkKey =>
  Object.fromEntries(MARK_COLORS.map((c) => [c, (key[c] ?? "").replace(/\s+/g, " ").trim().slice(0, 24) || c[0].toUpperCase() + c.slice(1)])) as MarkKey;

const bare = (s: string) => s.normalize("NFC").replace(/[\s\u00ad-]+/gu, "").toLowerCase();

/** Where a quote sits in some text, ignoring spaces, line breaks and hyphens. */
export function findQuote(text: string, quote: string, before = ""): { start: number; end: number } | null {
  const want = bare(quote);
  if (!want) return null;
  const at: number[] = [];
  let flat = "";
  for (let i = 0; i < text.length; i++) {
    const c = bare(text[i]);
    if (c) {
      flat += c;
      for (let k = 0; k < c.length; k++) at.push(i);
    }
  }
  const lead = bare(before);
  let found = -1;
  let best = -1;
  for (let i = flat.indexOf(want); i >= 0; i = flat.indexOf(want, i + 1)) {
    let same = 0;
    while (same < lead.length && i - 1 - same >= 0 && flat[i - 1 - same] === lead[lead.length - 1 - same]) same++;
    if (same > best) [best, found] = [same, i];
  }
  return found < 0 ? null : { start: at[found], end: at[found + want.length - 1] + 1 };
}
export const sameWords = (a: string, b: string) => bare(a) === bare(b);
/** A selection inside a highlight, or around it. */
export const overlaps = (h: Highlight, page: number, text: string) => h.page === page && (bare(h.text).includes(bare(text)) || bare(text).includes(bare(h.text)));
