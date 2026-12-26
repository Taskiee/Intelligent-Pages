"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Check, ChevronLeft, ChevronRight, CircleHelp, Clock, Copy, LocateFixed, NotebookPen, Search, LoaderCircle, Maximize2, Minimize2, PartyPopper, Play, RotateCcw, SkipForward, Trash2, X } from "lucide-react";
import { toast } from "@/components/ui/Toasts";
import { ModePicker, QuizForward, QuizLeft, QuizOptions, QuizResults, QuizTrack } from "@/components/study/QuizParts";
import { useBookPages, useLesson } from "@/hooks/useLesson";
import type { QuizMode } from "@/hooks/useQuiz";
import { useRewards } from "@/hooks/useRewards";
import { useTranscript } from "@/hooks/useTranscript";
import { useNotInterested, useSearches } from "@/hooks/useSuggestions";
import { matches } from "@/lib/library";
import { LESSON_SECONDS, leftToEarn, lineAt, played, titleTopic, transcriptText, type Line } from "@/lib/lesson";
import { POINTS } from "@/lib/study/rewards";
import { useStudyState } from "@/lib/study/store";
import { age, isLesson, views, youtubeSearch } from "@/lib/suggest";
import { cn } from "@/lib/utils";
import { TAGS, clock, watchUrl, type Moment, type StudyVideo, type Tag } from "@/lib/videos";
import { YouTubeMark, useAddVideo } from "./Discover";
import { useVideos } from "./useVideos";
import { upNext, useYouTube } from "./useYouTube";

const NO_MOMENTS: Moment[] = [];
/** Seconds of watching before AI looks at the video, so a quick peek costs nothing. */
const BEFORE_AI = 30;
const COUNTDOWN = 15;
const MOST_IN_A_ROW = 3;
type Player = ReturnType<typeof useYouTube>;
type Next = Omit<StudyVideo, "addedAt">;
/** `about` is its views and age, when it came from a search. */
type Related = { video: Next; about?: string };
const MOST_RELATED = 6;
const TABS = { related: "Related", quiz: "Quiz", transcript: "Transcript", moments: "Key moments" } as const;
type Tab = keyof typeof TABS;

export default function Watch({ video }: { video: StudyVideo }) {
  const [, setVideos] = useVideos();
  const { award } = useRewards();
  const router = useRouter();
  const addVideo = useAddVideo();
  const [wide, setWide] = useState(upNext.wide);
  const [ended, setEnded] = useState(false);
  const [tab, setTab] = useState<Tab>("related");
  const tabs = useRef<HTMLElement>(null);
  const [here, setHere] = useState(0);
  const change = (patch: Partial<StudyVideo>) => setVideos((prev) => prev.map((x) => (x.id === video.id ? { ...x, ...patch } : x)));
  const seen = useRef(video.seen ?? { id: "", s: 0 });
  const [seenNow, setSeenNow] = useState(seen.current);

  const yt = useYouTube(video, (s, over) => {
    change({ at: over ? 0 : Math.floor(s.t), ...(s.length ? { length: Math.round(s.length) } : {}), ...(video.kind === "playlist" ? { index: over ? 0 : s.index } : {}), openedAt: new Date().toISOString(), seen: seen.current, ...(over ? { done: true } : {}) });
    if (over) setEnded(true);
  }, (from, to, wall, s) => {
    const more = played(from, to, wall);
    if (!more || !s.playing) return;
    const before = seen.current.id === s.playing ? seen.current.s : 0;
    seen.current = { id: s.playing, s: before + more };
    setSeenNow(seen.current);
    setHere((n) => n + more);
    if (s.length >= LESSON_SECONDS.least && leftToEarn(before, s.length) > 0 && !leftToEarn(before + more, s.length)) {
      award("video", `video:${s.playing}`);
      if (video.kind === "video") change({ done: true });
    }
  });
  const { spot } = yt;
  const [, setNotes] = useStudyState<Moment[]>("global", `video:${video.id}`, NO_MOMENTS);
  const les = useLesson(spot.playing, spot.title, spot.length, here >= BEFORE_AI);
  const tr = useTranscript(spot.playing, spot.title, spot.length);
  const related = useRelated(video);
  const next = related.list[0]?.video;
  const pages = useBookPages(les.lesson?.terms.map((t) => t.name) ?? []);
  const seconds = seenNow.id === spot.playing ? seenNow.s : 0;
  const left = spot.length >= LESSON_SECONDS.least ? leftToEarn(seconds, spot.length) : null;

  // Hides the menu and header with CSS alone, so the player isn't rebuilt and keeps playing.
  useEffect(() => void (upNext.wide = false), []);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-cinema", wide);
    const out = (e: KeyboardEvent) => e.key === "Escape" && setWide(false);
    window.addEventListener("keydown", out);
    return () => {
      window.removeEventListener("keydown", out);
      document.documentElement.removeAttribute("data-cinema");
    };
  }, [wide]);

  function show(to: Tab) {
    setTab(to);
    requestAnimationFrame(() => tabs.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  function keepNote(line: Line) {
    setNotes((prev) => [...prev, { id: crypto.randomUUID(), t: line.t, ...(video.kind === "playlist" ? { index: spot.index } : {}), text: line.text }]);
    toast("Added to your notes.");
  }
  function goNext(v: Next, byItself: boolean) {
    addVideo(v);
    upNext.play = true;
    upNext.wide = wide;
    upNext.inARow = byItself ? upNext.inARow + 1 : 0;
    router.push(`/study?v=${v.id}`);
  }
  return (
    <div className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/study" className="btn btn-quiet -ml-2 pl-2"><ChevronLeft size={18} />All videos</Link>
        <button className="btn btn-quiet" aria-pressed={wide} onClick={() => setWide(!wide)}>{wide ? <><Minimize2 size={16} />Leave focus view</> : <><Maximize2 size={16} />Focus view</>}</button>
      </div>
      <div className="mt-3 grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {/* Nothing may cover YouTube's player, so everything of ours sits around it. */}
          <div className={cn("mx-auto w-full max-sm:max-w-none", wide ? "max-w-[calc((100dvh-190px)*16/9)]" : "max-w-[calc((100dvh-250px)*16/9)]")}>
            <div ref={yt.holder} className="aspect-video min-h-[200px] w-full overflow-hidden rounded-xl bg-black [&>iframe]:h-full [&>iframe]:w-full" />
          </div>
          {left !== null && <Earn left={left} length={spot.length} />}
          {yt.problem && <div role="alert" className="note mt-4 flex flex-wrap items-center justify-between gap-3"><span>{yt.problem}</span><span className="flex gap-2"><button className="btn" onClick={yt.retry}>Try again</button><a className="btn" href={watchUrl(video)} target="_blank" rel="noopener">Watch on YouTube</a></span></div>}
          {ended && <Finished next={next} hold={tab === "quiz"} quiz={les} onQuiz={() => show("quiz")} onNext={goNext} onAgain={() => (setEnded(false), yt.seek(0, video.kind === "playlist" ? 0 : undefined))} />}
          <div className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0 flex-1 basis-64"><h1 className="break-words text-xl font-semibold leading-snug tracking-tight">{video.title}</h1><p className="mt-1 text-muted">{video.channel}{video.done && " (watched)"}</p></div>
            <div className="flex flex-wrap gap-2">
              {spot.count > 1 && <span className="flex items-center gap-1"><button className="btn btn-icon" aria-label="Previous video" disabled={spot.index < 1} onClick={() => yt.go(spot.index - 1)}><ChevronLeft size={18} /></button><span className="px-1 text-sm tabular-nums text-muted">{spot.index + 1} of {spot.count}</span><button className="btn btn-icon" aria-label="Next video" disabled={spot.index >= spot.count - 1} onClick={() => yt.go(spot.index + 1)}><ChevronRight size={18} /></button></span>}
              <button className="btn" onClick={() => change({ done: !video.done })}><Check size={16} />{video.done ? "Mark as not watched" : "Mark as watched"}</button>
              <a className="btn" href={watchUrl(video, spot.t, spot.playing)} target="_blank" rel="noopener" onClick={yt.pause}><YouTubeMark />YouTube</a>
            </div>
          </div>
          <section ref={tabs} aria-label="Study this video" className="card mt-6 scroll-mb-6">
            <div role="tablist" aria-label="Study this video" className="flex overflow-x-auto border-b border-line px-1.5 sm:px-3">
              {(Object.keys(TABS) as Tab[]).map((k) => <button key={k} id={`tab-${k}`} role="tab" aria-selected={tab === k} aria-controls="lesson-tab" onClick={() => setTab(k)} className={cn("-mb-px flex shrink-0 items-center gap-2 border-b-2 px-2 py-3.5 text-sm sm:px-3 sm:text-[15px]", tab === k ? "border-accent font-semibold" : "border-transparent text-muted hover:text-ink")}>{TABS[k]}{k === "quiz" && les.lesson && !les.lesson.quiz.submitted && <span className="h-2 w-2 rounded-full bg-mark" title="Ready" />}</button>)}
            </div>
            <div role="tabpanel" id="lesson-tab" aria-labelledby={`tab-${tab}`} className="p-4 sm:p-5">
              {tab === "related" && <RelatedTab related={related} onPlay={(v) => goNext(v, false)} />}
              {tab === "quiz" && <QuizTab key={spot.playing} les={les} next={next} onClose={() => setTab("related")} onStart={yt.pause} onNext={(v) => goNext(v, false)} />}
              {tab === "transcript" && <TranscriptTab key={spot.playing} tr={tr} yt={yt} onNote={keepNote} />}
              {tab === "moments" && <Parts les={les} yt={yt} />}
            </div>
          </section>
        </div>
        <div className="min-w-0 space-y-6">
          <Moments video={video} yt={yt} />
          {!wide && pages.length > 0 && (
            <section className="card p-5" aria-label="From your books">
              <h2 className="text-lg font-semibold">From your books</h2>
              <ul className="-mx-2 mt-2">{pages.map((p) => <li key={`${p.bookId}${p.page}`}><Link href={`/book/${p.bookId}?page=${p.page}`} className="flex items-start gap-3 rounded-lg p-2 hover:bg-raised"><BookOpen size={17} className="mt-0.5 shrink-0 text-run" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{p.title}</span><span className="text-xs font-medium text-muted">Page {p.page}</span><span className="mt-0.5 line-clamp-2 break-words text-xs text-muted">{p.text}</span></span></Link></li>)}</ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** Lessons to go on to: the same topic first, then ones saved and not yet watched. */
function useRelated(video: StudyVideo) {
  const [videos] = useVideos();
  const [hidden] = useNotInterested();
  const [attempt, setAttempt] = useState(0);
  const topic = video.topic ?? titleTopic(video.title);
  const found = useSearches([topic], attempt)?.[0];
  const list = useMemo<Related[]>(() => {
    const done = new Set([video.id, ...hidden, ...videos.filter((v) => v.done).map((v) => v.id)]);
    const same: Related[] = (found?.videos ?? []).filter(isLesson).map((v) => ({ video: { id: v.id, kind: "video", title: v.title, channel: v.channel, cover: v.id, length: v.length, topic }, about: `${views(v.views)}${v.published ? ` • ${age(v.published)}` : ""}` }));
    const later: Related[] = videos.filter((v) => v.kind === "video" && !same.some((s) => s.video.id === v.id)).map((v) => ({ video: v }));
    return [...same, ...later].filter((r) => !done.has(r.video.id)).slice(0, MOST_RELATED);
  }, [found, videos, hidden, topic, video.id]);
  return { list, topic, loading: !found, error: found?.error, retry: () => setAttempt((n) => n + 1) };
}

function RelatedTab({ related: { list, topic, loading, error, retry }, onPlay }: { related: ReturnType<typeof useRelated>; onPlay: (v: Next) => void }) {
  if (loading && !list.length) return <p role="status" className="text-muted">Finding related videos</p>;
  return (
    <>
      {error && <div role="alert" className="note mb-4"><p>{error}</p><p className="mt-3 flex flex-wrap gap-2"><button className="btn" onClick={retry}>Try again</button><a className="btn" href={youtubeSearch(topic)} target="_blank" rel="noopener"><YouTubeMark />Search on YouTube</a></p></div>}
      {list.length ? (
        <ul className="-m-1 grid grid-cols-1 gap-x-3 gap-y-1 min-[480px]:grid-cols-2 lg:grid-cols-3">
          {list.map(({ video: v, about }, i) => (
            <li key={v.id}><button onClick={() => onPlay(v)} className="flex h-full w-full items-start gap-3 rounded-xl p-2 text-left hover:bg-raised min-[480px]:block"><Thumb video={v} className="w-32 min-[480px]:w-full" /><span className="block min-w-0 flex-1">{i === 0 && <span className="mb-1 inline-block min-[480px]:mb-0 min-[480px]:mt-2 rounded bg-mark/20 px-1.5 py-0.5 text-xs font-medium">Up next</span>}<span title={v.title} className="line-clamp-2 break-words text-[15px] font-medium leading-snug min-[480px]:mt-2">{v.title}</span><span className="mt-1 block truncate text-sm text-muted">{v.channel}</span><span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted"><YouTubeMark className="h-[11px] w-[15px]" />{about ?? "From your videos"}</span></span></button></li>
          ))}
        </ul>
      ) : !error && <p className="text-muted">Nothing related was found for this one.</p>}
    </>
  );
}

const Thumb = ({ video: v, className }: { video: Next; className?: string }) => (
  <span className={cn("relative block aspect-video shrink-0 overflow-hidden rounded-md bg-raised", className)}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {v.cover && <img src={`https://i.ytimg.com/vi/${v.cover}/mqdefault.jpg`} alt="" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />}
    {v.length ? <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[11px] font-medium tabular-nums text-white">{clock(v.length)}</span> : null}
  </span>
);

function Earn({ left, length }: { left: number; length: number }) {
  const pct = Math.min(100, 100 - (left / (length * 0.8)) * 100);
  const minutes = Math.ceil(left / 60);
  return (
    <div className="mt-3 flex items-center gap-3 text-sm" aria-label="Points for watching">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised"><span className={cn("block h-full rounded-full transition-[width] duration-1000 ease-linear", left ? "bg-mark" : "bg-good")} style={{ width: `${pct}%` }} /></span>
      <span className={cn("shrink-0 tabular-nums", left ? "text-muted" : "font-medium text-good")}>{left ? `${left < 60 ? "Less than a minute" : `${minutes} min`} left to earn ${POINTS.video} points` : `${POINTS.video} points earned`}</span>
    </div>
  );
}

type LessonState = ReturnType<typeof useLesson>;
function Finished({ next, hold, quiz, onQuiz, onNext, onAgain }: { next?: Next; /** The reader is on the quiz, so nothing should start. */ hold: boolean; quiz: LessonState; onQuiz: () => void; onNext: (v: Next, byItself: boolean) => void; onAgain: () => void }) {
  const rest = upNext.inARow >= MOST_IN_A_ROW - 1;
  const [left, setLeft] = useState(COUNTDOWN);
  const [stopped, setStopped] = useState(rest);
  const go = useRef(onNext);
  go.current = onNext;
  const running = !!next && !stopped && !hold;
  useEffect(() => {
    if (!running) return;
    // Waits while the tab is out of sight, so nothing starts playing behind the reader's back.
    const id = setInterval(() => document.hidden || setLeft((n) => n - 1), 1000);
    return () => clearInterval(id);
  }, [running]);
  const gone = useRef(false);
  useEffect(() => {
    // Moving on changes the list, which runs this again before the page has changed.
    if (!running || left > 0 || !next || gone.current) return;
    gone.current = true;
    go.current(next, true);
  }, [running, left, next]);
  const quizLeft = quiz.able && !quiz.lesson?.quiz.submitted;
  return (
    <section aria-label="Lesson finished" className="card mt-4 animate-[rise_.22s_ease-out] p-5">
      <h2 className="flex items-center gap-2.5 text-lg font-semibold"><PartyPopper size={20} className="text-mark" />Lesson finished</h2>
      {rest && <p className="mt-1 text-muted">That&apos;s {MOST_IN_A_ROW} in a row. {quizLeft ? "Take the quiz while it's fresh, or have a break." : "Good time for a break."}</p>}
      <div className="mt-4 flex flex-wrap items-stretch gap-4">
        {quizLeft && <button onClick={onQuiz} className="lift flex min-w-56 flex-1 items-center gap-4 rounded-xl border border-line bg-raised/60 p-4 text-left"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent"><CircleHelp size={22} /></span><span><span className="block font-semibold">Quick quiz</span><span className="mt-0.5 block text-sm text-muted">{quiz.busy ? "5 questions, on their way" : `5 questions, up to ${POINTS.right * 5 + POINTS.quiz} points`}</span></span></button>}
        {next && (
          <div className="flex min-w-64 flex-1 items-center gap-4 rounded-xl border border-line bg-raised/60 p-4">
            <Thumb video={next} className="w-28" />
            <div className="min-w-0 flex-1"><p className="text-xs text-muted" role="timer">{running ? `Up next in ${Math.max(0, left)}` : "Up next"}</p><p className="mt-0.5 line-clamp-2 break-words text-sm font-medium leading-snug">{next.title}</p><div className="mt-2 flex gap-2"><button className="btn min-h-8 px-2.5 text-[13px]" onClick={() => onNext(next, false)}><SkipForward size={14} />Play now</button>{running && <button className="btn btn-quiet min-h-8 px-2.5 text-[13px]" onClick={() => setStopped(true)}>Cancel</button>}</div></div>
          </div>
        )}
      </div>
      <button className="btn btn-quiet -ml-2 mt-3" onClick={onAgain}><RotateCcw size={15} />Watch again</button>
    </section>
  );
}

const Working = ({ children, note }: { children: React.ReactNode; note: string }) => <div role="status"><p className="flex items-center gap-2.5 font-medium"><LoaderCircle size={18} className="shrink-0 animate-spin" />{children}</p><p className="mt-1 text-sm text-muted">{note}</p></div>;
const TooLong = ({ what }: { what: string }) => <p className="text-muted">{what} for videos from 2 to 90 minutes long. If this one is, press play and look again.</p>;

function QuizTab({ les, next, onStart, onClose, onNext }: { les: LessonState; next?: Next; onStart: () => void; onClose: () => void; onNext: (v: Next) => void }) {
  const { lesson, play } = les;
  const answered = lesson ? Object.keys(lesson.quiz.answers).length : 0;
  const [open, setOpen] = useState(false);
  const [picked, setMode] = useState<QuizMode | null>(null);
  const mode = picked ?? les.mode;
  if (les.error) return <div role="alert"><p className="font-medium">{les.error}</p><button className="btn mt-3" onClick={les.make}>Try again</button></div>;
  if (les.busy) return <Working note="This can take a minute or two for a long video. You can keep watching.">Making your quiz from this video</Working>;
  if (!lesson || !play)
    return les.able ? <div><h2 className="text-lg font-semibold">Test yourself on this video</h2><p className="mt-1 text-muted">5 questions on what it teaches, for up to {POINTS.right * 5 + POINTS.quiz} points. It&apos;s made by itself once you&apos;ve watched for {BEFORE_AI} seconds.</p><button className="btn btn-primary mt-4" onClick={les.make}><CircleHelp size={17} />Make it now</button></div> : <TooLong what="Quizzes work" />;
  if (lesson.quiz.submitted)
    return <QuizResults quiz={lesson.quiz} note={lesson.title} onClose={onClose}><div className="mt-5 flex flex-wrap gap-2">{next && <button className="btn btn-primary" onClick={() => onNext(next)}><SkipForward size={16} />Next lesson</button>}<button className="btn" onClick={() => (les.begin(lesson.quiz.mode ?? "one"), setOpen(true))}><RotateCcw size={16} />Try again</button></div></QuizResults>;
  if (!open)
    return (
      <div>
        <h2 className="text-lg font-semibold">{answered ? "Carry on with your quiz" : "Your quiz is ready"}</h2>
        <p className="mt-1 text-muted">{answered ? `${answered} of ${lesson.quiz.questions.length} answered.` : `${lesson.quiz.questions.length} questions on this video, for up to ${POINTS.right * lesson.quiz.questions.length + POINTS.quiz} points.`}</p>
        {!answered && <div className="mt-4"><ModePicker mode={mode} onMode={setMode} /></div>}
        <button className="btn btn-primary mt-5" onClick={() => {
          onStart();
          if (!answered) les.begin(mode);
          setOpen(true);
        }}><Play size={16} fill="currentColor" />{answered ? "Continue" : "Start quiz"}</button>
      </div>
    );
  return (
    <>
      <div className="flex items-center justify-between gap-3"><p className="text-sm text-muted">Question {play.at + 1} of {lesson.quiz.questions.length}</p><button className="btn btn-quiet btn-icon -mr-2 -mt-1" aria-label="Close quiz" onClick={() => setOpen(false)}><X size={18} /></button></div>
      <QuizTrack play={play} />
      <div className="mt-5"><QuizOptions play={play} /></div>
      <div className="mt-6 flex justify-between gap-3"><button className="btn" disabled={!play.at} onClick={() => play.goTo(play.at - 1)}>Back</button><QuizForward play={play} /></div>
      <QuizLeft play={play} />
    </>
  );
}

/** What is said, line by line. It follows the video until the reader scrolls away. */
function TranscriptTab({ tr, yt, onNote }: { tr: ReturnType<typeof useTranscript>; yt: Player; onNote: (line: Line) => void }) {
  const { transcript } = tr;
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLUListElement>(null);
  const lines = transcript?.lines ?? [];
  const now = lineAt(lines, yt.spot.t);
  const searching = !!query.trim();
  useEffect(() => {
    if (!follow || searching || now < 0) return;
    const line = box.current?.querySelector<HTMLElement>(`[data-line="${now}"]`);
    // Moves only this box, never the page.
    if (line) box.current!.scrollTo({ top: line.offsetTop - box.current!.clientHeight / 3, behavior: "smooth" });
  }, [now, follow, searching]);
  const failed = tr.error && <div role="alert" className="note mb-4"><p>{tr.error}</p><button className="btn mt-3" onClick={tr.write}>Try again</button></div>;
  if (!transcript)
    return failed || (!tr.ready ? <p className="text-muted">Looking for a saved transcript</p>
      : tr.busy ? <Working note="The first part appears in a minute or so. You can keep watching.">Writing down what&apos;s said</Working>
      : tr.able ? <div><h2 className="text-lg font-semibold">Read along with the video</h2><p className="mt-1 text-muted">AI writes down what&apos;s said. Then you can search it, jump to any line and keep lines as notes.</p><button className="btn btn-primary mt-4" onClick={tr.write}><NotebookPen size={16} />Get transcript</button></div>
      : <TooLong what="Transcripts work" />);
  const shown = lines.map((l, i) => ({ ...l, i })).filter((l) => !searching || matches(l.text, query));
  return (
    <>
      {failed}
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-48"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search the transcript" placeholder="Search what's said" value={query} onChange={(e) => setQuery(e.target.value)} className="field w-full !pl-9" /></label>
        {!follow && !searching && <button className="btn" onClick={() => setFollow(true)}><LocateFixed size={16} />Follow video</button>}
        <button className="btn" onClick={() => void navigator.clipboard.writeText(transcriptText(transcript, clock)).then(() => toast("Transcript copied."), () => toast("The transcript couldn't be copied."))}><Copy size={16} />Copy</button>
      </div>
      {shown.length ? (
        <ul ref={box} aria-label="Transcript" onWheel={() => setFollow(false)} onTouchMove={() => setFollow(false)} className="relative -mx-2 mt-3 max-h-[min(460px,60vh)] overflow-y-auto overscroll-contain">
          {shown.map((l) => (
            <li key={l.i} data-line={l.i} className={cn("group flex items-start gap-1 rounded-lg pr-1", l.i === now ? "bg-raised" : "hover:bg-raised/50")}>
              <button disabled={!yt.ready} onClick={() => (yt.seek(l.t), setFollow(true))} aria-current={l.i === now ? "true" : undefined} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-2 py-2 text-left"><span className={cn("mt-0.5 w-12 shrink-0 rounded-md px-1 py-0.5 text-center text-xs font-semibold tabular-nums", l.i === now ? "bg-mark text-[#16212b]" : "bg-raised")}>{clock(l.t)}</span><span className="min-w-0 break-words text-[15px] leading-relaxed">{l.text}</span></button>
              <button aria-label={`Keep the line at ${clock(l.t)} as a note`} title="Keep as a note" onClick={() => onNote(l)} className="mt-1.5 shrink-0 rounded-md p-1.5 text-muted hover:bg-line hover:text-ink"><NotebookPen size={16} /></button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-muted">{searching ? `Nobody says “${query.trim()}”${tr.whole ? "" : " in the part written so far"}.` : "Nobody speaks in this video."}</p>}
      {tr.busy ? <div className="mt-4"><Working note={`Ready up to ${clock(transcript.upTo)}.`}>Writing the rest</Working></div> : !tr.whole && !tr.error && <button className="btn mt-4" onClick={tr.write}>Write the rest, from {clock(transcript.upTo)}</button>}
      <p className="mt-3 text-xs text-muted">Written by AI, so a word or a time can be wrong.</p>
    </>
  );
}

/** Where each idea starts. */
function Parts({ les, yt }: { les: LessonState; yt: Player }) {
  const parts = les.lesson?.parts ?? [];
  if (!parts.length)
    return les.error ? <div role="alert"><p className="font-medium">{les.error}</p><button className="btn mt-3" onClick={les.make}>Try again</button></div>
      : les.busy ? <Working note="They come with the quiz, in a minute or two.">Finding the key moments</Working>
      : les.lesson ? <p className="text-muted">No clear moments were found in this video.</p>
      : les.able ? <div><h2 className="text-lg font-semibold">Jump to what matters</h2><p className="mt-1 text-muted">A list of where each idea starts. It&apos;s made with the quiz, once you&apos;ve watched for {BEFORE_AI} seconds.</p><button className="btn btn-primary mt-4" onClick={les.make}>Make it now</button></div> : <TooLong what="Key moments work" />;
  const now = parts.reduce((at, p, i) => (yt.spot.t + 0.5 >= p.t ? i : at), -1);
  return (
    <>
      <ul aria-label="Key moments" className="-mx-2 grid grid-cols-1 gap-x-4 md:grid-cols-2">{parts.map((p, i) => <li key={p.t}><button disabled={!yt.ready} onClick={() => yt.seek(p.t)} aria-current={i === now ? "true" : undefined} className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-raised", i === now && "bg-raised/70 font-medium")}><span className={cn("w-12 shrink-0 rounded-md px-1.5 py-1 text-center text-xs font-semibold tabular-nums", i === now ? "bg-mark text-[#16212b]" : "bg-raised")}>{clock(p.t)}</span><span className="min-w-0 break-words text-[15px]">{p.title}</span></button></li>)}</ul>
      <p className="mt-3 text-xs text-muted">Found by AI, so a time can be a few seconds out.</p>
    </>
  );
}

const TAG_LOOK: Record<Tag, string> = { Important: "bg-mark/20 text-ink", Confused: "bg-danger/20 text-ink", Formula: "bg-run/20 text-ink" };
/** Notes pinned to a second of the video. Pressing the time goes back to it. */
function Moments({ video, yt }: { video: StudyVideo; yt: Player }) {
  const [moments, setMoments] = useStudyState<Moment[]>("global", `video:${video.id}`, NO_MOMENTS);
  const [text, setText] = useState("");
  /** Held from the first letter, so the note marks what prompted it. */
  const [at, setAt] = useState<{ t: number; index: number } | null>(null);
  const list = [...moments].sort((a, b) => (a.index ?? 0) - (b.index ?? 0) || a.t - b.t);
  const many = video.kind === "playlist";
  function save(tag?: Tag) {
    if (!text.trim() && !tag) return;
    const when = at ?? { t: yt.now(), index: yt.spot.index };
    setMoments((prev) => [...prev, { id: crypto.randomUUID(), t: Math.floor(when.t), ...(many ? { index: when.index } : {}), text: text.trim(), ...(tag ? { tag } : {}) }]);
    setText("");
    setAt(null);
  }
  return (
    <section className="card flex flex-col p-5 xl:max-h-[min(620px,calc(100dvh-150px))]" aria-label="Notes on this video">
      <h2 className="text-lg font-semibold">Notes</h2>
      <form onSubmit={(e) => (e.preventDefault(), save())} className="mt-3">
        <textarea aria-label="New note" value={text} rows={3} maxLength={2000} placeholder="Write while you watch" className="field w-full resize-y" onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), save())} onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value) setAt(null);
          else if (!at) setAt({ t: yt.now(), index: yt.spot.index });
        }} />
        <div className="mt-2 flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-sm tabular-nums text-muted"><Clock size={15} />{clock(at?.t ?? yt.spot.t)}</span><button className="btn btn-primary" disabled={!text.trim()}>Save note</button></div>
        <div role="group" aria-label="Mark this moment" className="mt-3 flex flex-wrap gap-2">{TAGS.map((t) => <button key={t} type="button" onClick={() => save(t)} className="btn min-h-9 rounded-full px-3 text-sm">{t}</button>)}</div>
      </form>
      {list.length ? (
        <ul className="-mx-2 mt-4 min-h-0 overflow-y-auto border-t border-line pt-2">
          {list.map((m) => (
            <li key={m.id} className="group flex items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-raised/60">
              <button disabled={!yt.ready} onClick={() => yt.seek(m.t, m.index)} aria-label={`Play from ${clock(m.t)}`} className="mt-0.5 flex shrink-0 items-center gap-1 rounded-md bg-raised px-2 py-1 text-xs font-semibold tabular-nums hover:bg-line"><Play size={11} fill="currentColor" />{many && `${(m.index ?? 0) + 1}, `}{clock(m.t)}</button>
              <p className="min-w-0 flex-1 whitespace-pre-line break-words text-[15px] leading-snug">{m.tag && <span className={cn("mr-2 inline-block rounded px-1.5 py-0.5 text-xs font-medium", TAG_LOOK[m.tag])}>{m.tag}</span>}{m.text}</p>
              <button aria-label={`Delete note at ${clock(m.t)}`} className="shrink-0 rounded p-1 text-muted hover:text-danger" onClick={() => setMoments((prev) => prev.filter((x) => x.id !== m.id))}><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-sm text-muted">Each note remembers its moment in the video, so you can jump back to it.</p>}
    </section>
  );
}
