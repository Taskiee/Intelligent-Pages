"use client";

import { useRef, useState } from "react";
import { Calculator as Icon, Delete, X } from "lucide-react";
import { calculate, showNumber } from "@/lib/quiz/calc";
import { cn } from "@/lib/utils";

const KEYS = ["7", "8", "9", "÷", "(", "4", "5", "6", "×", ")", "1", "2", "3", "−", "^", "0", ".", "%", "+", "Ans"];
const FINANCE: [string, string][] = [["PV", "rate, periods, payment, final amount"], ["FV", "rate, periods, payment, amount now"], ["PMT", "rate, periods, amount now"], ["RATE", "periods, payment, amount now, final amount"], ["NPER", "rate, payment, amount now"], ["NPV", "rate, cash 1, cash 2"], ["IRR", "cash 0, cash 1, cash 2"], ["EFFECT", "yearly rate, times a year"], ["√", "number"], ["LN", "number"], ["EXP", "number"]];

/** For working out sums during a quiz. It takes Excel's money functions too. */
export default function Calculator({ onUse }: { /** Puts the result in the answer box. */ onUse?: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [last, setLast] = useState<{ sum: string; value: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const put = (s: string) => {
    const el = box.current;
    const [a, b] = [el?.selectionStart ?? text.length, el?.selectionEnd ?? text.length];
    // After an answer, an operator carries on from it and a number starts again.
    const start = last && !text && /^[÷×−+^%]$/.test(s) ? "Ans" : "";
    setText(start + text.slice(0, a) + s + text.slice(b));
    setError(null);
    requestAnimationFrame(() => { const at = a + s.length + start.length; el?.setSelectionRange(at, at); });
  };
  const work = () => {
    if (!text.trim()) return;
    try {
      setLast({ sum: text, value: calculate(text, last?.value ?? 0) });
      setText("");
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const back = () => { const at = box.current?.selectionStart ?? text.length; if (at) setText(text.slice(0, at - 1) + text.slice(at)); requestAnimationFrame(() => box.current?.setSelectionRange(at - 1, at - 1)); };
  if (!open) return <button type="button" className="btn" aria-expanded={false} onClick={() => setOpen(true)}><Icon size={16} />Calculator</button>;
  const fn = /([A-Z√]+)\($/.exec(text)?.[1];
  const key = "flex h-11 items-center justify-center rounded-lg text-[17px] tabular-nums transition-colors active:scale-[0.97]";
  return (
    <section aria-label="Calculator" className="w-full max-w-sm rounded-xl border border-line bg-panel p-3">
      <div className="flex items-center justify-between pl-1"><p className="text-sm font-medium">Calculator</p><button type="button" className="btn btn-quiet btn-icon -mr-1 h-9 min-h-9" aria-label="Close calculator" onClick={() => setOpen(false)}><X size={16} /></button></div>
      <div className="mt-1 rounded-lg border border-line bg-canvas/70 px-3 py-2 text-right">
        <p className="h-5 truncate text-sm text-muted">{last && `${last.sum} =`}</p>
        <output className={cn("block truncate text-2xl font-semibold tabular-nums", !last && "text-muted")}>{last ? showNumber(last.value) : "0"}</output>
        <input ref={box} aria-label="Calculation" autoComplete="off" autoCapitalize="characters" spellCheck={false} inputMode="none" value={text} placeholder="Type or tap a sum" onChange={(e) => (setText(e.target.value), setError(null))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); work(); } e.stopPropagation(); }} className="mt-1 w-full border-t border-line bg-transparent pt-1.5 text-right font-medium placeholder:font-normal placeholder:text-muted" />
      </div>
      <p role="status" className={cn("min-h-5 px-1 pt-1 text-sm", error ? "text-danger" : "text-muted")}>{error ?? (fn ? FINANCE.find(([f]) => f === fn)?.[1] : "")}</p>
      <div className="flex gap-1.5 overflow-x-auto pb-2 pt-1 [scrollbar-width:none]">{FINANCE.map(([f]) => <button key={f} type="button" onClick={() => put(`${f}(`)} className="h-8 shrink-0 rounded-md border border-line px-2.5 text-sm text-muted hover:bg-raised hover:text-ink">{f}</button>)}<button type="button" onClick={() => put(",")} className="h-8 shrink-0 rounded-md border border-line px-3 text-sm text-muted hover:bg-raised hover:text-ink" aria-label="Comma">,</button></div>
      <div className="grid grid-cols-5 gap-1.5">
        {KEYS.map((k) => <button key={k} type="button" onClick={() => put(k)} className={cn(key, /[\d.]/.test(k) ? "bg-raised hover:bg-line" : "border border-line text-muted hover:bg-raised hover:text-ink", k === "Ans" && "text-sm")}>{k}</button>)}
        <button type="button" className={cn(key, "border border-line text-muted hover:bg-raised")} aria-label="Clear" onClick={() => (setText(""), setLast(null), setError(null))}>C</button>
        <button type="button" className={cn(key, "border border-line text-muted hover:bg-raised")} aria-label="Delete last" onClick={back}><Delete size={18} /></button>
        <button type="button" className={cn(key, "col-span-3 bg-accent font-semibold text-on-accent hover:bg-accent/85")} aria-label="Work it out" onClick={work}>=</button>
      </div>
      {onUse && last && <button type="button" className="btn mt-2 w-full" onClick={() => onUse(showNumber(Number(last.value.toFixed(4))))}>Use {showNumber(Number(last.value.toFixed(4)))} as my answer</button>}
    </section>
  );
}
