"use client";

import { useState } from "react";
import type { QuizQuestion } from "@/lib/ai/quiz";
import type { Pictures } from "@/lib/quiz/pictures";
import { cn } from "@/lib/utils";

/** Part of a printed page. It turns white on black in the dark theme, so it sits in the text. */
function Printed({ src, alt }: { src: string | undefined; alt: string }) {
  const [width, setWidth] = useState(0);
  if (!src) return null;
  return (
    <div className="max-w-full overflow-x-auto">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} ref={(el) => { if (el?.complete && el.naturalWidth && !width) setWidth(el.naturalWidth); }} onLoad={(e) => setWidth(e.currentTarget.naturalWidth)}
        // A little larger than print. On a phone, a wide formula scrolls sideways before it gets too small to read.
        style={width ? { width: width / 2, maxWidth: `max(100%, ${Math.round(width / 2.4)}px)` } : undefined}
        className="h-auto mix-blend-multiply dark:mix-blend-screen dark:[filter:invert(1)_hue-rotate(180deg)]" />
    </div>
  );
}

/** The tables, formulas and charts a question comes with. */
export function QuestionExtras({ question: q, pictures, className }: { question: QuizQuestion; pictures: Pictures | null; className?: string }) {
  if (!q.tables?.length && !q.figures?.length) return null;
  return (
    <div className={cn("space-y-4", className)}>
      {q.tables?.map((rows, t) => (
        <div key={t} className="max-w-full overflow-x-auto">
          <table className="min-w-[16rem] border-collapse text-[15px] tabular-nums">
            <thead><tr className="border-b border-line">{rows[0].map((c, i) => <th key={i} scope="col" className={cn("px-3 py-2 font-semibold first:pl-0", i ? "text-right" : "text-left")}>{c}</th>)}</tr></thead>
            <tbody>{rows.slice(1).map((r, k) => <tr key={k} className="border-b border-line/60 last:border-0">{r.map((c, i) => <td key={i} className={cn("px-3 py-2 first:pl-0", i ? "text-right" : "text-left")}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ))}
      {q.figures?.map((name) => (pictures && !pictures[name] ? <p key={name} className="text-sm text-muted">A formula or chart for this question couldn&apos;t be loaded. Check your connection, or see your PDF.</p> : <Printed key={name} src={pictures?.[name]} alt="From the question paper" />))}
    </div>
  );
}

/** Why the answer is right, with formulas as they were printed. */
export function Explanation({ question: q, pictures, className }: { question: QuizQuestion; pictures: Pictures | null; className?: string }) {
  if (!q.explanation && !q.steps?.length) return null;
  const lines = q.steps ?? [{ text: q.explanation }];
  return (
    <div className={cn("space-y-2 leading-relaxed", className)}>
      {lines.map((s, i) => "text" in s
        ? s.text.split("\n").map((t, k) => (/^Excel: =/.test(t) ? <p key={`${i}-${k}`} className="break-words text-sm">Excel: <code className="rounded bg-raised px-1.5 py-0.5 text-ink">{t.slice(7)}</code></p> : <p key={`${i}-${k}`} className="break-words">{t}</p>))
        : <Printed key={i} src={pictures?.[s.pic]} alt={s.alt ?? "Worked formula"} />)}
    </div>
  );
}
