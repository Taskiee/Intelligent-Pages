/**
 * Two short lists for each book, kept on this device.
 * "unsaved" holds pages AI finished that haven't reached the account yet.
 * "asked" holds pages the server was working on when the book was last open.
 */
type Marks = Record<string, number>;
const read = (key: string): Marks => {
  try {
    const m = JSON.parse(localStorage.getItem(key) ?? "{}");
    return m && typeof m === "object" && !Array.isArray(m) ? m : {};
  } catch {
    return {};
  }
};
const write = (key: string, id: string, at: number | null) => {
  try {
    const m = read(key);
    if (at === null) delete m[id];
    else m[id] = at;
    if (Object.keys(m).length) localStorage.setItem(key, JSON.stringify(m));
    else localStorage.removeItem(key);
  } catch {
    // Storage is off. The page may be asked for once more next time.
  }
};
/** The server gives up on a page after this long. */
export const WORKING_MS = 60_000;

export const unsaved = {
  list: (book: string) => Object.keys(read(`pages-unsaved:${book}`)),
  has: (book: string, id: string) => id in read(`pages-unsaved:${book}`),
  add: (book: string, id: string) => write(`pages-unsaved:${book}`, id, Date.now()),
  remove: (book: string, id: string) => write(`pages-unsaved:${book}`, id, null),
};
export const asked = {
  /** How much longer the server may still be working on it, in ms. */
  left: (book: string, id: string, now = Date.now()) => Math.max(0, (read(`pages-asked:${book}`)[id] ?? 0) + WORKING_MS - now),
  add: (book: string, id: string) => write(`pages-asked:${book}`, id, Date.now()),
  remove: (book: string, id: string) => write(`pages-asked:${book}`, id, null),
  /** Forgets pages that arrived, and ones asked for too long ago. */
  tidy: (book: string, done: (id: string) => boolean) => Object.keys(read(`pages-asked:${book}`)).forEach((id) => (done(id) || !asked.left(book, id)) && write(`pages-asked:${book}`, id, null)),
};
