"use client";

import { createClient } from "@/lib/supabase/client";
import { playUrl } from "./play";
import type { ShareFile } from "./files";

export const LINK_DAYS = 7;
const SECONDS = LINK_DAYS * 86_400;
const TYPES: Record<string, string> = { pdf: "application/pdf", png: "image/png", json: "application/json", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

/** A link that anyone can open until it runs out. */
export type SharedLink = { id: string; title: string; url: string; until: string; /** The copy made for sharing. Missing for whole books, which use the stored file. */ copy?: string };

export async function makeLink(file: ShareFile): Promise<SharedLink> {
  const supabase = createClient();
  const id = crypto.randomUUID();
  let path: string;
  let copy: string | undefined;
  const playable = file.name.endsWith(".json");
  if ("path" in file) path = file.path;
  else {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("The link couldn't be made. Check your connection, or sign in again.");
    const ext = file.name.split(".").pop()!;
    copy = path = `${user.id}/shared/${id}.${ext}`;
    const { error } = await supabase.storage.from("books").upload(path, new Blob([file.blob], { type: TYPES[ext] ?? "application/octet-stream" }), { contentType: TYPES[ext] });
    if (error) throw new Error("The file couldn't be put online. Check your connection and try again.");
  }
  const { data, error } = await supabase.storage.from("books").createSignedUrl(path, SECONDS, playable ? undefined : { download: file.name });
  if (error || !data) {
    if (copy) void removeCopies([copy]);
    throw new Error("The link couldn't be made. Check your connection and try again.");
  }
  return { id, title: playable ? file.name.replace(/\.json$/, " to play") : file.name, url: playable ? playUrl(window.location.origin, data.signedUrl) : data.signedUrl, until: new Date(Date.now() + SECONDS * 1000).toISOString(), copy };
}

/** Deleting the copy ends its link. */
export async function removeCopies(paths: string[]): Promise<boolean> {
  if (!paths.length) return true;
  const { error } = await createClient().storage.from("books").remove(paths);
  return !error;
}

export const whatsappUrl = (link: SharedLink) => `https://wa.me/?text=${encodeURIComponent(`*${link.title.replace(/\.(pdf|docx|png|epub|doc)$/, "").replace(/[*_~]/g, " ")}*\n${link.url}\n\nThe link works for ${LINK_DAYS} days.`)}`;
