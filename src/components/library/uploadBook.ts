"use client";

import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import { titleFromFile } from "@/lib/progress";
import { createClient } from "@/lib/supabase/client";
import { FORMAT_BY_EXTENSION, fetchDocText, openDocument } from "@/lib/document/book";
import type { BookFormat } from "@/lib/document/model";
import type { Book } from "@/lib/types/database.types";

export const MAX_MB = 50; // Supabase's free plan stops here
export const ACCEPT = ".pdf,.doc,.docx,.epub";
const MIME: Record<BookFormat, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  epub: "application/epub+zip",
};
/** What we know about a file before uploading it. `pageCount` is null for .doc, which only the server can read. */
export type Checked = { file: File; format: BookFormat; pageCount: number | null; cover: string | null };

/** Goes by the file's contents, because names can be wrong. */
async function detectFormat(file: File): Promise<BookFormat> {
  const named = FORMAT_BY_EXTENSION[file.name.split(".").pop()?.toLowerCase() ?? ""];
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  if (new TextDecoder("latin1").decode(head).includes("%PDF-")) return "pdf";
  if (starts(0xd0, 0xcf, 0x11, 0xe0) && named !== "docx") return "doc";
  if (starts(0x50, 0x4b) && (named === "docx" || named === "epub")) return named;
  if (named) throw new Error(`This file is named .${named} but its contents aren't ${named.toUpperCase()}. It may be damaged or password-protected.`);
  throw new Error("That file type isn't supported. Choose a PDF, DOC, DOCX or EPUB.");
}

/** Opens the file here first, so a damaged one is never uploaded. */
export async function checkFile(file: File): Promise<Checked> {
  if (!file.size) throw new Error("This file is empty.");
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`This file is over ${MAX_MB} MB. Choose a smaller one.`);
  const format = await detectFormat(file);
  if (format === "doc") return { file, format, pageCount: null, cover: null };
  const { pageCount, pdf, flow } = await openDocument(format, file);
  const cover = pdf ? await makeCover(pdf) : null;
  flow?.dispose();
  void pdf?.destroy();
  return { file, format, pageCount, cover };
}

/** Shrinks page one to cover size. A nearly empty page is zoomed to its words, so the cover isn't a blank sheet. */
function zoomToContent(source: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = source;
  const { data } = source.getContext("2d")!.getImageData(0, 0, w, h);
  let [x0, y0, x1, y1, ink, looked] = [w, h, 0, 0, 0, 0];
  for (let y = 0; y < h; y += 3)
    for (let x = 0; x < w; x += 3) {
      const i = (y * w + x) * 4;
      looked++;
      if (data[i] > 215 && data[i + 1] > 215 && data[i + 2] > 215) continue;
      ink++;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  let crop = { x: 0, y: 0, w, h };
  if (ink && ink / looked < 0.02) {
    const cw = Math.min(w, Math.max(w * 0.4, (x1 - x0) * 1.25));
    const ch = Math.min(h, cw * (h / w));
    if (y1 - y0 < ch) crop = { x: Math.max(0, Math.min(w - cw, (x0 + x1) / 2 - cw / 2)), y: Math.max(0, Math.min(h - ch, y0 - ch * 0.12)), w: cw, h: ch };
  }
  const out = document.createElement("canvas");
  out.width = 420;
  out.height = Math.round((420 * crop.h) / crop.w);
  const g = out.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, out.width, out.height);
  return out;
}

/** Raise this when covers are drawn differently, and older ones are redrawn once. */
export const COVER_VERSION = 2;

/** A small picture of page one, kept with the book so the library needs no extra downloads. */
export async function makeCover(pdf: PDFDocumentProxy): Promise<string | null> {
  try {
    const { renderPdfPage } = await import("@/lib/document/pdf");
    const page = await pdf.getPage(1);
    const canvas = zoomToContent(await renderPdfPage(pdf, 1, 1000 / page.getViewport({ scale: 1 }).width));
    const url = canvas.toDataURL("image/jpeg", 0.72);
    return url.length < 120_000 ? url : canvas.toDataURL("image/jpeg", 0.4);
  } catch {
    return null; // the title cover is used instead
  }
}

export async function uploadBook({ file, format, pageCount, cover }: Checked, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Book> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Your session has ended. Sign in again.");
  const path = `${user.id}/${crypto.randomUUID()}.${format}`;
  const { data: target, error: urlError } = await supabase.storage.from("books").createSignedUploadUrl(path);
  if (urlError || !target) throw new Error(`The upload couldn't start: ${urlError?.message ?? "unknown error"}`);
  await put(target.signedUrl, new Blob([file], { type: MIME[format] }), onProgress, signal);

  try {
    let count = pageCount;
    if (count === null) {
      const opened = await openDocument(format, file, () => fetchDocText(path));
      opened.flow?.dispose();
      count = opened.pageCount;
    }
    const { data, error } = await supabase
      .from("books")
      .insert({ user_id: user.id, title: titleFromFile(file.name), storage_path: path, page_count: count, format, thumbnail_url: cover })
      .select("*")
      .single();
    if (error) throw new Error(/format/.test(error.message) ? "The database needs updating: run supabase/migrations/0003_voice_book_reader.sql." : `The book couldn't be saved: ${error.message}`);
    return data;
  } catch (err) {
    await supabase.storage.from("books").remove([path]);
    throw err;
  }
}

/** XMLHttpRequest, because fetch can't report upload progress. */
function put(url: string, blob: Blob, onProgress: (f: number) => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    signal.addEventListener("abort", () => (xhr.abort(), reject(new DOMException("Cancelled", "AbortError"))));
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status < 300) return resolve();
      const tooBig = xhr.status === 413 || /exceeded|too large/i.test(xhr.responseText);
      reject(new Error(tooBig ? "This file is larger than your storage plan allows." : "The upload failed. Try again."));
    };
    xhr.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", blob);
    xhr.send(form);
  });
}
