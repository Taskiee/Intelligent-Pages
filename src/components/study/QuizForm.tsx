"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import type { Quiz } from "@/hooks/useQuiz";
import { LONGEST_REQUEST, MOST, countIn } from "@/lib/quiz/setup";
import { cn } from "@/lib/utils";
import { pageSpan } from "@/lib/when";
import QuizSetup from "./QuizSetup";

/** Everything asked before AI writes a quiz: the reader's own prompt, then the settings. */
export default function QuizForm({ q, onStart, onClose }: { q: Quiz; onStart: () => void; onClose: () => void }) {
  const { setup, setSetup, request, setRequest } = q;
  const numerical = setup.style === "numerical";
  const [fromPrompt, setFromPrompt] = useState<number | null>(null);
  const over = request.length - LONGEST_REQUEST;
  const write = (text: string) => {
    setRequest(text);
    // "Make 15 MCQs…" sets the number, unless it's what the prompt said already.
    const said = countIn(text);
    if (said === countIn(request)) return;
    setFromPrompt(said);
    if (said) setSetup({ ...setup, count: Math.min(said, MOST.questions), minutes: null });
  };
  const older = q.requests.filter((r) => r !== request.trim()).slice(0, 3);
  return (
    <Dialog title="Make a quiz" description={`From ${pageSpan(q.range)}, the part you've just read.`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (over <= 0) onStart(); }}>
        <label className="block">
          <span className="text-[15px] font-medium">Your prompt</span> <span className="text-sm text-muted">Optional</span>
          <textarea
            autoFocus rows={5} value={request} onChange={(e) => write(e.target.value)} aria-invalid={over > 0 || undefined} aria-describedby="quiz-prompt-hint"
            placeholder="Paste or write how you want the questions. For example: case-based questions like a CFA Level 1 exam, with tricky options and short explanations."
            className="field mt-1.5 block max-h-60 min-h-32 w-full resize-y py-2.5 text-[15px] leading-relaxed"
          />
        </label>
        <p id="quiz-prompt-hint" className={cn("mt-1.5 text-sm", over > 0 ? "text-danger" : "text-muted")}>
          {over > 0 ? `Too long by ${over} ${over === 1 ? "letter" : "letters"}. Shorten it a little.`
            : fromPrompt ? (fromPrompt > MOST.questions ? `Your prompt asks for ${fromPrompt} questions. ${MOST.questions} is the most at once.` : `Set to ${fromPrompt} ${fromPrompt === 1 ? "question" : "questions"}, from your prompt.`)
            : !numerical && /\b(numericals?|calculat\w*|sums)\b/i.test(request) ? "For sums, choose Numerical below. Owld then works out every answer itself."
            : "Gemini follows this when it writes the questions."}
        </p>
        {older.length > 0 && (
          <div className="mt-3">
            <p className="text-sm text-muted">Used before</p>
            <ul className="mt-1.5 space-y-1.5">
              {older.map((r) => <li key={r}><button type="button" title={r} onClick={() => write(r)} className="flex min-h-9 w-full items-center gap-2 rounded-lg border border-line px-3 text-left text-sm text-muted hover:bg-raised hover:text-ink"><RotateCcw size={14} className="shrink-0" /><span className="truncate">{r}</span></button></li>)}
            </ul>
          </div>
        )}
        <div className="mt-5"><QuizSetup setup={setup} onSetup={setSetup} mode={q.mode} onMode={q.setMode} count={{ value: setup.count, max: MOST.questions, onChange: (count) => (setFromPrompt(null), setSetup({ ...setup, count, minutes: null })) }} style numerical={numerical} typing={numerical} /></div>
        {q.quiz && !q.quiz.submitted && <p className="mt-3 text-sm text-muted">This replaces the quiz you have open.</p>}
        <div className="sticky bottom-0 -mx-5 -mb-5 mt-5 flex justify-end gap-2 border-t border-line bg-panel px-5 py-4 sm:-mx-6 sm:-mb-6 sm:px-6">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary max-sm:flex-1" disabled={over > 0}>Make quiz</button>
        </div>
      </form>
    </Dialog>
  );
}
