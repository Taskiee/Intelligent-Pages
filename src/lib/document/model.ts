/**
 * Structured Document Model.
 *
 * Every format (PDF, DOC, DOCX, EPUB) and every extraction method (standard,
 * OCR, Gemini) is converted to this one shape. The reader, narration, sync,
 * quiz and cards all read from it, so none of them know about file formats.
 */
export type ElementType =
  | "heading"
  | "paragraph"
  | "list_item"
  | "equation"
  | "table"
  | "figure"
  | "caption"
  | "footnote"
  /** Running headers, footers and page numbers: kept, but not read aloud. */
  | "furniture";

/** [left, top, right, bottom] as fractions of the page, 0 to 1. */
export type BBox = [number, number, number, number];

export type DocElement = {
  id: string;
  type: ElementType;
  text: string;
  /** Heading depth, 1 = chapter. */
  level?: number;
  bbox?: BBox;
  /** Tables only. The first row is the header when `hasHeader` is true. */
  rows?: string[][];
  hasHeader?: boolean;
  /** Figures and tables: the id of their caption. Captions: the id of what they describe. */
  linkedId?: string;
  /** Ids of figures, tables or equations this text refers to ("see Figure 3.2"). */
  refs?: string[];
  /** Low OCR confidence, or marked unreadable by the AI reader. */
  uncertain?: boolean;
  /** On a page's first element: the AI that read it, when it wasn't Gemini. */
  by?: string;
  /** On a scanned page's first element: the language it was read in, when it isn't English. */
  lang?: string;
  /** DOCX and EPUB only: sanitized original markup, for the original-document panel. */
  html?: string;
};

export type PageSource = "native" | "ocr" | "gemini";
/** "ebook" is standard text tidied by AI. "gemini" reads the page picture instead. */
export type ExtractionMethod = "standard" | "ebook" | "gemini";

export const METHODS: Record<ExtractionMethod, { name: string; hint: string }> = {
  standard: { name: "Standard", hint: "The text as it is in the file. Scans are read on your device. No AI." },
  ebook: { name: "Ebook", hint: "Standard text, tidied by AI into clean paragraphs and headings. Best for most books." },
  gemini: { name: "Gemini AI", hint: "AI reads a picture of every page. Best for poor scans and handwriting, but slower and uses more of your daily allowance." },
};

export type DocPage = {
  pageNumber: number;
  elements: DocElement[];
  source: PageSource;
};

export type OutlineItem = { title: string; page: number; level: number; elementId?: string };

export type BookFormat = "pdf" | "doc" | "docx" | "epub";
export const FORMAT_LABELS: Record<BookFormat, string> = { pdf: "PDF", doc: "DOC", docx: "DOCX", epub: "EPUB" };

const ELEMENT_TYPES = new Set<string>([
  "heading", "paragraph", "list_item", "equation", "table", "figure", "caption", "footnote", "furniture",
]);
export const isElementType = (t: unknown): t is ElementType => typeof t === "string" && ELEMENT_TYPES.has(t);

/** Plain text of a page, with tables kept row by row. Used for AI prompts and search. */
export function pageToText(elements: DocElement[]): string {
  return elements
    .filter((e) => e.type !== "furniture" && (e.text || e.rows))
    .map((e) => (e.rows ? e.rows.map((r) => r.join(" | ")).join("\n") : e.text))
    .join("\n\n");
}

const LABEL = /\b(figure|fig|table|chart|exhibit|graph|diagram)s?\.?\s*(\d+(?:[.\-]\d+)*[a-z]?)/gi;

function labelKeys(text: string): string[] {
  return Array.from(text.matchAll(LABEL)).map((m) => {
    const kind = m[1].toLowerCase();
    return `${kind === "fig" ? "figure" : kind}:${m[2].toLowerCase()}`;
  });
}

export const isCaptionText = (text: string) =>
  /^(figure|fig\.?|table|chart|exhibit|graph|diagram)\s*\d+/i.test(text.trim());

function distance(a: BBox, b: BBox) {
  const dy = Math.max(0, Math.max(a[1], b[1]) - Math.min(a[3], b[3]));
  const dx = Math.max(0, Math.max(a[0], b[0]) - Math.min(a[2], b[2]));
  return dy + dx;
}

/** Connects captions to their visuals, and body text to the visuals it mentions. */
export function linkElements(elements: DocElement[]): DocElement[] {
  const out = elements.map((e) => ({ ...e }));
  const byLabel = new Map<string, string>();

  out.forEach((cap, i) => {
    if (cap.type !== "caption") return;
    const wantsTable = /^table/i.test(cap.text.trim());
    const candidates = out
      .map((e, j) => ({ e, j }))
      .filter(({ e }) => !e.linkedId && (wantsTable ? e.type === "table" : e.type === "figure"));
    candidates.sort((a, b) => {
      if (cap.bbox && a.e.bbox && b.e.bbox) return distance(cap.bbox, a.e.bbox) - distance(cap.bbox, b.e.bbox);
      return Math.abs(a.j - i) - Math.abs(b.j - i);
    });
    const match = candidates[0]?.e;
    if (match) {
      cap.linkedId = match.id;
      match.linkedId = cap.id;
    }
    labelKeys(cap.text).slice(0, 1).forEach((k) => byLabel.set(k, match?.id ?? cap.id));
  });

  out.forEach((e) => {
    if (e.type !== "paragraph" && e.type !== "list_item" && e.type !== "footnote") return;
    const refs = Array.from(new Set(labelKeys(e.text).map((k) => byLabel.get(k)).filter((x): x is string => !!x)));
    if (refs.length) e.refs = refs;
  });
  return out;
}
