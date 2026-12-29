"use client";

import type { DocElement } from "@/lib/document/model";
import type { Filled } from "@/lib/ai/paper";
import type { QuizQuestion } from "@/lib/ai/quiz";
import { pageToText } from "@/lib/document/model";
import { ocrPage } from "@/lib/document/ocr";
import { openPdf, pageToJpeg, readPdfParts, renderPdfPage } from "@/lib/document/pdf";
import { agrees, amountOf, calculate, showNumber, writeAmount } from "./calc";
import { questionPictures, readLayoutPaper } from "./layoutPaper";
import { layoutPage, layoutText, type PaperPage } from "./paperLayout";
import { PAPER_LIMITS, chunkPaper, isPlayable, letter, matchAnswer, mentionsAnswers, readCleanPaper, tidyPaper, toItems, type Crop, type Paper, type PaperItem } from "./paper";

export type Step = { label: string; done: number; total: number };
export type ReadPaper = { items: PaperItem[]; several: number; trimmed: number; /** Pages read from a picture, where a digit can be misread. */ scanned: number; pagesSkipped: number };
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
    const layouts: PaperPage[] = [];
    let scanned = 0;
    for (let n = 1; n <= pages; n++) {
      signal.throwIfAborted();
      progress({ label: `Reading page ${n} of ${pages}`, done: n - 1, total: pages });
      const page = await readPdfParts(pdf, n);
      if (page.damaged || page.fragments.reduce((sum, f) => sum + f.str.trim().length, 0) < 20) {
        progress({ label: `Reading scanned page ${n} of ${pages}`, done: n - 1, total: pages });
        scanned++;
        out.push(await scannedText(pdf, n, signal));
        continue;
      }
      const layout = layoutPage(n, page.fragments, page.images, page.vectors, page.width, page.height);
      layouts.push(layout);
      out.push(layoutText([layout]));
    }
    return { text: out.join("\n\n").trim(), layouts, scanned, pagesSkipped: pdf.numPages - pages };
  } finally {
    void pdf.destroy();
  }
}

/** Gemini reads the picture, because it keeps formulas and tables. Without it, the page is read on the device. */
async function scannedText(pdf: Awaited<ReturnType<typeof openPdf>>, n: number, signal: AbortSignal): Promise<string> {
  try {
    const res = await fetch("/api/extract-page", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paper: true, pageNumber: n, image: await pageToJpeg(pdf, n) }), signal });
    const { elements } = (await res.json()) as { elements?: DocElement[] };
    const text = res.ok && elements ? pageToText(elements) : "";
    if (text.length > 20) return text;
  } catch (err) {
    if (signal.aborted) throw err;
  }
  const width = (await pdf.getPage(n)).getViewport({ scale: 1 }).width;
  // Line breaks matter here: they separate the options.
  return (await ocrPage(await renderPdfPage(pdf, n, Math.min(4, 1800 / width)), n)).lines;
}

/** Every number in a question should be in the file it came from. */
function numbersKept(q: { prompt: string; options: string[] }, digits: string): boolean {
  return (`${q.prompt} ${q.options.join(" ")}`.match(/\d[\d,.]*\d|\d/g) ?? []).every((n) => digits.includes(n.replace(/,/g, "")));
}

/** Finds the questions in a PDF, and whatever options, answers and explanations it prints. */
export async function readPaper(file: File, progress: Progress, signal: AbortSignal): Promise<ReadPaper> {
  const { text, layouts, scanned, pagesSkipped } = await pdfText(file, progress, signal);
  if (text.length < 20) throw new ImportError("No text could be read from this PDF.");
  let paper: Paper | null = (scanned ? null : readLayoutPaper(layouts)) ?? readCleanPaper(text);
  const byAi = !paper;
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
  if (byAi) {
    // AI returns words only, so the printed look of formulas and charts is added back.
    const printed = questionPictures(layouts);
    const digits = text.replace(/,/g, "");
    paper = { ...paper, questions: paper.questions.map((q) => ({ ...q, ...(q.number !== null && printed.has(q.number) ? { figures: [printed.get(q.number)!] } : {}), ...(numbersKept(q, digits) ? {} : { doubt: true }) })) };
  }
  const result = toItems(paper);
  if (!result.items.length)
    throw new ImportError(result.several ? "Every question here has more than one right answer. Quizzes take one answer per question." : "No questions were found in this PDF. To be quizzed on a chapter or article, add it to your library as a book.");
  return { ...result, scanned, pagesSkipped };
}

/** Its answer is a number, so it can be typed instead of chosen. */
export const isNumeric = (x: PaperItem) => !!amountOf(x.correctIndex !== null ? x.options[x.correctIndex] : (x.answerText ?? ""));
/** Nothing is missing. When answers are typed, a number needs no options. */
const isReady = (x: PaperItem, typing: boolean) => isPlayable(x) || (typing && !x.options.length && isNumeric(x));

/**
 * Asks AI only for what the file leaves out. `done` keeps finished answers, so
 * trying again after a problem carries on instead of starting over.
 */
export async function fillGaps(items: PaperItem[], done: Map<string, Filled>, typing: boolean, progress: Progress, signal: AbortSignal): Promise<void> {
  const needsFill = (x: PaperItem) => !isReady(x, typing) || !x.explanation;
  const gaps = items.filter((x) => needsFill(x) && !done.has(x.id));
  const total = items.filter(needsFill).length;
  // Questions that can't be played yet go first, so a daily limit costs only explanations.
  gaps.sort((a, b) => Number(isReady(a, typing)) - Number(isReady(b, typing)));
  for (let at = 0; at < gaps.length; at += PAPER_LIMITS.batch) {
    const batch = gaps.slice(at, at + PAPER_LIMITS.batch);
    const essential = batch.some((x) => !isReady(x, typing));
    const report = (label: string) => progress({ label, done: done.size, total });
    report(essential ? "Working out options and answers" : "Writing explanations");
    let left = batch;
    for (let round = 0; round < 2 && left.length; round++) {
      try {
        const { items: filled } = await call<{ items: Filled[] }>({
          step: "fill",
          items: left.map((x) => ({ id: x.id, prompt: x.prompt, passage: [x.passage, ...(x.tables ?? []).map((t) => t.map((r) => r.join(" | ")).join("\n"))].filter(Boolean).join("\n\n"), options: x.options, answer: x.correctIndex !== null ? letter(x.correctIndex) : x.answerText })),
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

/** Compares an answer with what its own formula gives. */
function checked(calc: string | null | undefined, answer: string): Pick<QuizQuestion, "check"> {
  if (!calc) return {};
  try {
    const value = calculate(calc);
    const said = amountOf(answer);
    const unit = said?.unit === "%" || said?.unit === "bps" ? said.unit : "";
    // A formula for something other than a number proves nothing.
    if (!/\d/.test(answer)) return {};
    return { check: { ok: agrees(value, answer), value: said ? writeAmount(value, unit, Math.max(said.decimals, 2)) : showNumber(Number(value.toFixed(2))) } };
  } catch {
    return {};
  }
}
const picsOf = (x: PaperItem) => ({
  figures: (x.figures ?? []).map((crop, i) => ({ name: `${x.id}-q${i}`, crop })),
  steps: (x.steps ?? []).flatMap((s, i) => ("crop" in s ? [{ name: `${x.id}-s${i}`, crop: s.crop }] : [])),
});

/** Playable questions, marking which parts AI supplied. */
export function toQuestions(items: PaperItem[], done: Map<string, Filled>, typing = false): QuizQuestion[] {
  return items.flatMap((x): QuizQuestion[] => {
    const f = done.get(x.id);
    const base = {
      id: x.id, prompt: x.prompt, kind: "reasoning" as const, ...(x.passage ? { passage: x.passage } : {}), ...(x.topic ? { topic: x.topic } : {}), ...(x.tables ? { tables: x.tables } : {}),
      ...(x.figures?.length ? { figures: picsOf(x).figures.map((p) => p.name) } : {}),
      ...(x.steps?.some((s) => "crop" in s) ? { steps: x.steps.map((s, i) => ("crop" in s ? { pic: `${x.id}-s${i}`, ...(s.alt ? { alt: s.alt } : {}) } : s)) } : {}),
    };
    const why = x.explanation ?? f?.explanation ?? "";
    const byAi = { explanation: !x.explanation && !!f?.explanation, ...(f?.unsure ? { unsure: true } : {}), ...(x.doubt ? { numbers: true } : {}) };
    const calc = x.calc ?? f?.calc;
    if (isPlayable(x)) return [{ ...base, options: x.options, correctIndex: x.correctIndex!, explanation: why, ai: byAi, ...checked(calc, x.options[x.correctIndex!]) }];
    if (isReady(x, typing)) return [{ ...base, options: [x.answerText!], correctIndex: 0, explanation: why, ai: byAi, ...checked(calc, x.answerText!) }];
    if (!f) return [];
    const correctIndex = x.options.length ? f.correctIndex : (matchAnswer(x.answerText, f.options) ?? f.correctIndex);
    return [{ ...base, options: f.options, correctIndex, explanation: why, ai: { ...byAi, options: !x.options.length, answer: !x.answerText }, ...checked(calc, f.options[correctIndex]) }];
  });
}

/** Cuts the formulas and charts out of the PDF. Question pictures come first, in case there's too much to keep. */
export async function cutPictures(file: File, items: PaperItem[], progress: Progress, signal: AbortSignal): Promise<Record<string, string>> {
  const wanted: { name: string; crop: Crop }[] = [...items.flatMap((x) => picsOf(x).figures), ...items.flatMap((x) => picsOf(x).steps)];
  const out: Record<string, string> = {};
  if (!wanted.length) return out;
  const pdf = await openPdf(await file.arrayBuffer());
  let size = 0;
  try {
    const pages = [...new Set(wanted.map((w) => w.crop.page))];
    for (const [i, n] of pages.entries()) {
      signal.throwIfAborted();
      progress({ label: "Copying formulas and charts", done: i, total: pages.length });
      const sheet = await renderPdfPage(pdf, n, PICTURE.scale);
      for (const { name, crop } of wanted) {
        if (crop.page !== n || size > PICTURE.most) continue;
        const [x0, y0, x1, y1] = crop.rect.map((v) => Math.round(v * PICTURE.scale));
        const [left, top] = [Math.max(0, x0), Math.max(0, y0)];
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.min(sheet.width, x1) - left);
        canvas.height = Math.max(1, Math.min(sheet.height, y1) - top);
        canvas.getContext("2d")!.drawImage(sheet, -left, -top);
        out[name] = canvas.toDataURL("image/webp", 0.85);
        size += out[name].length;
      }
    }
    return out;
  } finally {
    void pdf.destroy();
  }
}
/** Twice the printed size stays sharp on phones. About 3 MB is kept for one paper. */
const PICTURE = { scale: 2.5, most: 3_000_000 };
