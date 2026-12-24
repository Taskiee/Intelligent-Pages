/** How far through a book you are: the page you're on out of the total. Page 42 of 320 is 13%. */
export function percentRead(page: number, pageCount: number): number {
  if (pageCount < 1 || page <= 1) return pageCount === 1 ? 100 : 0;
  // Only the last page is 100%, however long the book.
  return page >= pageCount ? 100 : Math.min(99, Math.max(1, Math.round((page / pageCount) * 100)));
}

/** A readable title from a file name: no underscores, no brackets left hanging. */
export function titleFromFile(name: string): string {
  let t = name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  for (const [open, close] of [["(", ")"], ["[", "]"]]) {
    const count = (c: string) => t.split(c).length - 1;
    if (count(open) !== count(close)) t = t.split(open).join(" ").split(close).join(" ").replace(/\s+/g, " ").trim();
  }
  return t || "Untitled";
}
