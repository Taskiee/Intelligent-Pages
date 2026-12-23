"use client";

import { createClient } from "@/lib/supabase/client";
import { FORMAT_BY_EXTENSION, fetchDocText, openDocument } from "@/lib/document/book";
import type { BookFormat } from "@/lib/document/model";

const MAX_BYTES = 100 * 1024 * 1024;
export const ACCEPT = ".pdf,.doc,.docx,.epub";
const MIME: Record<BookFormat, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  epub: "application/epub+zip",
};
export type UploadStage = { label: string; fraction: number | null };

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

export async function uploadBook(file: File, onStage: (s: UploadStage) => void): Promise<string> {
  if (!file.size) throw new Error("This file is empty.");
  if (file.size > MAX_BYTES) throw new Error("This file is over 100 MB. Choose a smaller one.");
  const format = await detectFormat(file);
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Your session has ended. Sign in again.");

  // Open it before uploading, so a damaged file is never stored.
  let pageCount = 0;
  if (format !== "doc") {
    onStage({ label: "Checking the file", fraction: null });
    pageCount = await countPages(format, file);
  }

  const path = `${user.id}/${crypto.randomUUID()}.${format}`;
  const { data: target, error: urlError } = await supabase.storage.from("books").createSignedUploadUrl(path);
  if (urlError || !target) throw new Error(`The upload couldn't start: ${urlError?.message ?? "unknown error"}`);
  await put(target.signedUrl, new Blob([file], { type: MIME[format] }), (fraction) => onStage({ label: "Uploading", fraction }));

  try {
    if (format === "doc") {
      onStage({ label: "Reading the document", fraction: null });
      pageCount = await countPages(format, file, () => fetchDocText(path));
    }
    const { data, error } = await supabase
      .from("books")
      .insert({ user_id: user.id, title: file.name.replace(/\.[^.]+$/, ""), storage_path: path, page_count: pageCount, format })
      .select("id")
      .single();
    if (error) throw new Error(/format/.test(error.message) ? "The database needs updating: run supabase/migrations/0003_voice_book_reader.sql." : `The book couldn't be saved: ${error.message}`);
    return data.id;
  } catch (err) {
    await supabase.storage.from("books").remove([path]);
    throw err;
  }
}

async function countPages(format: BookFormat, file: Blob, text?: () => Promise<string>) {
  const { pageCount, pdf, flow } = await openDocument(format, file, text);
  flow?.dispose();
  void pdf?.destroy();
  return pageCount;
}

/** XMLHttpRequest, because fetch can't report upload progress. */
function put(url: string, blob: Blob, onProgress: (f: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status < 300) return resolve();
      const tooBig = xhr.status === 413 || /exceeded|too large/i.test(xhr.responseText);
      reject(new Error(tooBig ? "This file is larger than your Supabase storage limit (50 MB on the free plan)." : "The upload failed. Try again."));
    };
    xhr.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", blob);
    xhr.send(form);
  });
}
