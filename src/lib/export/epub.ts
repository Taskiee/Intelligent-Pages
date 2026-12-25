import type { DocElement, OutlineItem } from "@/lib/document/model";
import { joinText } from "@/lib/document/tidy";

export type EbookPage = { page: number; elements: DocElement[] };
export type EbookImage = { name: string; data: Uint8Array | ArrayBuffer | string; base64?: boolean };
type Book = { title: string; id: string; language?: string; cover?: EbookImage; modified?: Date };
/** Pictures cut from the original page, by `page:elementId`. */
export type Pictures = Map<string, EbookImage>;

export const xml = (s: string) =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const type = (name: string) => (name.endsWith(".png") ? "image/png" : "image/jpeg");

type Piece = DocElement & { page: number; starts: number[] };
/** One flowing text: page headers go, and a paragraph cut by a page turn is joined again. */
export function flowPages(pages: EbookPage[]): Piece[] {
  const out: Piece[] = [];
  for (const { page, elements } of pages) {
    let starts = [page];
    const body = elements.filter((e) => e.type !== "furniture" && (e.text.trim() || e.rows || e.type === "figure"));
    body.forEach((e, i) => {
      // Footnotes sit between the two halves of a paragraph.
      let k = out.length - 1;
      while (k >= 0 && out[k].type === "footnote" && out[k].page === page - 1) k--;
      const before = out[k];
      if (i === 0 && e.type === "paragraph" && before?.type === "paragraph" && before.page === page - 1 && !/[.!?:;"”’)\]]\s*$/.test(before.text) && /^[\p{Ll}\d(]/u.test(e.text.trim())) {
        before.text = joinText([before.text.trim(), e.text.trim()]);
        before.starts = [...before.starts, ...starts];
      } else out.push({ ...e, page, starts });
      starts = [];
    });
    if (!body.length && out.length) out[out.length - 1].starts = [...out[out.length - 1].starts, page];
  }
  return out;
}

type Chapter = { title: string; pieces: Piece[]; sections: { title: string; id: string }[] };
/** Chapters come from the file's own contents list, or else from its main headings. */
export function splitChapters(pieces: Piece[], outline: OutlineItem[], title: string): Chapter[] {
  const top = outline.length ? Math.min(...outline.map((o) => o.level)) : 0;
  const listed = outline.filter((o) => o.level === top);
  const same = (a: string, b: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const headings = pieces.filter((p) => p.type === "heading");
  const main = headings.length ? Math.min(...headings.map((h) => h.level ?? 2)) : 0;
  const useList = listed.length > 1;
  const chapters: Chapter[] = [];
  let next = 0;
  pieces.forEach((p, i) => {
    let begins: string | null = null;
    if (useList) {
      const o = listed[next];
      // The matching heading, or the top of its page when the heading wasn't recognised.
      const here = o && p.page >= o.page && (p.page > o.page || (p.type === "heading" && same(p.text, o.title)) || (pieces[i - 1]?.page !== p.page && !pieces.some((x) => x.page === o.page && x.type === "heading" && same(x.text, o.title))));
      if (here) {
        begins = o.title;
        next++;
      }
    } else if (p.type === "heading" && (p.level ?? 2) === main) begins = p.text;
    if (begins !== null || !chapters.length) chapters.push({ title: begins ?? title, pieces: [], sections: [] });
    const chapter = chapters[chapters.length - 1];
    chapter.pieces.push(p);
    if (p.type === "heading" && !same(p.text, chapter.title)) chapter.sections.push({ title: p.text, id: idOf(p) });
  });
  return chapters;
}
const idOf = (p: Piece) => `p${p.page}-${p.id.replace(/[^\w-]/g, "_")}`;

function render(p: Piece, pictures: Pictures): string {
  const marks = p.starts.map((n) => `<span epub:type="pagebreak" id="page-${n}" title="${n}"></span>`).join("");
  const picture = pictures.get(`${p.page}:${p.id}`);
  const text = xml(p.text);
  const id = ` id="${idOf(p)}"`;
  if (p.type === "heading") return `<h${Math.min(3, p.level ?? 2)}${id}>${marks}${text}</h${Math.min(3, p.level ?? 2)}>`;
  if (picture) return `<div class="figure"${id}>${marks}<img src="images/${picture.name}" alt="${text || "Picture from the original page"}"/></div>`;
  if (p.rows) return `${marks && `<div>${marks}</div>`}<table${id}>${p.rows.map((r, i) => `<tr>${r.map((c) => (p.hasHeader && i === 0 ? `<th>${xml(c)}</th>` : `<td>${xml(c)}</td>`)).join("")}</tr>`).join("")}</table>`;
  if (p.type === "figure") return text ? `<p class="caption"${id}>${marks}[Picture: ${text}]</p>` : marks && `<div>${marks}</div>`;
  const kind = { list_item: "item", caption: "caption", footnote: "note", equation: "equation" }[p.type as string];
  return `<p${kind ? ` class="${kind}"` : ""}${id}>${marks}${text}</p>`;
}

const CSS = `body{line-height:1.5;margin:0 4%}h1,h2,h3{line-height:1.25;page-break-after:avoid;break-after:avoid;margin:1.4em 0 .6em}p{margin:0 0 .8em}.item{margin-left:1.4em;text-indent:-1em}.caption{font-size:.88em;text-align:center}.note{font-size:.88em;border-top:1px solid;padding-top:.4em}.equation,.figure{text-align:center;margin:1em 0}img{max-width:100%}table{border-collapse:collapse;margin:1em 0;font-size:.9em}td,th{border:1px solid;padding:.3em .5em;text-align:left;vertical-align:top}`;
const doc = (title: string, body: string, lang: string) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}"><head><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${body}</body></html>`;

/** Every file of an EPUB 3 book, with a contents list older readers understand too. */
export function epubFiles(book: Book, pages: EbookPage[], outline: OutlineItem[], pictures: Pictures = new Map()): { path: string; data: string | EbookImage }[] {
  const lang = book.language ?? "en";
  const chapters = splitChapters(flowPages(pages), outline, book.title);
  const file = (i: number) => `chapter-${i + 1}.xhtml`;
  const images = Array.from(new Map(Array.from(pictures.values()).map((x) => [x.name, x])).values());
  const id = `urn:uuid:${book.id}`;
  const numbered = pages.map((p) => p.page);
  const where = new Map<number, string>();
  chapters.forEach((c, i) => c.pieces.forEach((p) => p.starts.forEach((n) => where.set(n, file(i)))));
  let order = 0;
  const point = (title: string, src: string, inner = "") => `<navPoint id="n${++order}" playOrder="${order}"><navLabel><text>${xml(title)}</text></navLabel><content src="${src}"/>${inner}</navPoint>`;

  return [
    { path: "META-INF/container.xml", data: `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>` },
    { path: "OEBPS/content.opf", data: `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="${lang}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${xml(book.title)}</dc:title><dc:language>${lang}</dc:language><meta property="dcterms:modified">${(book.modified ?? new Date()).toISOString().slice(0, 19)}Z</meta>${book.cover ? `<meta name="cover" content="cover"/>` : ""}</metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>${book.cover ? `<item id="cover" href="images/${book.cover.name}" media-type="${type(book.cover.name)}" properties="cover-image"/>` : ""}${images.map((x, i) => `<item id="img${i + 1}" href="images/${x.name}" media-type="${type(x.name)}"/>`).join("")}${chapters.map((_, i) => `<item id="c${i + 1}" href="${file(i)}" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine toc="ncx">${chapters.map((_, i) => `<itemref idref="c${i + 1}"/>`).join("")}</spine></package>` },
    { path: "OEBPS/nav.xhtml", data: doc("Contents", `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${chapters.map((c, i) => `<li><a href="${file(i)}">${xml(c.title)}</a>${c.sections.length ? `<ol>${c.sections.map((s) => `<li><a href="${file(i)}#${s.id}">${xml(s.title)}</a></li>`).join("")}</ol>` : ""}</li>`).join("")}</ol></nav><nav epub:type="page-list" hidden="hidden"><ol>${numbered.filter((n) => where.has(n)).map((n) => `<li><a href="${where.get(n)}#page-${n}">${n}</a></li>`).join("")}</ol></nav>`, lang) },
    { path: "OEBPS/toc.ncx", data: `<?xml version="1.0" encoding="utf-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${id}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>${xml(book.title)}</text></docTitle><navMap>${chapters.map((c, i) => point(c.title, file(i))).join("")}</navMap></ncx>` },
    { path: "OEBPS/style.css", data: CSS },
    ...chapters.map((c, i) => ({ path: `OEBPS/${file(i)}`, data: doc(c.title, c.pieces.map((p) => render(p, pictures)).join("\n"), lang) })),
    ...[...(book.cover ? [book.cover] : []), ...images].map((x) => ({ path: `OEBPS/images/${x.name}`, data: x })),
  ];
}

export async function zipEpub(files: ReturnType<typeof epubFiles>): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  // Readers check for this first, uncompressed.
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  files.forEach(({ path, data }) => (typeof data === "string" ? zip.file(path, data) : zip.file(path, data.data, { base64: !!data.base64 })));
  return zip.generateAsync({ type: "blob", mimeType: "application/epub+zip", compression: "DEFLATE" });
}
