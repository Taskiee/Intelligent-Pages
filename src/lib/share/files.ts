"use client";

import { Packer } from "docx";
import { saveAs } from "file-saver";
import { boardPlace } from "@/hooks/useBoards";
import { loadPictures } from "@/lib/quiz/pictures";
import type { SavedQuiz } from "@/hooks/useQuiz";
import { openDocument } from "@/lib/document/book";
import type { Bookmark } from "@/lib/document/marks";
import { cardsDocxBlob, cardsPdfBlob } from "@/lib/export/cards";
import { htmlToPdf } from "@/lib/export/htmlPdf";
import { fileName, notesToDocx } from "@/lib/export/notes";
import { keepBook, keptBook } from "@/lib/offline";
import type { StudyCard } from "@/lib/study/rules";
import { readStudyState } from "@/lib/study/store";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";
import { playFile } from "./play";
import { quizHtml, type QuizShare } from "./quiz";

export type ShareItem =
  | { kind: "book"; title: string; book: Book }
  | { kind: "note"; title: string; bookId?: string; noteId?: string }
  | { kind: "quiz"; title: string; sessionId?: string; bookId?: string }
  | { kind: "cards"; title: string; bookId: string }
  | { kind: "board"; title: string; id: string };
export type ShareFormat = "pdf" | "play" | "docx" | "png" | "original";
/** A new file, or for a whole book, where the stored one is. */
export type ShareFile = { name: string; blob: Blob } | { name: string; path: string };


export const saveFile = (blob: Blob, name: string) => saveAs(blob, name);

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html").body;
async function written(html: string, title: string, name: string, format: ShareFormat): Promise<ShareFile> {
  return format === "docx" ? { name: `${fileName(name)}.docx`, blob: await Packer.toBlob(notesToDocx(parse(html), title)) } : { name: `${fileName(name)}.pdf`, blob: await htmlToPdf(html, title) };
}

export const readQuiz = (item: Extract<ShareItem, { kind: "quiz" }>) =>
  item.sessionId ? readStudyState<SavedQuiz | null>("global", `quizSession:${item.sessionId}`, null) : readStudyState<SavedQuiz | null>(item.bookId!, "quiz", null);
export const readBookmarks = (book: Book) => readStudyState<Bookmark[]>(book.id, "bookmarks", []);

async function bookFile(book: Book): Promise<Blob> {
  const kept = await keptBook(book.storage_path);
  if (kept) return kept;
  const { data, error } = await createClient().storage.from("books").download(book.storage_path);
  if (error || !data) throw new Error("The book couldn't be downloaded. Check your connection and try again.");
  void keepBook(book.storage_path, data);
  return data;
}

/** The chosen pages, in order, as one PDF. */
export async function pagesPdf(file: Blob, pages: number[]): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  try {
    const from = await PDFDocument.load(await file.arrayBuffer());
    const to = await PDFDocument.create();
    (await to.copyPages(from, pages.map((p) => p - 1))).forEach((p) => to.addPage(p));
    return new Blob([(await to.save()) as BlobPart], { type: "application/pdf" });
  } catch {
    // Locked against copying, or built in a way this tool can't take apart: use pictures of the pages.
    const { pdf } = await openDocument("pdf", file);
    const { renderPdfPage } = await import("@/lib/document/pdf");
    const to = await PDFDocument.create();
    for (const n of pages) {
      const size = (await pdf!.getPage(n)).getViewport({ scale: 1 });
      const canvas = await renderPdfPage(pdf!, n, Math.min(3, 1600 / size.width));
      const picture = await to.embedJpg(canvas.toDataURL("image/jpeg", 0.85));
      to.addPage([size.width, size.height]).drawImage(picture, { x: 0, y: 0, width: size.width, height: size.height });
    }
    void pdf!.destroy();
    return new Blob([(await to.save()) as BlobPart], { type: "application/pdf" });
  }
}

async function boardPicture(id: string): Promise<HTMLCanvasElement> {
  const { scope, key } = boardPlace(id);
  const saved = await readStudyState<{ elements?: { isDeleted?: boolean }[]; files?: unknown } | null>(scope, key, null);
  const shown = (saved?.elements ?? []).filter((e) => !e.isDeleted);
  if (!shown.length) throw new Error("There's nothing on this whiteboard yet.");
  const { exportToCanvas } = await import("@excalidraw/excalidraw");
  type Args = Parameters<typeof exportToCanvas>[0];
  return exportToCanvas({
    elements: shown as unknown as Args["elements"], files: (saved?.files ?? null) as Args["files"], exportPadding: 32,
    // Twice the size it's drawn at, so it's sharp when zoomed, within what phones can hold.
    getDimensions: (w: number, h: number) => {
      const scale = Math.min(2, 4000 / Math.max(w, h));
      return { width: w * scale, height: h * scale, scale };
    },
    appState: { exportBackground: true, viewBackgroundColor: "#ffffff" },
  });
}

export async function makeFile(item: ShareItem, what: string, format: ShareFormat, from = ""): Promise<ShareFile> {
  if (item.kind === "book") {
    if (what !== "bookmarks") return { name: `${fileName(item.title)}.${item.book.format}`, path: item.book.storage_path };
    const pages = (await readBookmarks(item.book)).map((b) => b.page).filter((p) => p >= 1 && p <= item.book.page_count).sort((a, b) => a - b);
    if (!pages.length) throw new Error("This book has no bookmarks yet.");
    return { name: `${fileName(item.title)} bookmarked pages.pdf`, blob: await pagesPdf(await bookFile(item.book), pages) };
  }
  if (item.kind === "note") {
    let html = "";
    if (item.noteId) html = await readStudyState("global", `note:${item.noteId}`, "");
    else {
      const { data, error } = await createClient().from("notes").select("content_html").eq("book_id", item.bookId!).maybeSingle();
      if (error) throw new Error("Your notes couldn't be loaded. Check your connection and try again.");
      html = data?.content_html ?? "";
    }
    if (!parse(html).textContent?.trim()) throw new Error("There's nothing written in this note yet.");
    return written(html, item.title, `${item.title} notes`, format);
  }
  if (item.kind === "quiz") {
    const quiz = await readQuiz(item);
    if (!quiz) throw new Error("This quiz couldn't be found. Check your connection and try again.");
    if (what === "play") return { name: `${fileName(item.title)} quiz.json`, blob: new Blob([JSON.stringify(playFile(item.title, from, quiz.questions, quiz.pictures ? await loadPictures(quiz.pictures).catch(() => ({})) : {}))], { type: "application/json" }) };
    return written(quizHtml(quiz, what as QuizShare), `Quiz: ${item.title}`, `${item.title} quiz`, format);
  }
  if (item.kind === "cards") {
    const cards = await readStudyState<StudyCard[]>(item.bookId, "cards", []);
    if (!cards.length) throw new Error("There are no cards for this book yet.");
    return { name: `${fileName(item.title)} cards.${format}`, blob: await (format === "docx" ? cardsDocxBlob : cardsPdfBlob)(cards, item.title) };
  }
  const canvas = await boardPicture(item.id);
  if (format === "pdf") {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ unit: "px", hotfixes: ["px_scaling"], format: [canvas.width / 2, canvas.height / 2], orientation: canvas.width > canvas.height ? "landscape" : "portrait", compress: true });
    pdf.addImage(canvas, "PNG", 0, 0, canvas.width / 2, canvas.height / 2);
    return { name: `${fileName(item.title)}.pdf`, blob: pdf.output("blob") };
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("The picture couldn't be made. Try again.");
  return { name: `${fileName(item.title)}.png`, blob };
}
