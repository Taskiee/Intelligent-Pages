"use client";

import { useEffect, useRef, useState } from "react";
import { CloudUpload, FileText } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { useQuizMode } from "@/hooks/useQuiz";
import { useSessions } from "@/hooks/useSessions";
import type { Filled } from "@/lib/ai/paper";
import { titleFromFile } from "@/lib/progress";
import { fillGaps, readPaper, toQuestions, type ReadPaper, type Step } from "@/lib/quiz/importPaper";
import { PAPER_LIMITS, isPlayable, paperKind, type PaperItem } from "@/lib/quiz/paper";
import { cn } from "@/lib/utils";
import { ModePicker } from "./QuizParts";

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
      setStage("found");
    }, () => setStage("pick"));
  }

  function play(items: PaperItem[]) {
    const questions = toQuestions(items, filled.current);
    onReady(record({ mode, questions, concepts: null, range: null, answers: {}, at: 0, submitted: false }, { title: titleFromFile(file!.name) }));
  }
  function start() {
    if (!paper) return;
    setStage("filling");
    void run(async (signal) => {
      await fillGaps(paper.items, filled.current, setStep, signal);
      const playable = toQuestions(paper.items, filled.current);
      if (playable.length < paper.items.length) {
        setReady(playable.length);
        throw new Error(`AI couldn't complete ${paper.items.length - playable.length} of the ${paper.items.length} questions.`);
      }
      play(paper.items);
    }, () => {
      setReady(toQuestions(paper.items, filled.current).length);
      setStage("found");
    });
  }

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
      {stage === "found" && paper && <Found paper={paper} />}
      {stage === "found" && <div className="mt-5"><ModePicker mode={mode} onMode={setMode} /></div>}
      <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-line pt-5">
        <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
        {stage === "found" && <button type="button" className="btn" onClick={() => (setStage("pick"), setPaper(null), setError(null))}>Choose another</button>}
        {stage === "found" && error && ready > 0 && <button type="button" className="btn" onClick={() => play(paper!.items)}>Start with {ready} {ready === 1 ? "question" : "questions"}</button>}
        {stage === "found" && <button type="button" className="btn btn-primary" onClick={start}>{error ? "Try again" : "Start quiz"}</button>}
      </div>
    </Dialog>
  );
}

function Found({ paper }: { paper: ReadPaper }) {
  const { total, options, answers, explanations } = paperKind(paper.items);
  // Answers that point at options the file has, or give the answer in words.
  const rows: [string, number, string][] = [["Options", options, "AI will write"], ["Answers", answers, "AI will work out"], ["Explanations", explanations, "AI will write"]];
  const notes = [
    paper.pictures && "This PDF has pictures or charts, which aren't shown in the quiz.",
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
      </dl>
      {paper.items.some((x) => !isPlayable(x)) && <p className="mt-3 text-sm text-muted">AI can make mistakes. Anything it adds is labelled in the quiz.</p>}
      {notes.map((n) => <p key={n as string} className="mt-2 text-sm text-muted">{n}</p>)}
    </div>
  );
}
