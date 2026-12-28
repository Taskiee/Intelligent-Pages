"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AArrowDown, AArrowUp, Volume2 } from "lucide-react";
import type { BookDocument } from "@/lib/document/book";
import { METHODS, type DocElement, type ExtractionMethod } from "@/lib/document/model";
import { pageUtterances, type Utterance } from "@/lib/narration/text";
import type { Improving, PageState, useRedo } from "@/hooks/useBook";
import { useFollow } from "@/hooks/useFollow";
import type { Marks } from "@/hooks/useMarks";
import { paintedAt, usePaint, wordsBefore } from "@/hooks/usePaint";
import { MARK_COLORS, colorOf, overlaps, type Highlight, type MarkColor } from "@/lib/document/marks";
import type { Lang } from "@/lib/narration/language";
import { TEXT_SIZES, readPrefs, savePrefs } from "@/lib/narration/prefs";
import { cn } from "@/lib/utils";
import FigureCrop from "./FigureCrop";
import ImproveStatus from "./ImproveStatus";
import RedoPrompt, { RedoStatus } from "./RedoPrompt";
import MarkMenu, { type MenuSpot } from "./MarkMenu";

type Props = {
  doc: BookDocument;
  pageNumber: number;
  state: PageState & { retry: () => void; adopt: () => void };
  method: ExtractionMethod;
  improving: Improving;
  redoing: ReturnType<typeof useRedo>;
  onMethod: (m: ExtractionMethod) => void;
  current: Utterance | null;
  speaking: boolean;
  onListen: (elementId: string, offset: number) => void;
  /** Notes are open, so selecting text offers one action: add it to them. */
  capturing: boolean;
  onCapture: (text: string) => void;
  onExplain: (text: string) => void;
  onSketch?: (text: string) => void;
  roomy?: boolean;
  lang: Lang;
  marks: Marks;
  /** Words to point out after a search or from the side panel. */
  find: { page: number; text: string; id: number } | null;
};

export default function TextPanel(props: Props) {
  const { doc, pageNumber, state, method, improving, redoing, onMethod, current, speaking, onListen, capturing, onCapture, onExplain, onSketch, roomy, lang, marks, find } = props;
  const { page, progress, error, retry, better, adopt } = state;
  const active = current?.page === pageNumber ? current : null;
  const scroller = useFollow<HTMLDivElement>(active ? `[data-key="${active.key}"]` : null, speaking);
  useEffect(() => void scroller.current?.scrollTo({ top: 0 }), [pageNumber, scroller]);

  const byElement = useMemo(() => {
    const map = new Map<string, Utterance[]>();
    if (page) pageUtterances(pageNumber, page.elements, lang).forEach((u) => map.set(u.elementId, [...(map.get(u.elementId) ?? []), u]));
    return map;
  }, [page, pageNumber, lang]);

  const article = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(1);
  useEffect(() => setSize(readPrefs().textSize), []);
  const resize = (by: number) => {
    const next = Math.min(TEXT_SIZES.length - 1, Math.max(0, size + by));
    setSize(next);
    savePrefs({ textSize: next });
  };
  const here = useMemo(() => marks.highlights.filter((h) => h.page === pageNumber), [marks.highlights, pageNumber]);
  // The sentence being read is drawn differently, which can replace the text on the page.
  const redraw = `${page?.elements.length}:${active?.key}:${byElement.size}:${page?.source}`;
  const pointed = useMemo(() => (find?.page === pageNumber && page ? [{ text: find.text }] : []), [find, pageNumber, page]);
  usePaint(article, "found", pointed, redraw);
  useEffect(() => {
    if (!find || find.page !== pageNumber || !page) return;
    const id = requestAnimationFrame(() => {
      const range = (CSS as unknown as { highlights?: Map<string, Iterable<Range>> }).highlights?.get("found");
      const box = scroller.current;
      const first = range && Array.from(range)[0];
      if (first && box) box.scrollTo({ top: box.scrollTop + first.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3 });
    });
    return () => cancelAnimationFrame(id);
  }, [find, pageNumber, page, scroller]);

  // Swap in the improved version only when it can't disturb anyone: nothing playing, nothing selected, still at the top.
  const listening = !!active;
  useEffect(() => {
    // A page the reader asked to redo is what they're waiting for, wherever they are on it.
    if (better?.redone && !listening) adopt();
    else if (better && !listening && (scroller.current?.scrollTop ?? 0) < 40 && !window.getSelection()?.toString().trim()) adopt();
    // Decided once, when it arrives. After that it's the reader's choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [better]);

  // Asks about redoing only when someone switches to Gemini and the page was read before.
  const arriving = useRef(false);
  const [asking, setAsking] = useState(false);
  const choose = (m: ExtractionMethod) => {
    arriving.current = m === "gemini" && method !== "gemini";
    onMethod(m);
  };
  useEffect(() => setAsking(false), [pageNumber, method]);
  const isGemini = method === "gemini" && page?.version === "gemini";
  useEffect(() => {
    if (method !== "gemini" || !page || !arriving.current) return;
    arriving.current = false;
    setAsking(isGemini);
  }, [method, page, isGemini]);

  /** The passage the menu is about: just selected, or a highlight that was tapped. */
  type Passage = { text: string; before: string; from: HTMLElement | null; spot: MenuSpot; id?: string };
  const [selection, setSelection] = useState<Passage | null>(null);
  const [tapped, setTapped] = useState<Passage | null>(null);
  const spotFor = useCallback((r: DOMRect): MenuSpot => {
    const box = scroller.current!;
    const b = box.getBoundingClientRect();
    const half = Math.min(168, b.width / 2 - 4);
    const above = b.bottom - r.bottom < 190 && r.top - b.top > 190;
    return { x: Math.min(Math.max(r.left + r.width / 2 - b.left, half + 4), b.width - half - 4), y: (above ? r.top - 8 : r.bottom + 8) - b.top + box.scrollTop, above };
  }, [scroller]);
  useEffect(() => {
    const read = () => {
      const s = window.getSelection();
      const box = scroller.current;
      const text = s?.toString().trim() ?? "";
      if (!s || !box || !text || !s.anchorNode || !box.contains(s.anchorNode)) return setSelection(null);
      const range = s.getRangeAt(0);
      setTapped(null);
      setSelection({ text, before: article.current ? wordsBefore(article.current, range) : "", from: speechAt(range), spot: spotFor(range.getBoundingClientRect()) });
    };
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, [scroller, spotFor]);
  useEffect(() => setTapped(null), [pageNumber, method, size]);
  useEffect(() => {
    if (!tapped) return;
    const away = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as HTMLElement).closest?.("[data-menu]")) && setTapped(null);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => (document.removeEventListener("pointerdown", away), document.removeEventListener("keydown", away));
  }, [tapped]);

  const passage = selection ?? tapped;
  const already = passage && here.find((h) => (passage.id ? h.id === passage.id : overlaps(h, pageNumber, passage.text) && h.text.length >= passage.text.length));
  const done = (fn: () => void) => () => {
    fn();
    window.getSelection()?.removeAllRanges();
    setTapped(null);
  };
  const paint = (color: MarkColor) => done(() => {
    if (already) marks.recolor(already.id, color);
    else if (passage) marks.highlight(pageNumber, passage.text, passage.before, color);
  })();
  const listen = (el: HTMLElement) => onListen(el.dataset.el!, Number(el.dataset.start));

  function onClick(e: React.MouseEvent) {
    if (window.getSelection()?.toString().trim()) return;
    const hit = paintedAt(LAYERS, e.clientX, e.clientY);
    const mark = hit && here.find((h) => h.id === hit.id);
    if (hit && mark) return setTapped({ id: mark.id, text: mark.text, before: mark.before, from: speechAt(hit.range), spot: spotFor(hit.range.getBoundingClientRect()) });
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-start]");
    if (el) listen(el);
  }

  const nothing = page && !page.elements.some((e) => e.type !== "furniture");
  const uncertain = page?.elements.filter((e) => e.uncertain).length ?? 0;

  return (
    <section aria-label="Extracted text" className="relative flex h-full min-h-0 flex-col bg-panel">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-4 py-1.5 text-sm">
          {doc.pdf && <div role="group" aria-label="Text version" className="flex shrink-0 rounded-md border border-line p-0.5">
            {(["standard", "ebook", "gemini"] as const).map((m) => (
              <button key={m} aria-pressed={method === m} onClick={() => choose(m)} title={METHODS[m].hint} className={cn("rounded px-2.5 py-1 font-medium transition-colors", method === m ? "bg-accent text-on-accent" : "text-muted hover:text-ink")}>
                {METHODS[m].name}
              </button>
            ))}
          </div>}
          <div className="flex shrink-0">
            <button className="btn btn-quiet btn-icon min-h-8" onClick={() => resize(-1)} disabled={size === 0} aria-label="Smaller text" title="Smaller text"><AArrowDown size={18} /></button>
            <button className="btn btn-quiet btn-icon min-h-8" onClick={() => resize(1)} disabled={size === TEXT_SIZES.length - 1} aria-label="Larger text" title="Larger text"><AArrowUp size={18} /></button>
          </div>
          <div className="ml-auto min-w-0 text-right text-muted">
            {better ? <button className="link" onClick={adopt}>Show the improved page</button> : <RedoStatus redoing={redoing} pageNumber={pageNumber} ready={isGemini && !listening}><ImproveStatus improving={improving} pageNumber={pageNumber} version={page?.version} /></RedoStatus>}
          </div>
        </div>
      {asking && isGemini && !listening && redoing.redo?.page !== pageNumber && <RedoPrompt page={pageNumber} onNo={() => setAsking(false)} onYes={() => (setAsking(false), void redoing.start(pageNumber))} />}
      <div ref={scroller} onClick={onClick} className="relative min-h-0 flex-1 overflow-auto [container-type:inline-size]">
        <div ref={article} lang={lang} style={{ fontSize: TEXT_SIZES[size] + (roomy ? 1 : 0) }} className={cn("py-6 font-serif leading-[1.7]", roomy ? "px-[clamp(1.25rem,5cqw,5rem)]" : "mx-auto max-w-[42em] px-6")}>
          {progress && (
            <div role="status" className="font-sans text-sm">
              <p className="font-medium">
                {progress.stage === "ocr" ? "This page is a scan. Reading it now." : "Opening the page."}
              </p>
              {progress.stage === "ocr" && (
                <div className="mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-raised"><div className="h-full bg-accent transition-[width]" style={{ width: `${Math.round(progress.fraction * 100)}%` }} /></div>
              )}
            </div>
          )}
          {error && (
            <div role="alert" className="note font-sans">
              <p>{error}</p>
              <button onClick={retry} className="btn mt-2">Try again</button>
            </div>
          )}
          {method === "gemini" && page?.elements[0]?.by && <p className="mb-5 font-sans text-sm text-muted">{page.elements[0].by} read this page, because Gemini couldn&apos;t. Check it against the original.</p>}
          {page?.source === "ocr" && method !== "gemini" && !nothing && (page.confidence ?? 100) < 75 && (
            <div className="note mb-5 font-sans">
              <p>This scan is hard to read, so expect mistakes. Gemini AI usually does better.</p>
              <button onClick={() => onMethod("gemini")} className="btn mt-2">Read with Gemini AI</button>
            </div>
          )}
          {uncertain > 0 && <p className="mb-5 font-sans text-sm text-muted">Dotted underlines mark text that may have been misread. Check it against the original page.</p>}
          {nothing && !(page?.improving && method === "gemini") && (
            <div className="note font-sans">
              <p>No text was found on this page.</p>
              {doc.pdf && method !== "gemini" && <button onClick={() => onMethod("gemini")} className="btn mt-2">Read with Gemini AI</button>}
            </div>
          )}
          {page?.elements.map((e) => (
            <ElementView key={e.id} e={e} doc={doc} pageNumber={pageNumber} parts={byElement.get(e.id) ?? []} active={active?.elementId === e.id ? active : null} focused={!!active?.focusIds.includes(e.id)} onListen={onListen} />
          ))}
        </div>
        {MARK_COLORS.map((c) => <Painted key={c} box={article} color={c} highlights={here} redraw={redraw + (page ? "" : "-")} />)}
        {passage && (
          <MarkMenu spot={passage.spot} names={marks.names} color={already ? colorOf(already) : null} noting={capturing} onColor={paint} onRemove={done(() => already && marks.removeHighlight(already.id))}
            onListen={passage.from ? done(() => listen(passage.from!)) : undefined} onNote={done(() => onCapture(passage.text))} onExplain={done(() => onExplain(passage.text))} onSketch={onSketch && done(() => onSketch(passage.text))} />
        )}
      </div>
    </section>
  );
}

const LAYERS = MARK_COLORS.map((c) => `marked-${c}`);
/** The first spoken sentence in a passage. */
const speechAt = (r: Range) => (r.startContainer instanceof HTMLElement ? r.startContainer : r.startContainer.parentElement)?.closest<HTMLElement>("[data-start]") ?? null;

/** One colour's highlights on this page. */
function Painted({ box, color, highlights, redraw }: { box: React.RefObject<HTMLDivElement>; color: MarkColor; highlights: Highlight[]; redraw: string }) {
  const own = useMemo(() => highlights.filter((h) => colorOf(h) === color), [highlights, color]);
  usePaint(box, `marked-${color}`, own, redraw);
  return null;
}

type ElementProps = { e: DocElement; doc: BookDocument; pageNumber: number; parts: Utterance[]; active: Utterance | null; focused: boolean; onListen: Props["onListen"] };

function ElementView({ e, doc, pageNumber, parts, active, focused, onListen }: ElementProps) {
  if (e.type === "furniture") return null;
  const body = renderBody(e, doc, pageNumber, parts, active);
  return (
    <div className={cn("group relative mb-4 -ml-3 rounded-sm pl-3", active && "reading-bar", focused && "outline outline-2 outline-offset-4 outline-read", e.uncertain && "decoration-muted decoration-dotted underline underline-offset-4")}>
      {parts.length > 0 && (
        <button onClick={(ev) => (ev.stopPropagation(), onListen(e.id, 0))} aria-label={`Listen from here: ${e.text.slice(0, 60)}`} title="Listen from here" className="absolute -left-4 top-1 hidden rounded p-0.5 text-muted opacity-0 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 sm:block">
          <Volume2 size={15} />
        </button>
      )}
      {body}
    </div>
  );
}

function renderBody(e: DocElement, doc: BookDocument, pageNumber: number, parts: Utterance[], active: Utterance | null) {
  if (e.type === "figure") {
    if (e.html) return <div className="paper rounded-md p-2 [&_img]:mx-auto [&_img]:max-h-[420px] [&_img]:max-w-full" dangerouslySetInnerHTML={{ __html: e.html }} />;
    return doc.pdf && e.bbox ? <FigureCrop pdf={doc.pdf} page={pageNumber} bbox={e.bbox} label={e.text || "Figure from the original page"} /> : null;
  }
  if (e.type === "table" && e.rows) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse font-sans text-sm">
          <tbody>
            {e.rows.map((row, r) => {
              const Cell = e.hasHeader && r === 0 ? "th" : "td";
              const on = active?.start === r;
              return (
                <tr key={r} data-el={e.id} data-start={r} data-key={on ? active.key : undefined} className={cn("cursor-pointer", on && "bg-mark/30")}>
                  {row.map((c, i) => <Cell key={i} className="border border-line px-2.5 py-1.5 text-left align-top tabular-nums">{c}</Cell>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  const text = <Spans e={e} parts={parts} active={active} />;
  if (e.type === "equation")
    return (
      <div className="my-1">
        {doc.pdf && e.bbox && <FigureCrop pdf={doc.pdf} page={pageNumber} bbox={e.bbox} label={e.text} />}
        <p className={cn("text-center", doc.pdf && e.bbox ? "mt-1 font-sans text-sm text-muted" : "text-lg")}>{text}</p>
      </div>
    );
  if (e.type === "heading") {
    const size = (e.level ?? 2) <= 1 ? "text-[1.55em]" : e.level === 2 ? "text-[1.25em]" : "text-[1.08em]";
    return <h2 className={cn("mt-6 font-semibold leading-snug", size)}>{text}</h2>;
  }
  if (e.type === "caption") return <p className="text-center font-sans text-sm text-muted">{text}</p>;
  if (e.type === "footnote") return <p className="border-t border-line pt-2 text-sm text-muted">{text}</p>;
  if (e.type === "list_item") return <p className="pl-6 -indent-4">{text}</p>;
  return <p>{text}</p>;
}

/** Element text split at sentence positions. Every character is shown exactly once. */
function Spans({ e, parts, active }: { e: DocElement; parts: Utterance[]; active: Utterance | null }) {
  const out: React.ReactNode[] = [];
  let at = 0;
  parts.forEach((u) => {
    if (u.start > at) out.push(e.text.slice(at, u.start));
    const on = active?.key === u.key;
    out.push(<span key={u.key} data-el={e.id} data-start={u.start} data-key={u.key} aria-current={on || undefined} className={cn("cursor-pointer", on && "reading")}>{e.text.slice(u.start, u.end)}</span>);
    at = u.end;
  });
  if (at < e.text.length) out.push(e.text.slice(at));
  return <>{out}</>;
}
