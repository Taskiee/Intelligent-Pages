"use client";

import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import type { QuizMode } from "@/hooks/useQuiz";
import { MOST, minutesFor, type QuizSetup as Setup, type QuizStyle } from "@/lib/quiz/setup";
import { cn } from "@/lib/utils";
import { MODES } from "./QuizParts";

/** A number with buttons either side. It can also be typed. */
export function Stepper({ label, value, min, max, step, onChange, unit }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; unit?: string }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  // 7 goes to 10 and then 15, not 12 and 17.
  const move = (by: 1 | -1) => set(by > 0 ? (Math.floor(value / step) + 1) * step : (Math.ceil(value / step) - 1) * step);
  const button = "flex h-10 w-11 shrink-0 items-center justify-center text-muted transition-colors hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-35";
  return (
    <div role="group" aria-label={label} className="flex h-10 w-full items-center overflow-hidden rounded-lg border border-line bg-panel">
      <button type="button" className={button} aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => move(-1)}><Minus size={16} /></button>
      <label className="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-[15px] font-semibold tabular-nums">
        <input
          key={value} aria-label={label} inputMode="numeric" defaultValue={value} size={3} maxLength={3}
          onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
          onBlur={(e) => { const n = parseInt(e.target.value, 10); if (Number.isInteger(n)) set(n); e.target.value = String(Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : value); }}
          className={cn("min-w-0 bg-transparent", unit ? "w-9 text-right" : "w-12 text-center")}
        />
        {unit && <span className="text-sm font-normal text-muted">{unit}</span>}
      </label>
      <button type="button" className={button} aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => move(1)}><Plus size={16} /></button>
    </div>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="grid h-10 w-full rounded-lg border border-line bg-canvas/60 p-[3px]" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(([id, text]) => (
        <label key={id} className={cn("flex cursor-pointer items-center justify-center rounded-md px-1 text-sm transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-accent", value === id ? "bg-accent font-semibold text-on-accent" : "text-muted hover:text-ink")}>
          <input type="radio" name={name} className="sr-only" checked={value === id} onChange={() => onChange(id)} />
          <span className="truncate">{text}</span>
        </label>
      ))}
    </div>
  );
}

function Line({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-[8.5rem] flex-1 text-left"><p className="text-[15px] font-medium leading-snug">{label}</p>{hint && <p className="mt-0.5 text-sm leading-snug text-muted">{hint}</p>}</div>
      <div className="setup-control">{children}</div>
    </div>
  );
}

const STYLES: Record<QuizStyle, { name: string; hint: string }> = {
  mixed: { name: "Mixed", hint: "Facts, ideas and some sums." },
  numerical: { name: "Numerical", hint: "Problems to work out, with new numbers." },
  theory: { name: "Theory", hint: "Ideas and reasons, no sums." },
};

/**
 * Everything to decide before a quiz, in rows that line up. `count` is left
 * out where the questions are already fixed.
 */
export default function QuizSetup({ setup, onSetup, mode, onMode, count, style, numerical, typing, mix }: {
  setup: Setup;
  onSetup: (s: Setup) => void;
  mode: QuizMode;
  onMode: (m: QuizMode) => void;
  count: { value: number; max: number; onChange?: (n: number) => void };
  /** Offers the kind of question, for quizzes AI makes. */
  style?: boolean;
  /** Mostly sums, which take longer. */
  numerical: boolean;
  /** Offers typing the answer. */
  typing: boolean;
  mix?: { value: boolean; onChange: (on: boolean) => void };
}) {
  const minutes = minutesFor(setup, count.value, numerical);
  const change = (patch: Partial<Setup>) => onSetup({ ...setup, ...patch });
  const each = (minutes * 60) / count.value;
  return (
    <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel/60 [container-type:inline-size]" data-quiz-setup>
      {count.onChange && <Line label="Questions" hint={`Up to ${count.max}`}><Stepper label="Questions" value={count.value} min={1} max={count.max} step={5} onChange={count.onChange} /></Line>}
      {style && <Line label="Type" hint={STYLES[setup.style].hint}><Segmented label="Type of question" value={setup.style} options={(["mixed", "numerical", "theory"] as const).map((s) => [s, STYLES[s].name])} onChange={(s) => change({ style: s, minutes: null })} /></Line>}
      {mix && <Line label="Order"><Segmented label="Order" value={mix.value ? "mix" : "same"} options={[["same", "As printed"], ["mix", "Shuffled"]]} onChange={(v) => mix.onChange(v === "mix")} /></Line>}
      {typing && <Line label="Your answers" hint={setup.entry === "type" ? "Type the number, like a real exam." : "Pick one of the options."}><Segmented label="How you answer" value={setup.entry} options={[["options", "Choose"], ["type", "Type it"]]} onChange={(entry) => change({ entry })} /></Line>}
      <Line label="Marking" hint={MODES[mode].hint}><Segmented label="When you see the answers" value={mode} options={[["one", MODES.one.name], ["full", MODES.full.name]]} onChange={onMode} /></Line>
      <Line label="Timer" hint={setup.timed ? "Ends by itself when time is up. Pauses if you close it." : "Take as long as you like."}><Segmented label="Timer" value={setup.timed ? "on" : "off"} options={[["off", "No timer"], ["on", "Timed"]]} onChange={(v) => change({ timed: v === "on" })} /></Line>
      {setup.timed && (
        <Line label="Time" hint={`${each >= 60 ? `${Number((each / 60).toFixed(1))} min` : `${Math.round(each)} sec`} a question`}>
          <Stepper label="Minutes" value={minutes} min={1} max={MOST.minutes} step={5} onChange={(n) => change({ minutes: n })} unit="min" />
          {setup.minutes !== null && <button type="button" className="mt-1.5 w-full text-center text-sm text-muted underline underline-offset-4 hover:text-ink" onClick={() => change({ minutes: null })}>Use the suggested time</button>}
        </Line>
      )}
    </div>
  );
}
