"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, BookMarked, BookmarkPlus, ChevronLeft, EllipsisVertical, ExternalLink, EyeOff, Rocket, Search, Star, type LucideIcon } from "lucide-react";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { toast } from "@/components/ui/Toasts";
import { useNotInterested, useSearches, useTopics, type Search as Found } from "@/hooks/useSuggestions";
import { age, isLesson, mixResults, views, youtubeSearch, type FoundVideo, type Row, type Topic } from "@/lib/suggest";
import { cn } from "@/lib/utils";
import { clock, watchUrl, type StudyVideo } from "@/lib/videos";
import { useVideos } from "./useVideos";

export const ROWS: Record<Row, { title: string; about: string; icon: LucideIcon }> = {
  learning: { title: "Recommended for your learning", about: "Based on what you're reading now.", icon: Star },
  books: { title: "Videos matched to your books", about: "Based on the topics and concepts inside them.", icon: BookMarked },
  explore: { title: "Explore more", about: "Where to go next from what you've read.", icon: Rocket },
};
/** Searches each row may use. YouTube gives the whole app 100 a day. */
const SEARCHES: Record<Row, number> = { learning: 2, books: 3, explore: 2 };
const SHOWN = 4;

export function useAddVideo() {
  const [, setVideos] = useVideos();
  return (v: Omit<StudyVideo, "addedAt">) => setVideos((prev) => (prev.some((x) => x.id === v.id) ? prev : [{ ...v, addedAt: new Date().toISOString() }, ...prev]));
}
const saved = (v: FoundVideo, topic?: string): Omit<StudyVideo, "addedAt"> => ({ id: v.id, kind: "video", title: v.title, channel: v.channel, cover: v.id, length: v.length || undefined, topic });

/** YouTube's mark, which its rules ask for beside its results. */
export const YouTubeMark = ({ className }: { className?: string }) => <svg viewBox="0 0 28 20" className={cn("h-[13px] w-[18px] shrink-0", className)} role="img" aria-label="YouTube"><path fill="#f00" d="M27.4 3.1A3.5 3.5 0 0 0 24.9.6C22.7 0 14 0 14 0S5.3 0 3.1.6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9a3.5 3.5 0 0 0 2.5 2.5C5.3 20 14 20 14 20s8.7 0 10.9-.6a3.5 3.5 0 0 0 2.5-2.5C28 14.7 28 10 28 10s0-4.7-.6-6.9Z" /><path fill="#fff" d="m11.2 14.3 7.3-4.3-7.3-4.3Z" /></svg>;

export function FoundCard({ video: v, topic }: { video: FoundVideo; /** The search that found it. */ topic?: string }) {
  const add = useAddVideo();
  const router = useRouter();
  const [, setHidden] = useNotInterested();
  const open = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return add(saved(v, topic));
    e.preventDefault();
    add(saved(v, topic));
    router.push(`/study?v=${v.id}`);
  };
  return (
    <li className="card lift relative p-1.5">
      <Link href={`/study?v=${v.id}`} onClick={open} className="block rounded-lg">
        <span className="relative block aspect-video overflow-hidden rounded-lg bg-raised">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
          {v.length > 0 && <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white">{clock(v.length)}</span>}
        </span>
        <span className="block px-2 pb-2.5 pt-3">
          <h3 title={v.title} className="line-clamp-2 min-h-[2.75em] break-words pr-8 font-semibold leading-snug">{v.title}</h3>
          <span className="mt-1.5 block truncate text-sm text-muted">{v.channel}</span>
          <span className="mt-1 flex items-center gap-2 text-sm text-muted"><YouTubeMark />{views(v.views)}{v.published && ` • ${age(v.published)}`}</span>
        </span>
      </Link>
      <div className="absolute bottom-[62px] right-1.5">
        <Menu label={`More for ${v.title}`} icon={<EllipsisVertical size={18} />} panelClass="bottom-11">
          {(close) => (
            <>
              <MenuItem onClick={() => (close(), add(saved(v, topic)), toast("Saved to your videos."))}><BookmarkPlus size={16} />Save for later</MenuItem>
              <MenuItem onClick={() => (close(), window.open(watchUrl({ id: v.id, kind: "video" }), "_blank", "noopener"))}><ExternalLink size={16} />Open on YouTube</MenuItem>
              <MenuItem onClick={() => (close(), setHidden((prev) => [v.id, ...prev].slice(0, 300)))}><EyeOff size={16} />Not interested</MenuItem>
            </>
          )}
        </Menu>
      </div>
    </li>
  );
}

const GRID = "grid grid-cols-1 gap-5 min-[520px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";
/** As many cards as fit on one line: two, three or four. */
const ONE_LINE = "[&>*:nth-child(n+4)]:hidden 2xl:[&>*:nth-child(4)]:block min-[520px]:max-lg:[&>*:nth-child(3)]:hidden";
const Waiting = ({ many }: { many: number }) => <ul aria-label="Loading videos" className={cn(GRID, many <= SHOWN && ONE_LINE)}>{Array.from({ length: many }, (_, i) => <li key={i} className="card animate-pulse p-1.5"><span className="block aspect-video rounded-lg bg-raised" /><span className="block space-y-2 px-2 pb-3 pt-4"><span className="block h-4 w-4/5 rounded bg-raised" /><span className="block h-3 w-1/2 rounded bg-raised" /></span></li>)}</ul>;

/** The topics still help without search: each opens its results on YouTube. */
const TopicLinks = ({ topics }: { topics: Topic[] }) => <ul className="flex flex-wrap gap-2">{topics.map((t) => <li key={t.name}><a href={youtubeSearch(t.query)} target="_blank" rel="noopener" className="btn"><YouTubeMark />{t.name}<ExternalLink size={14} className="text-muted" /></a></li>)}</ul>;

function pickError(found: Found[]): Found | undefined {
  return found.every((f) => f.error) ? found[0] : undefined;
}

export default function Discover() {
  const { rows, fromMissed, working } = useTopics();
  const [videos] = useVideos();
  const [hidden] = useNotInterested();
  const names = Object.keys(ROWS) as Row[];
  const asked = names.map((r) => rows[r].slice(0, SEARCHES[r]));
  const none = asked.every((a) => !a.length);
  // Waits for the topics, so a search isn't spent on ones about to change.
  const found = useSearches(working ? [] : asked.flat().map((t) => t.query));
  if (none && !working) return null;
  const off = found && pickError(found);
  const used = new Set([...hidden, ...videos.map((v) => v.id)]);
  let at = 0;
  return (
    <div className="mt-10 space-y-10">
      {off && <p role="alert" className="note">{off.code === "not_configured" ? "YouTube search isn't set up yet, so these topics from your books open on YouTube for now." : `${off.error} Until then, these topics open on YouTube.`}</p>}
      {names.map((r, i) => {
        const { title, about, icon: Icon } = ROWS[r];
        const mine = found?.slice(at, (at += asked[i].length)) ?? null;
        if (!asked[i].length && !working) return null;
        const shown = mine ? mixResults(mine.map((s) => s.videos.filter(isLesson)), SHOWN, used) : [];
        shown.forEach((v) => used.add(v.id));
        if (mine && !off && !shown.length) return null;
        return (
          <section key={r} aria-label={title}>
            <div className="mb-4 flex items-start justify-between gap-4">
              <div><h2 className="flex items-center gap-2.5 text-lg font-semibold"><Icon size={20} className="shrink-0 text-run" fill={r === "books" ? "none" : "currentColor"} />{title}</h2><p className="mt-0.5 text-sm text-muted">{r === "learning" && fromMissed ? "Based on quiz questions you got wrong." : about}</p></div>
              {!off && <Link href={`/study?more=${r}`} className="btn shrink-0 rounded-full px-4">See more<ArrowRight size={16} /></Link>}
            </div>
            {off ? <TopicLinks topics={rows[r].slice(0, 8)} /> : mine ? <ul className={cn(GRID, ONE_LINE)}>{shown.map((v) => <FoundCard key={v.id} video={v} topic={asked[i][mine.findIndex((s) => s.videos.some((x) => x.id === v.id))]?.query} />)}</ul> : <Waiting many={SHOWN} />}
          </section>
        );
      })}
      <Attribution />
    </div>
  );
}

const Attribution = () => <p className="text-xs text-muted">Results come from YouTube, through YouTube API Services. <a className="link" href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube Terms</a> and <a className="link" href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Privacy Policy</a> apply.</p>;

function Results({ query, attempt, retry, lessons }: { query: string; attempt: number; retry: () => void; lessons?: boolean }) {
  const [hidden] = useNotInterested();
  const found = useSearches([query], attempt)?.[0];
  if (!found) return <Waiting many={8} />;
  if (found.error)
    return <div role="alert" className="note"><p>{found.error}</p><p className="mt-3 flex flex-wrap gap-2">{found.code !== "not_configured" && <button className="btn" onClick={retry}>Try again</button>}<a className="btn" href={youtubeSearch(query)} target="_blank" rel="noopener"><YouTubeMark />Search on YouTube</a></p></div>;
  const shown = found.videos.filter((v) => !hidden.includes(v.id) && (!lessons || isLesson(v)));
  return shown.length ? <><ul aria-label="Results" className={GRID}>{shown.map((v) => <FoundCard key={v.id} video={v} topic={query} />)}</ul><div className="mt-10"><Attribution /></div></> : <p className="text-muted">YouTube found nothing for that. Try fewer or different words.</p>;
}

export function SearchResults({ query }: { query: string }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <section aria-label="Search results" className="mt-8">
      <div className="mb-5 flex flex-wrap items-center gap-3"><Link href="/study" className="btn btn-quiet -ml-2 pl-2"><ChevronLeft size={18} />Back</Link><h2 className="flex min-w-0 items-center gap-2.5 text-lg font-semibold"><Search size={19} className="shrink-0" /><span className="break-words">Videos for “{query}”</span></h2></div>
      <Results key={query} query={query} attempt={attempt} retry={() => setAttempt((n) => n + 1)} />
    </section>
  );
}

/** Every topic behind a row. Each is only searched for when it's chosen. */
export function MoreVideos({ row }: { row: Row }) {
  const { rows, working } = useTopics();
  const [chosen, setChosen] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const topics = rows[row].slice(0, 24);
  const topic = topics.find((t) => t.name === chosen) ?? topics[0];
  const { title, icon: Icon } = ROWS[row];
  return (
    <section aria-label={title} className="mt-8">
      <div className="flex flex-wrap items-center gap-3"><Link href="/study" className="btn btn-quiet -ml-2 pl-2"><ChevronLeft size={18} />Back</Link><h2 className="flex items-center gap-2.5 text-lg font-semibold"><Icon size={20} className="shrink-0 text-run" fill={row === "books" ? "none" : "currentColor"} />{title}</h2></div>
      {topic ? (
        <>
          <div role="group" aria-label="Topics" className="my-5 flex flex-wrap gap-2">{topics.map((t) => <button key={t.name} aria-pressed={t === topic} onClick={() => setChosen(t.name)} className={cn("min-h-9 rounded-full border px-3.5 text-sm", t === topic ? "border-transparent bg-accent text-on-accent" : "border-line text-muted hover:text-ink")}>{t.name}</button>)}</div>
          <Results key={topic.query} query={topic.query} attempt={attempt} retry={() => setAttempt((n) => n + 1)} lessons />
        </>
      ) : <p className="mt-6 text-muted">{working ? "Looking through your books" : "Open a book first, so there's something to go on."}</p>}
    </section>
  );
}
