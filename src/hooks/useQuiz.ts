"use client";

import { useCallback, useRef, useState } from "react";
import { QuizError, askForQuiz, recentPages } from "@/components/study/recentPages";
import { toast } from "@/components/ui/Toasts";
import type { Concepts, QuizQuestion } from "@/lib/ai/quiz";
import { generateFallbackQuiz } from "@/lib/quiz/fallbackGenerator";
import type { Pictures } from "@/lib/quiz/pictures";
import { USUAL, isNumber, markTyped, minutesFor, newTimer, type QuizSetup, type QuizStyle, type Timer } from "@/lib/quiz/setup";
import { quizPageRange } from "@/lib/study/rules";
import { forgetStudyState, useStudyReady, useStudyState } from "@/lib/study/store";
import type { Book } from "@/lib/types/database.types";
import { pageSpan } from "@/lib/when";
import { useCards } from "./useCards";
import { useQuizRewards } from "./useQuizRewards";
import { useReview } from "./useReview";
import type { GetDoc } from "./useLazyDoc";
import { useSessions } from "./useSessions";

/** "one": each answer is marked straight away. "full": nothing is marked until the end. */
export type QuizMode = "one" | "full";

export type SavedQuiz = {
  /** Missing on quizzes made before there was a choice; those are marked at the end. */
  mode?: QuizMode;
  questions: QuizQuestion[];
  concepts: Concepts | null;
  /** Null for quizzes made from an uploaded question paper. */
  range: { from: number; to: number } | null;
  answers: Record<string, number>;
  at: number;
  submitted: boolean;
  /** Put away for now. It can be opened again until a new one is made. */
  closed?: boolean;
  conceptsSaved?: boolean;
  provider?: string;
  /** Its entry in the list of previous quizzes, once finished. */
  sessionId?: string;
  style?: QuizStyle;
  /** The prompt it was made from. */
  request?: string;
  /** Missing when it isn't timed. */
  timer?: Timer;
  /** It ended because time ran out. */
  timeUp?: boolean;
  /** Numbers are typed rather than chosen. `typed` holds what was written, and `answers` whether it was right. */
  entry?: QuizSetup["entry"];
  typed?: Record<string, string>;
  /** Where its pictures are kept, or the pictures themselves in a shared quiz. */
  pictures?: string;
  pics?: Pictures;
};
/** The same quiz, ready to take from the start. */
export const afresh = (quiz: SavedQuiz, change: Partial<SavedQuiz> = {}): SavedQuiz => ({ ...quiz, answers: {}, typed: {}, at: 0, submitted: false, closed: false, timeUp: undefined, sessionId: undefined, ...(quiz.timer ? { timer: { ...quiz.timer, used: 0, run: Date.now() } } : {}), ...change });
type SetQuiz = (next: SavedQuiz) => void;

export const useQuizMode = () => useStudyState<QuizMode>("global", "quizMode", "full");
export const useQuizSetup = () => useStudyState<QuizSetup>("global", "quizSetup", USUAL);
export const quizScore = (quiz: SavedQuiz) => quiz.questions.filter((q) => quiz.answers[q.id] === q.correctIndex).length;
export const quizAnswered = (quiz: SavedQuiz) => quiz.questions.filter((q) => quiz.answers[q.id] !== undefined).length;

/** Playing a quiz, wherever it is kept. */
export function playQuiz(quiz: SavedQuiz, setQuiz: SetQuiz, onFinish: (done: SavedQuiz) => SavedQuiz) {
  const at = Math.min(quiz.at, quiz.questions.length - 1);
  const nextOpen = quiz.questions.findIndex((q) => quiz.answers[q.id] === undefined);
  return {
    quiz, at, nextOpen,
    question: quiz.questions[at],
    unanswered: quiz.questions.length - quizAnswered(quiz),
    answer(id: string, option: number) {
      if (quiz.submitted) return;
      // The right answer is already showing, so a One shot answer is final.
      if (quiz.mode === "one" && quiz.answers[id] !== undefined) return;
      setQuiz({ ...quiz, answers: { ...quiz.answers, [id]: option } });
    },
    /** Without options, or when the person chose to type numbers. One shot marks it only once it's final. */
    type(id: string, text: string, final = quiz.mode !== "one") {
      const q = quiz.questions.find((x) => x.id === id);
      if (!q || quiz.submitted || (quiz.mode === "one" && quiz.answers[id] !== undefined)) return;
      const answers = { ...quiz.answers };
      if (final && isNumber(text)) answers[id] = markTyped(q, text);
      else delete answers[id];
      setQuiz({ ...quiz, typed: { ...quiz.typed, [id]: text }, answers });
    },
    /** Notes the time used, so closing the quiz or the app doesn't lose it. */
    tick(used: number) {
      if (!quiz.submitted && quiz.timer) setQuiz({ ...quiz, timer: { ...quiz.timer, used: Math.min(used, quiz.timer.limit) } });
    },
    timeUp() {
      if (!quiz.submitted && quiz.timer) setQuiz(onFinish({ ...quiz, submitted: true, timeUp: true, timer: { ...quiz.timer, used: quiz.timer.limit } }));
    },
    goTo: (n: number) => setQuiz({ ...quiz, at: Math.max(0, Math.min(quiz.questions.length - 1, n)) }),
    /** Results open only once every question has an answer. */
    submit(used?: number) {
      if (!quiz.submitted && nextOpen < 0) setQuiz(onFinish({ ...quiz, submitted: true, ...(quiz.timer && used !== undefined ? { timer: { ...quiz.timer, used } } : {}) }));
    },
  };
}
export type Play = ReturnType<typeof playQuiz>;

const NO_REQUESTS: string[] = [];
/** One quiz per book, shared by the Quiz page and the reader's side panel. */
export function useQuiz(book: Book, pageNumber: number, getDoc: GetDoc) {
  const [quiz, setQuiz] = useStudyState<SavedQuiz | null>(book.id, "quiz", null);
  const ready = useStudyReady(book.id, "quiz");
  const [mode, setMode] = useQuizMode();
  const [setup, setSetup] = useQuizSetup();
  const [busy, setBusy] = useState(false);
  /** Questions made so far, while a quiz is being made. */
  const [made, setMade] = useState<{ done: number; total: number; waiting?: boolean } | null>(null);
  /** The reader's own prompt. It stays after Cancel or a problem, so it needn't be written again. */
  const [request, setRequest] = useState("");
  const [requests, setRequests] = useStudyState<string[]>("global", "quizPrompts", NO_REQUESTS);
  const job = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { add } = useCards(book.id);
  const { record } = useSessions();
  const { add: revise } = useReview();
  const reward = useQuizRewards();
  const range = quizPageRange(pageNumber);

  /** True when a quiz is ready to play. */
  async function make(basic = false): Promise<boolean> {
    job.current?.abort();
    const { signal } = (job.current = new AbortController());
    const { count, style } = setup;
    const wish = basic ? "" : request.trim();
    if (wish) setRequests((prev) => [wish, ...prev.filter((r) => r !== wish)].slice(0, 5));
    setBusy(true);
    setError(null);
    setMade({ done: 0, total: count });
    try {
      const recent = await recentPages(await getDoc(), pageNumber, signal);
      signal.throwIfAborted();
      let questions: QuizQuestion[] = [];
      let extra: Partial<SavedQuiz> = { range: { from: recent.from, to: recent.to } };
      if (basic) {
        questions = generateFallbackQuiz(recent.pages.map((p) => p.text), count);
        if (!questions.length) throw new Error("These pages don't have enough text for practice questions.");
      } else {
        const before = quiz?.questions.map((q) => q.prompt) ?? [];
        for (let part = 0, waits = 0, short = 0; questions.length < count && short < 2; ) {
          try {
            const data = await askForQuiz({ bookId: book.id, currentPage: pageNumber, pages: recent.pages, style, ...(wish ? { request: wish } : {}), more: part > 0, avoid: [...before, ...questions.map((q) => q.prompt)] }, signal);
            if (!part++) extra = { range: data.range, provider: data.provider, concepts: data.concepts };
            const known = new Set(questions.map((q) => q.prompt.toLowerCase()));
            const fresh = (data.questions as QuizQuestion[]).filter((q) => !known.has(q.prompt.toLowerCase()));
            if (fresh.length < 2) short++;
            questions = [...questions, ...fresh].slice(0, count).map((q, i) => ({ ...q, id: `q${i + 1}` }));
            setMade({ done: questions.length, total: count });
          } catch (err) {
            if (signal.aborted) throw err;
            // The free limits are per minute, so a long quiz sometimes has to wait its turn.
            if (err instanceof QuizError && err.code === "limit" && questions.length && waits++ < 3) {
              setMade({ done: questions.length, total: count, waiting: true });
              await new Promise<void>((done, stop) => {
                const id = setTimeout(done, 20_000);
                signal.addEventListener("abort", () => (clearTimeout(id), stop(signal.reason)), { once: true });
              });
              continue;
            }
            if (!questions.length) throw err;
            break;
          }
        }
        if (questions.length < count) toast(`AI could only make ${questions.length} good questions from these pages.`, 7000);
      }
      signal.throwIfAborted();
      // The time given is for the number asked for, so a shorter quiz gets less.
      const minutes = Math.max(1, Math.round((minutesFor(setup, count, style === "numerical") * questions.length) / count));
      setQuiz({ mode, questions, concepts: null, range: null, answers: {}, at: 0, submitted: false, style: basic ? "mixed" : style, ...(wish ? { request: wish } : {}), entry: setup.entry, ...(setup.timed ? { timer: newTimer(minutes) } : {}), ...extra });
      setRequest("");
      return true;
    } catch (err) {
      if (signal.aborted) return false;
      setError(err instanceof Error ? err.message : "The quiz couldn't be made. Try again.");
      return false;
    } finally {
      if (job.current?.signal === signal) {
        setBusy(false);
        setMade(null);
      }
    }
  }

  function finish(done: SavedQuiz): SavedQuiz {
    reward(done);
    const missed = done.questions.filter((q) => done.answers[q.id] !== q.correctIndex);
    revise(missed.map((q) => ({ question: q.prompt, answer: q.options[q.correctIndex], source: book.title, bookId: book.id, page: q.page ?? done.range?.from })));
    if (missed.length && done.range)
      add({ kind: "missed", title: `Review: ${pageSpan(done.range)}`, ...done.range, points: missed.map((q) => ({ text: q.prompt.replace(/\s*\n+\s*/g, " "), answer: q.options[q.correctIndex] })) });
    return { ...done, sessionId: record(done, { title: book.title, bookId: book.id }) };
  }

  /** Finished before results were kept: add it to the list now. */
  const keepOld = useCallback(() => {
    if (quiz?.submitted && !quiz.sessionId) setQuiz({ ...quiz, sessionId: record(quiz, { title: book.title, bookId: book.id }, true) });
  }, [quiz, setQuiz, record, book.title, book.id]);

  /** Stops making a quiz. The one that was open before is still there. */
  function cancel() {
    job.current?.abort();
    job.current = null;
    setBusy(false);
    setMade(null);
  }

  return {
    setup, setSetup, made, cancel, request, setRequest, requests,
    /** Throws away the quiz that's open. */
    remove: () => (setQuiz(null), void forgetStudyState(book.id, "quiz")),
    quiz, ready, busy, error, range, mode, setMode, make, keepOld,
    play: quiz && playQuiz(quiz, setQuiz, finish),
    clearError: () => setError(null),
    restart: () => quiz && setQuiz(afresh(quiz, { mode })),
    close: () => setQuiz((now) => now && { ...now, closed: true }),
    /** Opens it again. The answer choice can still change if nothing has been answered. */
    reopen: () => quiz && setQuiz({ ...quiz, closed: false, mode: Object.keys(quiz.answers).length ? quiz.mode : mode }),
    saveConcepts: () => quiz?.concepts && quiz.range && add({ kind: "concepts", title: quiz.concepts.title, ...quiz.range, points: quiz.concepts.points }) && setQuiz({ ...quiz, conceptsSaved: true }),
  };
}
export type Quiz = ReturnType<typeof useQuiz>;
