"use client";

import type { Filled } from "@/lib/ai/paper";
import type { QuizQuestion } from "@/lib/ai/quiz";
import { pageToText } from "@/lib/document/model";
import { ocrPage } from "@/lib/document/ocr";
import { openPdf, readPdfPage, renderPdfPage } from "@/lib/document/pdf";
import { PAPER_LIMITS, chunkPaper, isPlayable, letter, matchAnswer, mentionsAnswers, readCleanPaper, tidyPaper, toItems, type Paper, type PaperItem } from "./paper";

export type Step = { label: string; done: number; total: number };
export type ReadPaper = { items: PaperItem[]; several: number; trimmed: number; pictures: boolean; pagesSkipped: number };
type Progress = (s: Step) => void;

class ImportError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, stop) => {
  const id = setTimeout(done, ms);
  signal.addEventListener("abort", () => (clearTimeout(id), stop(signal.reason)), { once: true });
});

/** Free AI has a per-minute limit, so a long paper sometimes has to wait its turn. */
async function call<T>(body: unknown, signal: AbortSignal, onWait: () => void): Promise<T> {
  for (let tries = 0; ; tries++) {
    const res = await fetch("/api/quiz-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }).catch((err) => {
      if (signal.aborted) throw err;
      throw new ImportError("You seem to be offline. Check your connection and try again.");
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data as T;
    const again = data.code === "limit" ? tries < 3 : data.code === "failed" ? tries < 1 : false;
    if (!again) throw new ImportError(data.error ?? "The AI service didn't answer. Try again.", data.code);
    if (data.code === "limit") {
      onWait();
      await wait(20_000, signal);
    }
  }
}

async function pdfText(file: File, progress: Progress, signal: AbortSignal) {
  const pdf = await openPdf(await file.arrayBuffer()).catch((err: Error) => {
    throw new ImportError(err?.name === "PasswordException" ? "This PDF has a password. Save a copy without one and try again." : "This file couldn't be opened. Check that it's a PDF.");
  });
  try {
    const pages = Math.min(pdf.numPages, PAPER_LIMITS.pages);
    const out: string[] = [];
    let pictures = false;
    for (let n = 1; n <= pages; n++) {
      signal.throwIfAborted();
      progress({ label: `Reading page ${n} of ${pages}`, done: n - 1, total: pages });
      const page = await readPdfPage(pdf, n);
      if (page.charCount < 20) {
        progress({ label: `Reading scanned page ${n} of ${pages}`, done: n - 1, total: pages });
        const width = (await pdf.getPage(n)).getViewport({ scale: 1 }).width;
        // Line breaks matter here: they separate the options.
        out.push((await ocrPage(await renderPdfPage(pdf, n, Math.min(4, 1800 / width)), n)).lines);
        continue;
      }
      pictures ||= page.elements.some((e) => e.type === "figure");
      out.push(pageToText(page.elements));
    }
    return { text: out.join("\n\n").trim(), pictures, pagesSkipped: pdf.numPages - pages };
  } finally {
    void pdf.destroy();
  }
}

/** Finds the questions in a PDF, and whatever options, answers and explanations it prints. */
export async function readPaper(file: File, progress: Progress, signal: AbortSignal): Promise<ReadPaper> {
  const { text, pictures, pagesSkipped } = await pdfText(file, progress, signal);
  if (text.length < 20) throw new ImportError("No text could be read from this PDF.");
  let paper: Paper | null = readCleanPaper(text);
  if (!paper) {
    const parts = chunkPaper(tidyPaper(text));
    const all: Paper = { questions: [], key: [] };
    for (const [i, part] of parts.entries()) {
      const label = parts.length > 1 ? `Finding the questions, part ${i + 1} of ${parts.length}` : "Finding the questions";
      progress({ label, done: i, total: parts.length });
      const found = await call<Paper>({ step: "read", text: part }, signal, () => progress({ label: "Waiting for the free AI limit to clear", done: i, total: parts.length }));
      all.questions.push(...found.questions);
      all.key.push(...found.key);
    }
    paper = mentionsAnswers(text) ? all : { questions: all.questions.map((q) => ({ ...q, answer: null, explanation: null })), key: [] };
  }
  const result = toItems(paper);
  if (!result.items.length)
    throw new ImportError(result.several ? "Every question here has more than one right answer. Quizzes take one answer per question." : "No questions were found in this PDF. To be quizzed on a chapter or article, add it to your library as a book.");
  return { ...result, pictures, pagesSkipped };
}

const needsFill = (x: PaperItem) => !isPlayable(x) || !x.explanation;

/**
 * Asks AI only for what the file leaves out. `done` keeps finished answers, so
 * trying again after a problem carries on instead of starting over.
 */
export async function fillGaps(items: PaperItem[], done: Map<string, Filled>, progress: Progress, signal: AbortSignal): Promise<void> {
  const gaps = items.filter((x) => needsFill(x) && !done.has(x.id));
  const total = items.filter(needsFill).length;
  // Questions that can't be played yet go first, so a daily limit costs only explanations.
  gaps.sort((a, b) => Number(isPlayable(a)) - Number(isPlayable(b)));
  for (let at = 0; at < gaps.length; at += PAPER_LIMITS.batch) {
    const batch = gaps.slice(at, at + PAPER_LIMITS.batch);
    const essential = batch.some((x) => !isPlayable(x));
    const report = (label: string) => progress({ label, done: done.size, total });
    report(essential ? "Working out options and answers" : "Writing explanations");
    let left = batch;
    for (let round = 0; round < 2 && left.length; round++) {
      try {
        const { items: filled } = await call<{ items: Filled[] }>({
          step: "fill",
          items: left.map((x) => ({ id: x.id, prompt: x.prompt, passage: x.passage, options: x.options, answer: x.correctIndex !== null ? letter(x.correctIndex) : x.answerText })),
        }, signal, () => report("Waiting for the free AI limit to clear"));
        filled.forEach((f) => done.set(f.id, f));
      } catch (err) {
        if (signal.aborted) throw err;
        // AI couldn't manage these. Carry on, and the reader is told how many are missing.
        if (err instanceof ImportError && err.code === "failed") break;
        if (essential) throw err;
        return; // The quiz works without explanations.
      }
      left = left.filter((x) => !done.has(x.id));
    }
  }
}

/** Playable questions, marking which parts AI supplied. */
export function toQuestions(items: PaperItem[], done: Map<string, Filled>): QuizQuestion[] {
  return items.flatMap((x): QuizQuestion[] => {
    const f = done.get(x.id);
    const base = { id: x.id, prompt: x.prompt, ...(x.passage ? { passage: x.passage } : {}), kind: "reasoning" as const };
    const why = x.explanation ?? f?.explanation ?? "";
    const byAi = { explanation: !x.explanation && !!f?.explanation, ...(f?.unsure ? { unsure: true } : {}) };
    if (isPlayable(x)) return [{ ...base, options: x.options, correctIndex: x.correctIndex!, explanation: why, ai: byAi }];
    if (!f) return [];
    return [{
      ...base, options: f.options, correctIndex: x.options.length ? f.correctIndex : (matchAnswer(x.answerText, f.options) ?? f.correctIndex),
      explanation: why, ai: { ...byAi, options: !x.options.length, answer: !x.answerText },
    }];
  });
}
