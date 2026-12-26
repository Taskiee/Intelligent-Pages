import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { readYouTube, watchUrl } from "@/lib/videos";

const OEMBED = process.env.YOUTUBE_OEMBED_URL ?? "https://www.youtube.com/oembed";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Name, channel and picture of a video, from YouTube's public lookup. It needs no key. */
export async function GET(req: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return fail("Sign in again to add videos.", 401);
  const params = new URL(req.url).searchParams;
  const link = readYouTube(params.get("url") ?? "");
  if (!link) return fail("That isn't a YouTube link. Copy it from YouTube's Share button.", 400);
  const kind = link.list && (!link.video || params.get("all") === "1") ? "playlist" : "video";
  const id = kind === "playlist" ? link.list! : link.video!;
  try {
    // The address is rebuilt from the ids, so nothing else can be fetched through here.
    const res = await fetch(`${OEMBED}?format=json&url=${encodeURIComponent(watchUrl({ id, kind }))}`, { signal: AbortSignal.timeout(8000) });
    if (res.status === 401 || res.status === 403) return fail("This one is private, or its owner only lets it play on YouTube.", 422);
    if (res.status === 400 || res.status === 404) return fail("YouTube can't find that. Check the link, or whether it's private.", 422);
    if (!res.ok) throw new Error(`oembed ${res.status}`);
    const info = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    const cover = kind === "video" ? id : info.thumbnail_url?.match(/\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
    return NextResponse.json({ id, kind, title: String(info.title || "YouTube video").slice(0, 200), channel: String(info.author_name ?? "").slice(0, 120), cover, at: kind === "video" ? link.at : undefined });
  } catch (err) {
    console.warn("[video]", err instanceof Error ? err.message : err);
    return fail("YouTube didn't answer. Try again in a moment.", 502);
  }
}
