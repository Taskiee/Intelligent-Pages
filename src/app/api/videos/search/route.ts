import { NextResponse } from "next/server";
import { seconds, type FoundVideo } from "@/lib/suggest";
import { createClient } from "@/lib/supabase/server";

const API = process.env.YOUTUBE_API_URL ?? "https://www.googleapis.com/youtube/v3";
/** YouTube allows 100 free searches a day for the whole app, so an answer is kept for a week and shared by everyone. */
const KEEP = 7 * 86_400;
const fail = (error: string, code: string, status: number) => NextResponse.json({ error, code }, { status });

type Details = { items?: { id: string; snippet?: { title?: string; channelTitle?: string; publishedAt?: string; liveBroadcastContent?: string }; contentDetails?: { duration?: string }; statistics?: { viewCount?: string }; status?: { embeddable?: boolean } }[] };

export async function GET(req: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return fail("Your session has ended. Sign in again.", "signed_out", 401);
  const q = (new URL(req.url).searchParams.get("q") ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 120);
  if (!q) return fail("Type something to search for.", "bad_request", 400);
  // Trimmed, because a pasted key often brings a space or line break. The second name is how the live site has it.
  const key = (process.env.YOUTUBE_API_KEY || process.env.YouTube_Data_API_V3)?.trim();
  if (!key) return fail("YouTube search isn't set up yet.", "not_configured", 501);
  const ask = async <T>(path: string, params: Record<string, string>) => {
    const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { headers: { "X-goog-api-key": key }, next: { revalidate: KEEP }, signal: AbortSignal.timeout(9000) });
    if (res.ok) return (await res.json()) as T;
    const reason = JSON.stringify(await res.json().catch(() => ""));
    console.warn(`[videos] ${path} ${res.status}: ${reason.slice(0, 300)}`);
    throw new Error(/quota|rateLimit/i.test(reason) ? "quota" : res.status === 400 || res.status === 403 ? "key" : "down");
  };
  try {
    const found = await ask<{ items?: { id?: { videoId?: string } }[] }>("search", { part: "id", type: "video", videoEmbeddable: "true", videoSyndicated: "true", safeSearch: "strict", maxResults: "25", q });
    const ids = (found.items ?? []).flatMap((i) => i.id?.videoId ?? []);
    if (!ids.length) return NextResponse.json({ videos: [] });
    const details = await ask<Details>("videos", { part: "snippet,contentDetails,statistics,status", id: ids.join(",") });
    const byId = new Map((details.items ?? []).map((v) => [v.id, v]));
    const videos = ids.flatMap((id): FoundVideo[] => {
      const v = byId.get(id);
      if (!v?.snippet?.title || v.status?.embeddable === false) return [];
      return [{ id, title: v.snippet.title, channel: v.snippet.channelTitle ?? "", length: seconds(v.contentDetails?.duration ?? ""), views: Number(v.statistics?.viewCount ?? 0), published: v.snippet.publishedAt ?? "" }];
    });
    return NextResponse.json({ videos });
  } catch (err) {
    const why = err instanceof Error ? err.message : "";
    if (why === "quota") return fail("Today's free YouTube searches are used up. They come back early in the afternoon, India time.", "quota", 429);
    if (why === "key") return fail("YouTube didn't accept the app's key. Check the key in Vercel, and that YouTube Data API v3 is turned on for it.", "key", 502);
    return fail("YouTube didn't answer. Try again in a moment.", "down", 502);
  }
}
