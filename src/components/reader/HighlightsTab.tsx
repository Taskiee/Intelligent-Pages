"use client";

import { useState } from "react";
import type { Marks } from "@/hooks/useMarks";
import { MARK_COLORS, colorOf, type MarkColor, type MarkKey } from "@/lib/document/marks";
import { cn } from "@/lib/utils";

const COLOR_NAMES: Record<MarkColor, string> = { yellow: "Yellow", red: "Red", green: "Green", blue: "Blue", purple: "Purple" };
const Dot = ({ color }: { color: MarkColor }) => <span className="size-4 shrink-0 rounded-full" style={{ background: `rgb(var(--hl-${color}))` }} />;

/** What each colour means in this book, and everything highlighted in it. */
export default function HighlightsTab({ marks, row }: { marks: Marks; row: (h: Marks["highlights"][number], children: React.ReactNode) => React.ReactNode }) {
  const { highlights, names } = marks;
  const [editing, setEditing] = useState(false);
  const [only, setOnly] = useState<MarkColor | null>(null);
  const shown = only ? highlights.filter((h) => colorOf(h) === only) : highlights;
  return (
    <>
      {editing ? <KeyForm names={names} onClose={() => setEditing(false)} onSave={(n, all) => (marks.nameColors(n, all), setEditing(false))} /> : (
        <section aria-label="Colour key" className="rounded-xl border border-line bg-panel p-2">
          <div className="flex items-center justify-between pb-1 pl-2"><h3 className="text-sm font-semibold">Colour key</h3><button type="button" className="btn min-h-8 px-3 text-sm" onClick={() => setEditing(true)}>Edit</button></div>
          {MARK_COLORS.map((c) => {
            const n = highlights.filter((h) => colorOf(h) === c).length;
            return <button key={c} type="button" aria-pressed={only === c} title={only === c ? "Show all highlights" : `Show only ${names[c]}`} onClick={() => setOnly(only === c ? null : c)} className={cn("flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm hover:bg-raised/60", only === c && "bg-raised font-medium", only && only !== c && "text-muted")}><Dot color={c} /><span className="min-w-0 flex-1 truncate">{names[c]}</span>{n > 0 && <span className="text-xs tabular-nums text-muted">{n}</span>}</button>;
          })}
        </section>
      )}
      {only && <p role="status" className="flex items-center justify-between gap-2 px-1 pt-3 text-sm text-muted"><span className="min-w-0 truncate">{shown.length ? `Only ${names[only]}` : `Nothing in ${names[only]} yet`}</span><button type="button" className="link shrink-0" onClick={() => setOnly(null)}>Show all</button></p>}
      {!highlights.length && !only && <p className="px-1 py-3 text-sm text-muted">Select a passage in the text and pick a colour. It stays marked on the page and is listed here.</p>}
      <ul className="mt-2 space-y-1">
        {shown.map((h) => row(h, <span className="block border-l-[3px] pl-2.5" style={{ borderColor: `rgb(var(--hl-${colorOf(h)}))` }}><span className="line-clamp-4">{h.text}</span><span className="mt-1 block truncate text-xs text-muted">{names[colorOf(h)]}</span></span>))}
      </ul>
    </>
  );
}

function KeyForm({ names, onSave, onClose }: { names: MarkKey; onSave: (names: MarkKey, all: boolean) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(names);
  const [all, setAll] = useState(false);
  return (
    <form aria-label="Name the colours" className="rounded-xl border border-line bg-panel p-3" onSubmit={(e) => (e.preventDefault(), onSave(draft, all))}>
      <h3 className="text-sm font-semibold">Colour key</h3>
      <p className="text-xs text-muted">What each colour means in this book</p>
      <div className="mt-2.5 space-y-2">
        {MARK_COLORS.map((c, i) => <label key={c} className="flex items-center gap-2.5"><Dot color={c} /><input autoFocus={i === 0} aria-label={`${COLOR_NAMES[c]} means`} className="field min-w-0 flex-1" maxLength={24} value={draft[c]} placeholder={COLOR_NAMES[c]} onChange={(e) => setDraft({ ...draft, [c]: e.target.value })} /></label>)}
      </div>
      <label className="my-3 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={all} onChange={(e) => setAll(e.target.checked)} />Use for new books too</label>
      <div className="flex gap-2"><button type="submit" className="btn btn-primary flex-1">Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
    </form>
  );
}
