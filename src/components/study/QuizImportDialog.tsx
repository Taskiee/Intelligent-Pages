"use client";

import { useEffect, useRef, useState } from "react";
import { CloudUpload, FileText, X } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { useQuizMode, useQuizSetup } from "@/hooks/useQuiz";
import { useSessions } from "@/hooks/useSessions";
import type { Filled } from "@/lib/ai/paper";
import { titleFromFile } from "@/lib/progress";
import { cutPictures, fillGaps, isNumeric, readPaper, toQuestions, type ReadPaper, type Step } from "@/lib/quiz/importPaper";
import { PAPER_LIMITS, isPlayable, paperKind, type PaperItem } from "@/lib/quiz/paper";
import { savePictures } from "@/lib/quiz/pictures";
import { minutesFor, newTimer, pickQuestions, type QuizStyle } from "@/lib/quiz/setup";
import { cn } from "@/lib/utils";
import QuizSetup from "./QuizSetup";

const MAX_MB = 50;
type Stage = "pick" | "reading" | "found" | "filling";

/** Upload a question paper, see what it holds, and let AI fill in only what's missing. */
export default function QuizImportDialog({ onClose, onReady }: { onClose: () => void; onReady: (sessionId: string) => void }) {
  const [stage, setStage] = useState<Stage>("pick");
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [paper, setPaper] = useState<ReadPaper | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [ready, setReady] = useState(0);
  const [mode, setMode] = useQuizMode();
  const [setup, setSetup] = useQuizSetup();
  /** How many of the questions to use. Null is all of them. */
  const [some, setSome] = useState<number | null>(null);
  const [mix, setMix] = useState(false);
  const { record } = useSessions();
  const input = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const filled = useRef(new Map<string, Filled>());
  useEffect(() => () => job.current?.abort(), []);

  async function run(work: (signal: AbortSignal) => Promise<void>, onFail: () => void) {
    job.current?.abort();
    const { signal } = (job.current = new AbortController());
    setError(null);
    setStep(null);
    try {
      await work(signal);
    } catch (err) {
      if (signal.aborted) return;
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      onFail();
    }
  }

  function read(chosen: File | undefined) {
    if (!chosen) return;
    if (chosen.size > MAX_MB * 1024 * 1024) return setError(`This file is over ${MAX_MB} MB. Choose a smaller one.`);
    setFile(chosen);
    setStage("reading");
    filled.current = new Map();
    setReady(0);
    void run(async (signal) => {
      const found = await readPaper(chosen, setStep, signal);
      setPaper(found);
      setSome(null);
      // Numbers without options are meant to be typed.
      const typed = found.items.some((x) => !x.options.length && isNumeric(x));
      setSetup({ ...setup, minutes: null, ...(typed ? { entry: "type" as const } : {}) });
      setStage("found");
    }, () => setStage("pick"));
  }

  const total = paper?.items.length ?? 0;
  const count = Math.min(some ?? total, total);
  const sums = paper?.items.filter(isNumeric).length ?? 0;
  const numerical = sums * 2 > total;
  const typing = setup.entry === "type";
  // Kept until something changes, so trying again carries on with the same questions.
  const [picked, setPicked] = useState<PaperItem[] | null>(null);

  async function play(items: PaperItem[], signal: AbortSignal) {
    const questions = toQuestions(items, filled.current, typing);
    const pictures = await cutPictures(file!, items, setStep, signal);
    signal.throwIfAborted();
    const id = Object.keys(pictures).length ? crypto.randomUUID() : undefined;
    if (id) void savePictures(id, pictures);
    const style: QuizStyle = numerical ? "numerical" : "mixed";
    onReady(record({ mode, questions, concepts: null, range: null, answers: {}, at: 0, submitted: false, style, entry: setup.entry, ...(id ? { pictures: id } : {}), ...(setup.timed ? { timer: newTimer(minutesFor(setup, questions.length, numerical)) } : {}) }, { title: titleFromFile(file!.name) }));
  }
  /** `short` starts with the questions that are ready. */
  function start(short = false) {
    if (!paper) return;
    const items = picked ?? pickQuestions(paper.items, count, mix);
    setPicked(items);
    setStage("filling");
    void run(async (signal) => {
      if (!short) {
        await fillGaps(items, filled.current, typing, setStep, signal);
        const playable = toQuestions(items, filled.current, typing).length;
        if (playable < items.length) throw new Error(`AI couldn't complete ${items.length - playable} of the ${items.length} questions.`);
      }
      await play(items, signal);
    }, () => {
      setReady(toQuestions(items, filled.current, typing).length);
      setStage("found");
    });
  }
  /** Stops the work and goes back a step. What AI has finished is kept. */
  function stop() {
    job.current?.abort();
    setError(null);
    setStage(stage === "filling" ? "found" : "pick");
  }
  const changed = <T,>(set: (v: T) => void) => (v: T) => (set(v), setPicked(null), setError(null));

  const working = stage === "reading" || stage === "filling";
  return (
    <Dialog title="Quiz from your own PDF" description={stage === "pick" ? "Upload a PDF of questions. If options, answers or explanations are missing, AI fills them in." : file?.name} onClose={onClose}>
      {stage === "pick" && (
        <>
          <input ref={input} type="file" accept=".pdf,application/pdf" className="hidden" aria-label="Choose a question PDF" onChange={(e) => (read(e.target.files?.[0]), (e.target.value = ""))} />
          <div
            onDragOver={(e) => (e.preventDefault(), setDragging(true))}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
            onDrop={(e) => (e.preventDefault(), e.stopPropagation(), setDragging(false), read(e.dataTransfer.files[0]))}
            className={cn("flex flex-col items-center rounded-xl border px-4 py-9 text-center transition-colors", dragging ? "border-accent bg-raised" : "border-line bg-canvas/40")}
          >
            <CloudUpload size={32} strokeWidth={1.6} />
            <p className="mt-4 font-medium">Drag and drop your PDF here</p>
            <button type="button" className="btn mt-3" onClick={() => input.current?.click()}>Choose a PDF</button>
            <p className="mt-4 text-sm text-muted">Up to {MAX_MB} MB, {PAPER_LIMITS.pages} pages and {PAPER_LIMITS.questions} questions. Scans work too, but take longer.</p>
          </div>
        </>
      )}
      {error && <p role="alert" className={cn("text-sm text-danger", stage === "pick" ? "mt-3" : "mb-4")}>{error}</p>}
      {working && (
        <div role="status">
          <p>{step?.label ?? "Opening the file"}</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${step ? Math.max(4, Math.round((step.done / Math.max(1, step.total)) * 100)) : 4}%` }} /></div>
          <p className="mt-3 text-sm text-muted">Keep this open. A long paper can take a few minutes.</p>
        </div>
      )}
      {stage === "found" && paper && <Found paper={paper} typing={typing} />}
      {stage === "found" && <div className="mt-4"><QuizSetup setup={setup} onSetup={changed(setSetup)} mode={mode} onMode={setMode} count={{ value: count, max: total, onChange: (n) => (changed(setSome)(n), setSetup({ ...setup, minutes: null })) }} mix={{ value: mix, onChange: changed(setMix) }} numerical={numerical} typing={sums > 0} /></div>}
      <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-line pt-5">
        {working ? <button type="button" className="btn" onClick={stop}><X size={16} />{stage === "reading" ? "Cancel reading" : "Cancel"}</button> : <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>}
        {stage === "found" && <button type="button" className="btn" onClick={() => (setStage("pick"), setPaper(null), setError(null))}>Choose another</button>}
        {stage === "found" && error && ready > 0 && <button type="button" className="btn" onClick={() => start(true)}>Start with {ready} {ready === 1 ? "question" : "questions"}</button>}
        {stage === "found" && <button type="button" className="btn btn-primary max-sm:w-full" onClick={() => start()}>{error ? "Try again" : "Start quiz"}</button>}
      </div>
    </Dialog>
  );
}

function Found({ paper, typing }: { paper: ReadPaper; typing: boolean }) {
  const { total, options, answers, explanations } = paperKind(paper.items);
  // Answers that point at options the file has, or give the answer in words.
  const typed = typing ? paper.items.filter((x) => !x.options.length && isNumeric(x)).length : 0;
  const kept = [paper.items.some((x) => x.tables) && "tables", paper.items.some((x) => x.figures || x.steps?.some((s) => "crop" in s)) && "formulas and charts"].filter(Boolean).join(", ");
  const rows: [string, number, string][] = [...(typed === total ? [] : [["Options", options + typed, "AI will write"] as [string, number, string]]), ["Answers", answers, "AI will work out"], ["Explanations", explanations, "AI will write"]];
  const notes = [
    paper.scanned > 0 && `${paper.scanned === 1 ? "1 page is" : `${paper.scanned} pages are`} scanned. Digits can be misread, so compare any that look wrong with your PDF.`,
    paper.several > 0 && `${paper.several} left out, because more than one answer is right.`,
    paper.trimmed > 0 && `Only the first ${PAPER_LIMITS.questions} questions are used. ${paper.trimmed} more were found.`,
    paper.pagesSkipped > 0 && `Only the first ${PAPER_LIMITS.pages} pages were read.`,
  ].filter(Boolean);
  return (
    <div>
      <p className="flex items-center gap-2.5 text-lg font-semibold"><FileText size={19} />{total} {total === 1 ? "question" : "questions"} found</p>
      <dl className="mt-3 divide-y divide-line rounded-lg border border-line text-[15px]">
        {rows.map(([label, n, verb]) => (
          <div key={label} className="flex justify-between gap-4 px-4 py-2.5"><dt>{label}</dt><dd className="text-right text-muted">{n === total ? "In your PDF" : n === 0 ? `${verb} these` : `${n} in your PDF, ${verb} ${total - n}`}</dd></div>
        ))}
        {kept && <div className="flex justify-between gap-4 px-4 py-2.5"><dt>{kept[0].toUpperCase() + kept.slice(1)}</dt><dd className="text-right text-muted">Shown as printed</dd></div>}
      </dl>
      {paper.items.some((x) => !isPlayable(x)) && <p className="mt-3 text-sm text-muted">AI can make mistakes. Anything it adds is labelled in the quiz.</p>}
      {notes.map((n) => <p key={n as string} className="mt-2 text-sm text-muted">{n}</p>)}
    </div>
  );
}
