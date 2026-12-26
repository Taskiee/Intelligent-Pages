/** A saved YouTube video or playlist. The video itself always stays on YouTube. */
export type StudyVideo = {
  /** YouTube's own id. */
  id: string;
  kind: "video" | "playlist";
  title: string;
  channel: string;
  /** The id of a video whose picture stands for it. */
  cover?: string;
  addedAt: string;
  openedAt?: string;
  /** Where to carry on from: seconds, and for a playlist, which video. */
  at?: number;
  index?: number;
  length?: number;
  done?: boolean;
  /** The search it came from, used to find the next lesson. */
  topic?: string;
  /** Seconds really played, for points. For a playlist, of the video that is on. */
  seen?: { id: string; s: number };
};
export type Moment = { id: string; t: number; index?: number; text: string; tag?: Tag };
export const TAGS = ["Important", "Confused", "Formula"] as const;
export type Tag = (typeof TAGS)[number];
export type YouTubeLink = { video?: string; list?: string; at?: number };

const VIDEO = /^[\w-]{11}$/;
const LIST = /^[\w-]{12,64}$/;
/** Reads the usual kinds of YouTube link: watch, youtu.be, Shorts, live, embed and playlist. */
export function readYouTube(input: string): YouTubeLink | null {
  const text = input.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  if (!["youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const video = host === "youtu.be" ? parts[0] : /^(shorts|live|embed|v)$/.test(parts[0] ?? "") ? parts[1] : url.searchParams.get("v");
  const list = url.searchParams.get("list");
  const out: YouTubeLink = {};
  if (video && VIDEO.test(video)) out.video = video;
  // Mixes (RD) and private lists (WL, LL) belong to one account and don't play elsewhere.
  if (list && LIST.test(list) && !/^(RD|WL|LL)/.test(list)) out.list = list;
  const at = (url.searchParams.get("t") ?? url.searchParams.get("start") ?? "").match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const seconds = at ? Number(at[1] ?? 0) * 3600 + Number(at[2] ?? 0) * 60 + Number(at[3] ?? 0) : 0;
  if (seconds && out.video) out.at = seconds;
  return out.video || out.list ? out : null;
}
export const watchUrl = (v: Pick<StudyVideo, "id" | "kind">, t = 0, playing?: string) =>
  v.kind === "playlist" ? (playing ? `https://www.youtube.com/watch?v=${playing}&list=${v.id}${t > 5 ? `&t=${Math.floor(t)}s` : ""}` : `https://www.youtube.com/playlist?list=${v.id}`) : `https://www.youtube.com/watch?v=${v.id}${t > 5 ? `&t=${Math.floor(t)}s` : ""}`;
/** 1:05 or 1:02:09. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}
export const watched = (v: StudyVideo) => (v.done ? 100 : v.kind === "video" && v.length ? Math.min(99, Math.round(((v.at ?? 0) / v.length) * 100)) : 0);
