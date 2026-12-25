"use client";

import { ArrowRight, Check, X } from "lucide-react";
import { quizAnswered, quizScore, type Play, type Quiz, type QuizMode, type SavedQuiz } from "@/hooks/useQuiz";
import type { QuizQuestion } from "@/lib/ai/quiz";
import { letter } from "@/lib/quiz/paper";
import { cn } from "@/lib/utils";
import { pageSpan } from "@/lib/when";

export const MODES: Record<QuizMode, { name: string; hint: string }> = {
  one: { name: "One shot", hint: "See the answer right after each question." },
  full: { name: "Full shot", hint: "Answer every question, then see all the answers together." },
};

export function ModePicker({ mode, onMode }: { mode: QuizMode; onMode: (m: QuizMode) => void }) {
  return (
    <div className="max-w-sm">
      <label className="block text-sm text-muted">
        When do you want the answers?
        <select data-quiz-mode aria-describedby="quiz-mode-hint" className="field mt-1.5 w-full pr-8 text-[15px] text-ink" value={mode} onChange={(e) => onMode(e.target.value as QuizMode)}>
          {(["one", "full"] as const).map((m) => <option key={m} value={m}>{MODES[m].name}</option>)}
        </select>
      </label>
      <p id="quiz-mode-hint" className="mt-1.5 text-sm text-muted">{MODES[mode].hint}</p>
    </div>
  );
}

export function CloseQuiz({ onClose }: { onClose: () => void }) {
  return <button className="btn shrink-0" onClick={onClose}><X size={16} />Close quiz</button>;
}

/** Where you are in the quiz. Long papers get numbers, because dozens of bars are too thin to tap. */
export function QuizTrack({ play }: { play: Play }) {
  const { questions, answers } = play.quiz;
  const many = questions.length > 15;
  return (
    <div className={cn("mt-2.5 flex", many ? "max-h-28 flex-wrap gap-1.5 overflow-y-auto p-1" : "gap-2")}>
      {questions.map((q, i) => {
        const answered = answers[q.id] !== undefined;
        const here = i === play.at;
        return (
          <button key={q.id} aria-label={`Question ${i + 1}${answered ? ", answered" : ""}`} aria-current={here || undefined} onClick={() => play.goTo(i)} className={many ? cn("h-8 min-w-8 rounded px-1.5 text-sm tabular-nums", here ? "bg-accent font-semibold text-on-accent" : answered ? "bg-raised text-ink" : "border border-line text-muted hover:text-ink") : "flex-1 py-1.5"}>
            {many ? i + 1 : <span className={cn("block h-1.5 rounded-full", here ? "bg-accent" : answered ? "bg-muted" : "bg-raised")} />}
          </button>
        );
      })}
    </div>
  );
}

/** Next, or See results on the last question. Results wait until everything is answered. */
export function QuizForward({ play }: { play: Play }) {
  if (play.at < play.quiz.questions.length - 1) return <button className="btn btn-primary" onClick={() => play.goTo(play.at + 1)}>Next question<ArrowRight size={17} /></button>;
  return <button className="btn btn-primary" disabled={play.unanswered > 0} onClick={play.submit}>See results</button>;
}

/** On the last question, says what's still open and leads there. */
export function QuizLeft({ play }: { play: Play }) {
  if (!play.unanswered || play.at < play.quiz.questions.length - 1) return null;
  return (
    <p className="mt-3 text-right text-sm text-muted">
      {play.unanswered === 1 ? "1 question" : `${play.unanswered} questions`} left before you can see results.
      {play.nextOpen !== play.at && <> <button className="link" onClick={() => play.goTo(play.nextOpen)}>Go to question {play.nextOpen + 1}</button></>}
    </p>
  );
}

/** Making a quiz from a book. `finished` also offers the last results, where there's no list of them nearby. */
export function QuizStart({ q, onPlay, finished }: { q: Quiz; onPlay?: () => void; finished?: boolean }) {
  const make = async (basic = false) => { if (await q.make(basic)) onPlay?.(); };
  if (q.busy) return <p role="status">Writing questions from {pageSpan(q.range)}. This can take up to a minute.</p>;
  if (q.error)
    return (
      <div role="alert" className="note">
        <p>{q.error}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => make()}>Try again</button>
          <button className="btn" onClick={() => make(true)}>Use basic practice</button>
          <button className="btn btn-quiet" onClick={q.clearError}>Back</button>
        </div>
      </div>
    );
  const saved = q.quiz && (!q.quiz.submitted || finished) ? q.quiz : null;
  const answered = saved ? quizAnswered(saved) : 0;
  return (
    <>
      {saved && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
          <div>
            <p className="font-medium">{saved.submitted ? "Your last quiz" : "You have a quiz open"}</p>
            <p className="mt-0.5 text-sm text-muted">{saved.submitted ? `${quizScore(saved)} of ${saved.questions.length} right` : `${answered} of ${saved.questions.length} answered`}{saved.range && `, ${pageSpan(saved.range)}`}{answered > 0 && `, ${MODES[saved.mode ?? "full"].name}`}</p>
          </div>
          <button className="btn" onClick={() => (q.reopen(), onPlay?.())}>{saved.submitted ? "See results" : "Continue quiz"}</button>
        </div>
      )}
      <p>Five questions on what you&apos;ve just read, {pageSpan(q.range)}.</p>
      <p className="mt-1 text-sm text-muted">Any you miss are saved as a revision card.</p>
      <div className="mt-5"><ModePicker mode={q.mode} onMode={q.setMode} /></div>
      <button className="btn btn-primary mt-5" onClick={() => make()}>{saved ? "Make a new quiz" : "Make a quiz"}</button>
      {saved && !saved.submitted && <p className="mt-2 text-sm text-muted">This replaces the quiz you have open.</p>}
    </>
  );
}

/** Says plainly which parts didn't come from the uploaded file. */
function AiNote({ question: { ai } }: { question: QuizQuestion }) {
  if (!ai) return null;
  const parts = [ai.options && "options", ai.answer && "answer", ai.explanation && "explanation"].filter(Boolean) as string[];
  if (!parts.length && !ai.unsure) return null;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return (
    <p className="mt-2 text-sm text-muted">
      {list && `The ${list} came from AI, not your PDF. `}
      {ai.unsure && <span className="text-ink">{ai.answer ? "AI wasn't sure of this answer, so check it." : "AI thinks the printed answer may be wrong, so check it."}</span>}
    </p>
  );
}

type OnGo = ((page: number) => void) | undefined;
export function QuizOptions({ play, large, onGo }: { play: Play; large?: boolean; onGo?: OnGo }) {
  const { question, quiz } = play;
  const chosen = quiz.answers[question.id];
  const row = cn("flex items-start gap-4 rounded-lg border text-left leading-snug transition-colors", large ? "px-5 py-4" : "px-3.5 py-3 text-[15px]");
  const oneShot = quiz.mode === "one";
  const marked = oneShot && chosen !== undefined;
  const right = chosen === question.correctIndex;
  return (
    <fieldset className="min-w-0">
      <legend className={cn("whitespace-pre-line break-words font-semibold leading-snug", large ? "max-w-2xl text-xl sm:text-2xl" : "text-lg")}>{question.prompt}</legend>
      {question.passage && <div className="mt-4 max-h-64 overflow-auto whitespace-pre-line rounded-lg border border-line bg-canvas/50 p-4 text-[15px] leading-relaxed" tabIndex={0} aria-label="Passage">{question.passage}</div>}
      <div className={cn("space-y-2.5", large ? "mt-7" : "mt-4")}>
        {question.options.map((o, i) => oneShot ? (
          // Buttons, because arrow keys on radio buttons would pick (and lock in) an answer while moving.
          <button
            key={i} type="button" aria-pressed={chosen === i} aria-disabled={marked} onClick={() => play.answer(question.id, i)}
            className={cn(row, "w-full", !marked ? "border-line bg-canvas/50 hover:bg-raised/60" : i === question.correctIndex ? "cursor-default border-good bg-good/10" : i === chosen ? "cursor-default border-danger bg-danger/10" : "cursor-default border-line bg-canvas/50 text-muted")}
          >
            <span className="font-semibold">{letter(i)}.</span>
            <span className="min-w-0 flex-1 break-words">{o}</span>
            {marked && i === question.correctIndex && <Check size={18} className="mt-0.5 shrink-0 text-good" aria-label="Right answer" />}
            {marked && i === chosen && !right && <X size={18} className="mt-0.5 shrink-0 text-danger" aria-label="Your answer, wrong" />}
          </button>
        ) : (
          <label key={i} className={cn(row, "cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent", chosen === i ? "border-accent bg-raised" : "border-line bg-canvas/50 hover:bg-raised/60")}>
            <input type="radio" name={question.id} className="sr-only" checked={chosen === i} onChange={() => play.answer(question.id, i)} />
            <span className="font-semibold">{letter(i)}.</span>
            <span className="min-w-0 flex-1 break-words">{o}</span>
            {chosen === i && <Check size={18} className="mt-0.5 shrink-0" aria-label="Selected" />}
          </label>
        ))}
      </div>
      {oneShot && (
        <div role="status">
          {marked && (
            <div className="mt-5 border-t border-line pt-4">
              <p className={cn("font-semibold", right ? "text-good" : "text-danger")}>{right ? "Right" : `Wrong. The answer is ${letter(question.correctIndex)}.`}</p>
              {question.explanation && <p className="mt-1.5 text-[15px] text-muted">{question.explanation}</p>}
              <AiNote question={question} />
              {onGo && question.page && <button type="button" className="link mt-1.5 text-sm" onClick={() => onGo(question.page!)}>Go to page {question.page}</button>}
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

/** Score, then every question with your answer and the right one. `children` holds what to do next. */
export function QuizResults({ quiz, note, onClose, onGo, children }: { quiz: SavedQuiz; note: string; onClose: () => void; onGo?: OnGo; children?: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-start justify-between gap-3"><h2 className="text-2xl font-semibold tracking-tight">{quizScore(quiz)} of {quiz.questions.length} right</h2><CloseQuiz onClose={onClose} /></div>
      <p className="mt-1 text-muted">{note}</p>
      {children}
      <ol className="mt-6 space-y-5">
        {quiz.questions.map((x, i) => {
          const chosen = quiz.answers[x.id];
          return (
            <li key={x.id} className="border-t border-line pt-4">
              <p className="whitespace-pre-line break-words font-medium">{i + 1}. {x.prompt}</p>
              {x.passage && <details className="mt-1.5 text-sm"><summary className="cursor-pointer text-muted">Show the passage</summary><p className="mt-2 whitespace-pre-line">{x.passage}</p></details>}
              {chosen !== x.correctIndex && <p className="mt-2 flex gap-2 text-sm text-danger"><X size={17} className="shrink-0" />{chosen === undefined ? "Not answered" : x.options[chosen]}</p>}
              <p className="mt-1.5 flex gap-2 text-sm text-good"><Check size={17} className="shrink-0" />{x.options[x.correctIndex]}</p>
              {x.explanation && <p className="mt-2 text-sm text-muted">{x.explanation}</p>}
              <AiNote question={x} />
              {onGo && x.page && <button className="link mt-1.5 text-sm" onClick={() => onGo(x.page!)}>Go to page {x.page}</button>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** What to do after a quiz made from a book. */
export function BookQuizNext({ q, onPlay }: { q: Quiz; onPlay?: () => void }) {
  return (
    <>
      <div className="mt-5"><ModePicker mode={q.mode} onMode={q.setMode} /></div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={async () => { if (await q.make()) onPlay?.(); }}>New quiz on {pageSpan(q.range)}</button>
        {q.quiz?.concepts && <button className="btn" disabled={q.quiz.conceptsSaved} onClick={q.saveConcepts}>{q.quiz.conceptsSaved ? "Key concepts saved" : "Save key concepts as a card"}</button>}
      </div>
    </>
  );
}

export const bookResultNote = (quiz: SavedQuiz) => (quizScore(quiz) === quiz.questions.length ? `You know ${quiz.range ? pageSpan(quiz.range) : "this"} well.` : "The ones you missed are saved in Cards, and come back tomorrow for revision.");
