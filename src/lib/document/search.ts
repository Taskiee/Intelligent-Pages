/** Finding words, and the passages that answer a question, across a whole book. */
export type PageText = { page: number; text: string };
export type Hit = { page: number; before: string; match: string; after: string };

/** Lower case without accents, keeping one output character per input character so positions still match. */
export const fold = (s: string) =>
  Array.from(s.normalize("NFC"), (c) => {
    const f = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return f.length === c.length ? f : c.length === 1 ? (f[0] ?? c) : c;
  }).join("").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s/g, " ");

/** Text as people would search it: words split over two lines are joined. */
export const cleanText = (s: string) => s.normalize("NFC").replace(/(\p{L})[-\u00ad]\s*\n\s*(?=\p{Ll})/gu, "$1").replace(/\s+/g, " ").trim();

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const AROUND = 60;
export const MAX_HITS = 200;

function hitAt(page: number, text: string, at: number, length: number): Hit {
  const from = Math.max(0, at - AROUND);
  const to = Math.min(text.length, at + length + AROUND);
  return {
    page,
    before: (from ? "…" : "") + text.slice(from, at).replace(from ? /^\S*\s/ : /^/, ""),
    match: text.slice(at, at + length),
    after: text.slice(at + length, to).replace(to < text.length ? /\s\S*$/ : /$/, "") + (to < text.length ? "…" : ""),
  };
}

/** Exact phrases first. When there are none, pages that contain every word. */
export function searchPages(pages: PageText[], query: string): { hits: Hit[]; exact: boolean; more: boolean } {
  const q = fold(query).trim().replace(/ +/g, " ");
  if (q.length < 2) return { hits: [], exact: true, more: false };
  const hits: Hit[] = [];
  // Short words match from their start, so "tax" doesn't find "syntax".
  const start = (w: string) => (/^[\p{L}\p{N}]/u.test(w) ? "(?<![\\p{L}\\p{N}\\p{M}])" : "");
  const phrase = new RegExp(start(q) + escape(q), "gu");
  for (const { page, text } of pages) {
    const f = fold(text);
    for (const m of f.matchAll(phrase)) {
      if (hits.length >= MAX_HITS) return { hits, exact: true, more: true };
      hits.push(hitAt(page, text, m.index, m[0].length));
    }
  }
  const words = q.split(" ").filter((w) => w.length > 1);
  if (hits.length || words.length < 2) return { hits, exact: true, more: false };
  const each = words.map((w) => new RegExp(start(w) + escape(w), "u"));
  for (const { page, text } of pages) {
    const f = fold(text);
    const found = each.map((r) => r.exec(f));
    if (found.some((m) => !m)) continue;
    if (hits.length >= MAX_HITS) return { hits, exact: false, more: true };
    const longest = found.reduce((a, b) => (b![0].length > a![0].length ? b : a))!;
    hits.push(hitAt(page, text, longest.index, longest[0].length));
  }
  return { hits, exact: false, more: false };
}

// ── Passages for a question ──────────────────────────────────────────────────

const STOP = new Set("a an and are as at be been but by can could did do does explain explained explains for from had has have how i in is it its me of on or say says should so tell that the their them there these they this to was we were what when where which who why will with would you your about author book chapter page discuss discussed mention mentioned mentions according और का की के को है हैं में से पर यह क्या कैसे कहाँ que el la los las de en y un una es qué cómo dónde le les des et est".split(" "));
/** A light cut of word endings, so "explains" and "explained" count as one word. */
const stem = (w: string) => (/^[a-z]+$/.test(w) && w.length > 4 ? w.replace(/(ations?|ings?|edly|ed|ies|es|s)$/, "") : w);
export const keywords = (s: string) => (fold(s).match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) ?? []).filter((w) => !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem);

function chunks(pages: PageText[], size: number): PageText[] {
  return pages.flatMap(({ page, text }) => {
    const out: PageText[] = [];
    let current = "";
    for (const sentence of text.match(/[^.!?।]+[.!?।]*\s*/g) ?? []) {
      if (current && current.length + sentence.length > size) {
        out.push({ page, text: current.trim() });
        current = "";
      }
      current += sentence.slice(0, size);
    }
    if (current.trim()) out.push({ page, text: current.trim() });
    return out;
  });
}
const OVERVIEW = /\b(summar|overview|main (idea|point|theme|argument)s?|whole book|entire book|this book about|book (is )?about|key takeaways?)|सारांश/i;

/** The passages most likely to answer a question, in page order. Questions about the whole book get samples from all of it. */
export function passagesFor(pages: PageText[], question: string, count = 9, size = 750): PageText[] {
  const all = chunks(pages, size);
  const spread = () => {
    const full = pages.filter((p) => p.text.length > 150);
    const step = Math.max(1, full.length / count);
    return Array.from({ length: Math.min(count, full.length) }, (_, i) => full[Math.floor(i * step)]).map((p) => ({ page: p.page, text: p.text.slice(0, size) }));
  };
  if (OVERVIEW.test(question)) return spread();
  const terms = Array.from(new Set(keywords(question)));
  if (!terms.length || !all.length) return [];
  const words = all.map((c) => keywords(c.text));
  const average = words.reduce((n, w) => n + w.length, 0) / words.length || 1;
  const inHow = new Map(terms.map((t) => [t, words.filter((w) => w.includes(t)).length]));
  const near = (w: string, t: string) => w === t || (t.length > 4 && w.startsWith(t));
  return all
    .map((c, i) => {
      const seen = words[i];
      const score = terms.reduce((sum, t) => {
        const n = seen.filter((w) => near(w, t)).length;
        if (!n) return sum;
        const rare = Math.log(1 + (all.length - (inHow.get(t) ?? 0) + 0.5) / ((inHow.get(t) ?? 0) + 0.5));
        return sum + (rare * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * seen.length) / average));
      }, 0);
      return { c, score };
    })
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, count).map((x) => x.c)
    .sort((a, b) => a.page - b.page);
}
