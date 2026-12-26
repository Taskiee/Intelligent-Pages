"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, BookmarkPlus, Highlighter, List, NotebookPen, PanelLeftClose, Search, Trash2, type LucideIcon } from "lucide-react";
import type { Marks } from "@/hooks/useMarks";
import type { BookDocument } from "@/lib/document/book";
import type { OutlineItem } from "@/lib/document/model";
import { searchPages, type PageText } from "@/lib/document/search";
import { cn } from "@/lib/utils";
import PageThumbs from "./PageThumbs";

export type SideTab = "contents" | "search" | "bookmarks" | "highlights" | "notes";
const TABS: { id: SideTab; label: string; icon: LucideIcon }[] = [
  { id: "contents", label: "Contents", icon: List }, { id: "search", label: "Search", icon: Search }, { id: "bookmarks", label: "Bookmarks", icon: Bookmark },
  { id: "highlights", label: "Highlights", icon: Highlighter }, { id: "notes", label: "Notes", icon: NotebookPen },
];

type Props = {
  doc: BookDocument;
  outline: OutlineItem[];
  pageNumber: number;
  marks: Marks;
  tab: SideTab;
  onTab: (t: SideTab) => void;
  /** `find` is shown on the page after moving there. */
  onGo: (page: number, find?: string) => void;
  onBookmark: () => void;
  notesHtml: string;
  onNotes: () => void;
  onClose: () => void;
};

/** Everything for finding your way around a book, beside the page. */
export default function SidePanel({ doc, outline, pageNumber, marks, tab, onTab, onGo, onBookmark, notesHtml, onNotes, onClose }: Props) {
  const marked = useMemo(() => new Set(marks.bookmarks.map((b) => b.page)), [marks.bookmarks]);
  const counts: Partial<Record<SideTab, number>> = { bookmarks: marks.bookmarks.length, highlights: marks.highlights.length };
  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas p-3">
      <div className="shrink-0 rounded-xl border border-line bg-panel p-2.5">
        <div className="flex items-center justify-between pb-1 pl-2">
          <h2 className="text-sm font-semibold text-muted">Document</h2>
          <button className="btn btn-quiet btn-icon min-h-8" onClick={onClose} aria-label="Hide side panel" title="Hide side panel"><PanelLeftClose size={17} /></button>
        </div>
        <div role="tablist" aria-label="Document" aria-orientation="vertical" className="space-y-0.5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => onTab(id)} className={cn("flex min-h-9 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[15px] transition-colors", tab === id ? "bg-raised font-medium text-ink" : "text-muted hover:bg-raised/60 hover:text-ink")}>
              <Icon size={17} className="shrink-0" /><span className="flex-1">{label}</span>{!!counts[id] && <span className="text-xs tabular-nums text-muted">{counts[id]}</span>}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label} data-scroll className="mt-2 min-h-0 flex-1 overflow-y-auto px-1 pb-2 pt-1">
        {tab === "contents" && <Contents doc={doc} outline={outline} pageNumber={pageNumber} marked={marked} onGo={onGo} />}
        {tab === "search" && <SearchBook doc={doc} onGo={onGo} />}
        {tab === "bookmarks" && (
          <>
            <button className="btn w-full" onClick={onBookmark}>{marked.has(pageNumber) ? <><Trash2 size={16} />Remove from page {pageNumber}</> : <><BookmarkPlus size={16} />Bookmark page {pageNumber}</>}</button>
            {!marks.bookmarks.length && <Empty>Bookmark a page to come back to it here.</Empty>}
            <ul className="mt-3 space-y-1">
              {marks.bookmarks.map((b) => <Row key={b.page} page={b.page} here={b.page === pageNumber} onOpen={() => onGo(b.page)} onDelete={() => marks.toggleBookmark(b.page, b.label)} what="bookmark"><span className="line-clamp-2">{b.label || `Page ${b.page}`}</span></Row>)}
            </ul>
          </>
        )}
        {tab === "highlights" && (
          <>
            {!marks.highlights.length && <Empty>Select a passage in the text and choose Highlight. It stays marked on the page and is listed here.</Empty>}
            <ul className="space-y-1">
              {marks.highlights.map((h) => <Row key={h.id} page={h.page} here={h.page === pageNumber} onOpen={() => onGo(h.page, h.text)} onDelete={() => marks.removeHighlight(h.id)} what="highlight"><span className="line-clamp-4 border-l-2 border-mark pl-2.5">{h.text}</span></Row>)}
            </ul>
          </>
        )}
        {tab === "notes" && <NotesPreview html={notesHtml} onOpen={onNotes} />}
      </div>
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-1 py-3 text-sm text-muted">{children}</p>;

function Row({ page, here, onOpen, onDelete, what, children }: { page: number; here: boolean; onOpen: () => void; onDelete: () => void; what: string; children: React.ReactNode }) {
  return (
    <li className={cn("group flex items-start rounded-lg hover:bg-raised/60", here && "bg-raised/60")}>
      <button onClick={onOpen} className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left text-sm leading-snug">{children}<span className="mt-1 block text-xs tabular-nums text-muted">Page {page}</span></button>
      <button onClick={onDelete} aria-label={`Delete ${what} on page ${page}`} title="Delete" className="btn btn-quiet btn-icon min-h-8 opacity-60 hover:opacity-100 focus-visible:opacity-100"><Trash2 size={15} /></button>
    </li>
  );
}

function Contents({ doc, outline, pageNumber, marked, onGo }: Pick<Props, "doc" | "outline" | "pageNumber" | "onGo"> & { marked: Set<number> }) {
  const here = outline.reduce((best, o, i) => (o.page <= pageNumber ? i : best), -1);
  const [all, setAll] = useState(false);
  // A long contents list would push the pages out of reach.
  const from = all || outline.length <= 12 ? 0 : Math.max(0, Math.min(here - 4, outline.length - 10));
  const shown = all || outline.length <= 12 ? outline : outline.slice(from, from + 10);
  return (
    <>
      {outline.length > 0 && (
        <nav aria-label="Contents" className="mb-4">
          {shown.map((o, k) => (
            <button key={from + k} aria-current={from + k === here || undefined} onClick={() => onGo(o.page)} className={cn("flex w-full justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-raised/60", from + k === here ? "bg-raised font-medium" : "text-muted")} style={{ paddingLeft: 10 + (o.level - 1) * 12 }}>
              <span className="line-clamp-2">{o.title}</span><span className="tabular-nums">{o.page}</span>
            </button>
          ))}
          {outline.length > 12 && <button className="link ml-2.5 mt-1.5 text-sm" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${outline.length}`}</button>}
        </nav>
      )}
      <h3 className="mb-2 px-1 text-sm font-semibold text-muted">Pages</h3>
      <PageThumbs doc={doc} pageNumber={pageNumber} marked={marked} onGo={onGo} />
    </>
  );
}

// Kept between openings of the panel, for the book that's open.
let last = { book: "", query: "" };
function SearchBook({ doc, onGo }: Pick<Props, "doc" | "onGo">) {
  const [query, setQuery] = useState(last.book === doc.book.id ? last.query : "");
  const [pages, setPages] = useState<PageText[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [read, setRead] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const typing = query.trim().length > 1;
  useEffect(() => void input.current?.focus(), []);
  useEffect(() => {
    last = { book: doc.book.id, query };
  }, [doc, query]);
  useEffect(() => {
    let live = true;
    void doc.allText((n) => live && setRead(n)).then((t) => live && (setPages(t.pages), setUnread(t.unread)), () => live && setPages([]));
    return () => {
      live = false;
    };
    // Looked up again when a search starts, because scans are read meanwhile.
  }, [doc, typing]);
  const wanted = useDeferredValue(query);
  const found = useMemo(() => (pages ? searchPages(pages, wanted) : null), [pages, wanted]);
  return (
    <>
      <label className="relative block">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input ref={input} type="search" aria-label="Search this book" placeholder="Search this book" className="field w-full !pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <p role="status" className="px-1 pt-2.5 text-sm text-muted">
        {!typing ? "Find a word or phrase anywhere in the book."
          : !found ? `Reading the book, page ${read} of ${doc.pageCount}`
          : found.hits.length ? `${found.more ? "First " : ""}${found.hits.length} ${found.hits.length === 1 ? "result" : "results"}${found.exact ? "" : ", on pages with all these words"}`
          : "Nothing found."}
        {typing && found && unread > 0 && ` ${unread} scanned ${unread === 1 ? "page hasn't" : "pages haven't"} been read yet, so ${unread === 1 ? "it isn't" : "they aren't"} included.`}
      </p>
      {typing && found && (
        <ul className="mt-2 space-y-0.5">
          {found.hits.map((h, i) => (
            <li key={i}><button onClick={() => onGo(h.page, h.match)} className="w-full rounded-lg px-2.5 py-2 text-left text-sm leading-snug hover:bg-raised/60"><span className="mb-0.5 block text-xs tabular-nums text-muted">Page {h.page}</span><span className="line-clamp-3 break-words">{h.before}<mark className="rounded-sm bg-mark/40 text-ink">{h.match}</mark>{h.after}</span></button></li>
          ))}
        </ul>
      )}
    </>
  );
}

function NotesPreview({ html, onOpen }: { html: string; onOpen: () => void }) {
  const text = useMemo(() => {
    if (typeof window === "undefined") return "";
    const body = new DOMParser().parseFromString(html.replace(/<\/(p|h\d|li|blockquote|tr)>/g, "$&\n"), "text/html").body;
    return (body.textContent ?? "").replace(/\n{2,}/g, "\n").trim();
  }, [html]);
  return (
    <>
      <button className="btn w-full" onClick={onOpen}><NotebookPen size={16} />Open notes</button>
      {text ? <p className="mt-3 whitespace-pre-line break-words px-1 text-sm leading-relaxed">{text.slice(0, 4000)}</p> : <Empty>Nothing written yet. Select text on the page and choose Note, or open your notes and type.</Empty>}
    </>
  );
}
