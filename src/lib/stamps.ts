import type { Moment, Tag } from "./videos";
import { TAGS, clock } from "./videos";

/** A moment in a video, written into a note as a small time that can be pressed. */
export type Stamp = { video: string; t: number; index?: number };
const ID = /^[\w-]{11,64}$/;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const stampHref = (s: Stamp) => `/study?v=${encodeURIComponent(s.video)}&t=${Math.floor(s.t)}${s.index ? `&i=${s.index}` : ""}`;
export const stampLabel = (s: Stamp) => `${s.index ? `${s.index + 1}, ` : ""}${clock(s.t)}`;
/** Reads one back from the page, or null if it isn't one. */
export function readStamp(get: (name: string) => string | null): Stamp | null {
  const video = get("data-stamp") ?? "";
  const t = Number(get("data-t"));
  const index = Number(get("data-i") ?? 0);
  return ID.test(video) && Number.isFinite(t) && t >= 0 ? { video, t: Math.floor(t), ...(Number.isInteger(index) && index > 0 ? { index } : {}) } : null;
}
export const TAG_COLOR: Record<Tag, string> = { Important: "#ffe27a", Confused: "#fbc9de", Formula: "#bcdcfb" };

/** One line of a note: the time, a label if there is one, and the words. */
export const stampLine = (s: Stamp, text: string, tag?: Tag) =>
  `<p><a data-stamp="${esc(s.video)}" data-t="${Math.floor(s.t)}"${s.index ? ` data-i="${s.index}"` : ""} href="${esc(stampHref(s))}">${stampLabel(s)}</a> ${tag && TAGS.includes(tag) ? `<mark data-color="${TAG_COLOR[tag]}" style="background-color: ${TAG_COLOR[tag]}; color: inherit">${tag}</mark> ` : ""}${esc(text).replace(/\n/g, "<br>")}</p>`;
/** Notes taken before the full editor came to this screen. */
export const oldMoments = (video: string, moments: Moment[]) => [...moments].sort((a, b) => (a.index ?? 0) - (b.index ?? 0) || a.t - b.t).map((m) => stampLine({ video, t: m.t, index: m.index }, m.text, m.tag)).join("");

/** The note that belongs to a video, which is also a card on the Notes page. */
export const videoNote = (video: string) => `yt-${video}`;
export const noteVideo = (note: string) => (note.startsWith("yt-") && ID.test(note.slice(3)) ? note.slice(3) : null);
