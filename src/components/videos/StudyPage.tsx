"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, ChevronLeft, Ellipsis, ArrowRight, ExternalLink, ListVideo, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import Dialog from "@/components/ui/Dialog";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { matches } from "@/lib/library";
import { forgetStudyState, useStudyReady } from "@/lib/study/store";
import { readBox, type Row } from "@/lib/suggest";
import { cn } from "@/lib/utils";
import { clock, readYouTube, watched, watchUrl, type StudyVideo } from "@/lib/videos";
import Discover, { MoreVideos, ROWS, SearchResults, useAddVideo } from "./Discover";
import { useVideos } from "./useVideos";
import Watch from "./Watch";

/** Until a page without the narration headers has loaded, YouTube's frame would stay blank. */
const blocked = () => typeof window === "undefined" || window.crossOriginIsolated;

export default function StudyPage({ id, query, more, from }: { id?: string; query?: string; more?: string; /** A moment to start at, from a note. */ from?: { t: number; index: number } }) {
  const [videos] = useVideos();
  const ready = useStudyReady("global", "videos");
  const [here, setHere] = useState(false);
  useEffect(() => setHere(!blocked()), []);
  const open = id ? videos.find((v) => v.id === id) : undefined;
  if (open) return here ? <Watch key={open.id} video={open} from={from} /> : <Page title="YouStudy"><p className="text-muted">Opening the video</p></Page>;
  const row = (Object.keys(ROWS) as Row[]).find((r) => r === more);
  return (
    <Page wide title="YouStudy" intro="YouTube lessons that match your books, without the feed around them.">
      {!!id && ready && <p role="alert" className="note mb-6">That video was removed from your list.</p>}
      <FindBox key={query} query={query} />
      {query ? <SearchResults query={query} /> : row ? <MoreVideos key={row} row={row} /> : more === "saved" ? <Saved all /> : <><Saved />{here && <Discover />}</>}
    </Page>
  );
}

/** One box for a link or for words. */
function FindBox({ query }: { query?: string }) {
  const addVideo = useAddVideo();
  const router = useRouter();
  const [text, setText] = useState(query ?? "");
  const [whole, setWhole] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = readBox(text);
  const link = readYouTube(text);
  const both = !!link?.video && !!link.list;

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!box || busy) return;
    if ("search" in box) return router.push(`/study?q=${encodeURIComponent(box.search)}`);
    if ("wrong" in box) return setError("That isn't a YouTube video or playlist link. Copy it from YouTube's Share button.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/video?url=${encodeURIComponent(text.trim())}${both && whole ? "&all=1" : ""}`);
      const info = await res.json();
      if (!res.ok) throw new Error(info.error);
      const { at, ...rest } = info as StudyVideo;
      addVideo({ ...rest, ...(at ? { at } : {}) });
      router.push(`/study?v=${rest.id}`);
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) && !(err instanceof SyntaxError) ? err.message : "The video couldn't be added. Check your connection.");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={go} role="search" className="card p-4 sm:p-5">
      <label className="block text-sm font-medium" htmlFor="yt">Search YouTube, or paste a link</label>
      <div className="mt-2 flex flex-wrap gap-2">
        <span className="relative min-w-0 flex-1 basis-64"><Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input id="yt" type="text" enterKeyHint="search" autoComplete="off" value={text} placeholder="Bond duration, WACC, or a YouTube link" onChange={(e) => (setText(e.target.value), setError(null))} className="field min-h-12 w-full !pl-11" /></span>
        <button className="btn btn-primary min-h-12 px-5" disabled={!box || busy}>{box && "link" in box ? <><Plus size={18} />{busy ? "Adding" : "Add and watch"}</> : <><Search size={18} />Search</>}</button>
      </div>
      {both && <label className="mt-3 flex items-center gap-2.5 text-sm"><input type="checkbox" className="h-[18px] w-[18px] accent-[rgb(var(--accent))]" checked={whole} onChange={(e) => setWhole(e.target.checked)} />Add the whole playlist this video is in</label>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    </form>
  );
}

/** The reader's own videos: a line of them on the front page, or all. */
function Saved({ all }: { all?: boolean }) {
  const [videos] = useVideos();
  const ready = useStudyReady("global", "videos");
  const [query, setQuery] = useState("");
  const sorted = [...videos].sort((a, b) => (all ? 0 : Number(!!a.done) - Number(!!b.done)) || (b.openedAt ?? b.addedAt).localeCompare(a.openedAt ?? a.addedAt));
  const shown = sorted.filter((v) => matches(`${v.title} ${v.channel}`, query));
  if (!all && !videos.length) return null;
  const grid = "grid grid-cols-1 gap-x-5 gap-y-7 min-[520px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";
  return (
    <section aria-label="Your videos" className="mt-9">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">{all && <Link href="/study" className="btn btn-quiet -ml-2 pl-2"><ChevronLeft size={18} />Back</Link>}<h2 className="text-lg font-semibold">Your videos</h2></div>
        {!all && videos.length > 3 && <Link href="/study?more=saved" className="btn rounded-full px-4">See all {videos.length}<ArrowRight size={16} /></Link>}
      </div>
      {all && videos.length > 5 && <label className="relative mb-6 block max-w-xl"><Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search your videos" placeholder="Search your videos" value={query} onChange={(e) => setQuery(e.target.value)} className="field min-h-11 w-full !pl-10" /></label>}
      {shown.length ? <ul className={grid}>{(all ? shown : shown.slice(0, 4)).map((v, i) => <VideoCard key={v.id} video={v} last={!all && i === 3} />)}</ul> : <p className="text-muted">{!ready ? "Opening your videos" : query.trim() ? `Nothing matches “${query.trim()}”.` : "Videos you watch or save are kept here."}</p>}
    </section>
  );
}

function VideoCard({ video: v, last }: { video: StudyVideo; /** Fourth in a line, so only wide screens have room. */ last?: boolean }) {
  const [, setVideos] = useVideos();
  const [removing, setRemoving] = useState(false);
  const pct = watched(v);
  const change = (patch: Partial<StudyVideo>) => setVideos((prev) => prev.map((x) => (x.id === v.id ? { ...x, ...patch } : x)));
  return (
    <li className={cn("lift relative rounded-xl border border-transparent", last && "lg:max-2xl:hidden")}>
      <Link href={`/study?v=${v.id}`} className="block rounded-xl">
        <span className="relative block aspect-video overflow-hidden rounded-xl bg-raised">
          {v.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`https://i.ytimg.com/vi/${v.cover}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
          ) : <ListVideo size={34} strokeWidth={1.5} className="absolute inset-0 m-auto text-muted" />}
          {v.kind === "playlist" && <span className="absolute right-2 top-2 flex items-center gap-1.5 rounded-md bg-black/75 px-2 py-1 text-xs font-medium text-white"><ListVideo size={14} />Playlist</span>}
          {v.length && v.kind === "video" ? <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white">{clock(v.length)}</span> : null}
          {pct > 0 && <span className="absolute inset-x-0 bottom-0 h-1 bg-black/50"><span className={cn("block h-full", v.done ? "bg-good" : "bg-mark")} style={{ width: `${pct}%` }} /></span>}
        </span>
        <h2 title={v.title} className="mt-3 line-clamp-2 break-words pr-10 font-semibold leading-snug">{v.title}</h2>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">{v.done && <Check size={15} className="text-good" />}<span className="truncate">{v.done ? "Watched, " : v.index ? `On video ${v.index + 1}, ` : v.at ? `Stopped at ${clock(v.at)}, ` : ""}{v.channel}</span></p>
      </Link>
      <div className="absolute right-0 bottom-1">
        <Menu label={`More for ${v.title}`} icon={<Ellipsis size={18} />} panelClass="bottom-11">
          {(close) => (
            <>
              <MenuItem onClick={() => (close(), window.open(watchUrl(v), "_blank", "noopener"))}><ExternalLink size={16} />Open on YouTube</MenuItem>
              <MenuItem onClick={() => (close(), change(v.done ? { done: false, at: 0, index: 0 } : { done: true }))}>{v.done ? <><RotateCcw size={16} />Mark as not watched</> : <><Check size={16} />Mark as watched</>}</MenuItem>
              <MenuItem danger onClick={() => (close(), setRemoving(true))}><Trash2 size={16} />Remove</MenuItem>
            </>
          )}
        </Menu>
      </div>
      {removing && (
        <Dialog title="Remove this video?" description={`“${v.title}” leaves your list, with its quiz and transcript. Your notes on it stay on the Notes page.`} onClose={() => setRemoving(false)}>
          <div className="flex justify-end gap-2"><button className="btn btn-quiet" onClick={() => setRemoving(false)}>Cancel</button><button className="btn border-transparent bg-danger text-canvas hover:bg-danger/85" onClick={() => (setRemoving(false), setVideos((prev) => prev.filter((x) => x.id !== v.id)), void forgetStudyState("global", `lesson:${v.id}`), void forgetStudyState("global", `transcript:${v.id}`))}>Remove</button></div>
        </Dialog>
      )}
    </li>
  );
}
