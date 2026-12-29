"use client";

import type { BookDocument } from "@/lib/document/book";
import { pageToText } from "@/lib/document/model";
import { quizPageRange } from "@/lib/study/rules";

/** Text of the pages a quiz draws on, reading any that haven't been opened yet. */
export async function recentPages(doc: BookDocument, currentPage: number, signal?: AbortSignal) {
  const { from, to } = quizPageRange(currentPage);
  const pages: { page: number; text: string }[] = [];
  for (let n = from; n <= to; n++) {
    signal?.throwIfAborted();
    const page = await doc.page(n, "standard").catch(() => null);
    if (page) pages.push({ page: n, text: pageToText(page.elements).slice(0, 15_000) });
  }
  return { from, to, pages };
}

export class QuizError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}
export async function askForQuiz(body: unknown, signal?: AbortSignal) {
  const res = await fetch("/api/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }).catch((err) => {
    if (signal?.aborted) throw err;
    throw new Error("You seem to be offline. Check your connection and try again.");
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new QuizError(data.error ?? "The quiz couldn't be made. Try again.", data.code);
  return data;
}
