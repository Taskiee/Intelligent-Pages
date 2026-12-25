"use client";

import { useEffect, useMemo, useState } from "react";
import { Lightbulb, NotebookPen, Shapes, Volume2 } from "lucide-react";
import type { BookDocument } from "@/lib/document/book";
import type { DocElement, ExtractionMethod } from "@/lib/document/model";
import { pageUtterances, type Utterance } from "@/lib/narration/text";
import type { PageState } from "@/hooks/useBook";
import { useFollow } from "@/hooks/useFollow";
import { cn } from "@/lib/utils";
import FigureCrop from "./FigureCrop";

type Props = {
  doc: BookDocument;
  pageNumber: number;
  state: PageState & { retry: () => void; adopt: () => void };
  method: ExtractionMethod;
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
};

export default function TextPanel(props: Props) {
  const { doc, pageNumber, state, method, onMethod, current, speaking, onListen, capturing, onCapture, onExplain, onSketch, roomy } = props;
  const { page, progress, error, retry, better, adopt } = state;
  const active = current?.page === pageNumber ? current : null;
  const scroller = useFollow<HTMLDivElement>(active ? `[data-key="${active.key}"]` : null, speaking);
  useEffect(() => void scroller.current?.scrollTo({ top: 0 }), [pageNumber, scroller]);

  const byElement = useMemo(() => {
    const map = new Map<string, Utterance[]>();
    if (page) pageUtterances(pageNumber, page.elements).forEach((u) => map.set(u.elementId, [...(map.get(u.elementId) ?? []), u]));
    return map;
  }, [page, pageNumber]);

  // Swap in Gemini's version only when it can't disturb anyone: nothing playing, nothing selected, still at the top.
  const listening = !!active;
  useEffect(() => {
    if (better && !listening && (scroller.current?.scrollTop ?? 0) < 40 && !window.getSelection()?.toString().trim()) adopt();
    // Decided once, when it arrives. After that it's the reader's choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [better]);

  const [selection, setSelection] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const read = () => {
      const s = window.getSelection();
      const box = scroller.current;
      const text = s?.toString().trim() ?? "";
      if (!s || !box || !text || !s.anchorNode || !box.contains(s.anchorNode)) return setSelection(null);
      const r = s.getRangeAt(0).getBoundingClientRect();
      const b = box.getBoundingClientRect();
      setSelection({ text, x: Math.min(Math.max(r.left + r.width / 2 - b.left, 130), b.width - 130), y: r.bottom - b.top + box.scrollTop + 8 });
    };
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, [scroller]);
  const act = (fn: (t: string) => void) => () => {
    if (selection) fn(selection.text);
    window.getSelection()?.removeAllRanges();
  };

  function onClick(e: React.MouseEvent) {
    if (window.getSelection()?.toString().trim()) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-start]");
    if (el) onListen(el.dataset.el!, Number(el.dataset.start));
  }

  const nothing = page && !page.elements.some((e) => e.type !== "furniture");
  const uncertain = page?.elements.filter((e) => e.uncertain).length ?? 0;

  return (
    <section aria-label="Extracted text" className="relative flex h-full min-h-0 flex-col bg-panel">
      {doc.pdf && (
        <div className="flex items-center gap-2 border-b border-line px-4 py-1.5 text-sm">
          <span id="method" className="text-muted">Text from</span>
          <div role="group" aria-labelledby="method" className="flex rounded-md border border-line p-0.5">
            {(["standard", "gemini"] as const).map((m) => (
              <button key={m} aria-pressed={method === m} onClick={() => onMethod(m)} title={m === "standard" ? "Free. Reads the file's text, and scans when there is none." : "Better for scans and complex layouts. Uses your daily AI allowance."} className={cn("rounded px-2.5 py-1 font-medium transition-colors", method === m ? "bg-accent text-on-accent" : "text-muted hover:text-ink")}>
                {m === "standard" ? "Standard" : "Gemini AI"}
              </button>
            ))}
          </div>
          <p role="status" className="ml-auto min-w-0 text-right text-muted">
            {better ? <button className="link" onClick={adopt}>Show Gemini&apos;s version</button> : page?.improving && "Gemini is improving this page. You can start now."}
          </p>
        </div>
      )}
      <div ref={scroller} onClick={onClick} className="relative min-h-0 flex-1 overflow-auto [container-type:inline-size]">
        <div className={cn("py-6 font-serif leading-[1.7]", roomy ? "px-[clamp(1.25rem,5cqw,5rem)] text-lg" : "mx-auto max-w-[42rem] px-6 text-[17px]")}>
          {progress && (
            <div role="status" className="font-sans text-sm">
              <p className="font-medium">
                {progress.stage === "ocr" ? "This page is a scan. Reading it now." : progress.stage === "gemini" ? "This page is a scan. Gemini is reading it, which can take up to a minute." : "Opening the page."}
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
          {page?.fallbackReason && (
            <div className="note mb-5 font-sans">
              <p>{page.fallbackReason.replace(/ (Wait a minute and )?try again\.$/i, "")} Showing standard text instead.</p>
              <button onClick={retry} className="btn mt-2">Try Gemini again</button>
            </div>
          )}
          {page?.source === "ocr" && !nothing && (page.confidence ?? 100) < 75 && (
            <div className="note mb-5 font-sans">
              <p>This scan is hard to read, so expect mistakes. Gemini AI usually does better.</p>
              <button onClick={() => onMethod("gemini")} className="btn mt-2">Read with Gemini AI</button>
            </div>
          )}
          {uncertain > 0 && <p className="mb-5 font-sans text-sm text-muted">Dotted underlines mark text that may have been misread. Check it against the original page.</p>}
          {nothing && (
            <div className="note font-sans">
              <p>No text was found on this page.</p>
              {doc.pdf && method === "standard" && <button onClick={() => onMethod("gemini")} className="btn mt-2">Read with Gemini AI</button>}
            </div>
          )}
          {page?.elements.map((e) => (
            <ElementView key={e.id} e={e} doc={doc} pageNumber={pageNumber} parts={byElement.get(e.id) ?? []} active={active?.elementId === e.id ? active : null} focused={!!active?.focusIds.includes(e.id)} onListen={onListen} />
          ))}
        </div>
        {selection && !capturing && (
          <div onMouseDown={(e) => e.preventDefault()} className="absolute z-20 flex -translate-x-1/2 rounded-md border border-line bg-raised font-sans shadow-lg" style={{ left: selection.x, top: selection.y }}>
            <button className="btn btn-quiet" onClick={act(onCapture)}><NotebookPen size={16} /> Note</button>
            <button className="btn btn-quiet" onClick={act(onExplain)}><Lightbulb size={16} /> Explain</button>
            {onSketch && <button className="btn btn-quiet" onClick={act(onSketch)}><Shapes size={16} /> Sketch</button>}
          </div>
        )}
        {selection && capturing && (
          <div onMouseDown={(e) => e.preventDefault()} className="absolute z-20 -translate-x-1/2" style={{ left: selection.x, top: selection.y }}>
            <button className="btn btn-primary font-sans shadow-lg" onClick={act(onCapture)}><NotebookPen size={16} /> Add to notes</button>
          </div>
        )}
      </div>
    </section>
  );
}

type ElementProps = { e: DocElement; doc: BookDocument; pageNumber: number; parts: Utterance[]; active: Utterance | null; focused: boolean; onListen: Props["onListen"] };

function ElementView({ e, doc, pageNumber, parts, active, focused, onListen }: ElementProps) {
  if (e.type === "furniture") return null;
  const body = renderBody(e, doc, pageNumber, parts, active);
  return (
    <div className={cn("group relative mb-4 -ml-3 rounded-sm pl-3", active && "reading-bar", focused && "outline outline-2 outline-offset-4 outline-mark", e.uncertain && "decoration-muted decoration-dotted underline underline-offset-4")}>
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
