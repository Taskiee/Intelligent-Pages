"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Heart, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { useArcadeChoice } from "./ArcadePage";
import { GAMES, useBank, useBest, type GameId } from "@/hooks/useArcade";
import { useLook } from "@/hooks/useLook";
import { useReview } from "@/hooks/useReview";
import { useRewards } from "@/hooks/useRewards";
import { Deck, type ArcadeQuestion, type Asked } from "@/lib/arcade/bank";
import { Sound } from "@/lib/arcade/sound";
import type { Hooks, MakeGame, Stage } from "@/lib/arcade/stage";
import { celebrate } from "@/lib/celebrate";
import { cn } from "@/lib/utils";

const LOAD: Record<GameId, () => Promise<MakeGame>> = {
  football: () => import("@/lib/arcade/football").then((m) => m.football),
  racing: () => import("@/lib/arcade/racing").then((m) => m.racing),
  runner: () => import("@/lib/arcade/runner").then((m) => m.runner),
};
type Asking = { q: Asked; hard: boolean; why: string; picked: number | null };
type View = "loading" | "ready" | "playing" | "paused" | "over";

export default function GamePage({ game }: { game: GameId }) {
  const bank = useBank();
  const [source] = useArcadeChoice();
  const info = GAMES[game];
  const picked = bank.questions.filter((q) => !source || q.source === source);
  const questions = picked.length ? picked : bank.questions;
  if (bank.loading) return <Frame><p className="m-auto text-white">Loading your questions</p></Frame>;
  if (!questions.length)
    return (
      <Frame>
        <div className="m-auto max-w-sm p-6 text-center text-white">
          <h1 className="text-2xl font-semibold">{bank.failed ? "Your questions couldn't be loaded" : `${info.name} needs questions`}</h1>
          <p className="mt-2 text-white/80">{bank.failed ? "Check your connection, then try again." : "They come from quizzes you've made. Make one first, then come back and play."}</p>
          <div className="mt-6 flex justify-center gap-2">{bank.failed ? <button className="btn btn-primary" onClick={bank.reload}>Try again</button> : <Link href="/quiz" className="btn btn-primary">Make a quiz</Link>}<Link href="/arcade" className="btn">Back to arcade</Link></div>
        </div>
      </Frame>
    );
  return <Playing game={game} questions={questions} />;
}

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 z-40 flex touch-none select-none overflow-hidden bg-[#22304a]">{children}</div>;
}

function Playing({ game, questions }: { game: GameId; questions: ArcadeQuestion[] }) {
  const info = GAMES[game];
  const { best, record } = useBest();
  const { look } = useLook();
  const { add: revise } = useReview();
  const { award } = useRewards();
  const [view, setView] = useState<View>("loading");
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [word, setWord] = useState<{ text: string; good?: boolean; id: number } | null>(null);
  const [tally, setTally] = useState({ right: 0, asked: 0 });
  const [loud, setLoud] = useState(true);
  const [touch, setTouch] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const sound = useRef(new Sound(true));
  // Fixed for the visit: answering changes the saved lists, which mustn't restart the game.
  const deck = useRef<Deck | null>(null);
  deck.current ??= new Deck(questions);
  const after = useRef<((right: boolean) => void) | null>(null);
  const last = useRef({ score: 0, before: 0 });
  const bestNow = useRef(0);
  bestNow.current = best[game]?.best ?? 0;
  const recordRef = useRef(record);
  recordRef.current = record;
  const calm = !!look.calm;

  useEffect(() => {
    setTouch(matchMedia("(pointer: coarse)").matches);
    const on = localStorage.getItem("arcade-sound") !== "off";
    setLoud(on);
    sound.current.on = on;
    const s = sound.current;
    return () => s.close();
  }, []);

  useEffect(() => {
    let live = true;
    let words = 0;
    let clear: ReturnType<typeof setTimeout> | undefined;
    setView("loading");
    setScore(0);
    setLives(3);
    setAsking(null);
    setTally({ right: 0, asked: 0 });
    last.current = { score: 0, before: bestNow.current };
    const hooks: Hooks = {
      sound: sound.current,
      calm: calm || matchMedia("(prefers-reduced-motion: reduce)").matches,
      score: (n) => {
        if (n === last.current.score) return;
        last.current.score = n;
        setScore(n);
      },
      lives: setLives,
      say: (text, good) => {
        setWord({ text, good, id: ++words });
        clearTimeout(clear);
        clear = setTimeout(() => setWord(null), 1100);
      },
      ask: (kind, why, done) => {
        stage.current?.hold();
        after.current = done;
        setAsking({ q: deck.current!.next(kind === "hard"), hard: kind === "hard", why, picked: null });
      },
      over: () => {
        stage.current?.hold();
        sound.current.play("over");
        recordRef.current(game, last.current.score);
        if (last.current.score > last.current.before && last.current.before > 0) celebrate("big");
        setView("over");
      },
    };
    Promise.all([LOAD[game](), import("@/lib/arcade/stage")]).then(([make, kit]) => {
      if (!live || !canvas.current) return;
      stage.current = new kit.Stage(canvas.current, make, hooks);
      setView("ready");
    }).catch((e) => {
      console.warn("[arcade]", e);
      if (live) setFailed(true);
    });
    return () => {
      live = false;
      clearTimeout(clear);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [game, round, calm]);

  const start = useCallback(() => {
    sound.current.wake();
    stage.current?.play(false);
    setView("playing");
  }, []);
  const resume = useCallback(() => {
    sound.current.wake();
    if (!asking) stage.current?.play(true);
    setView("playing");
  }, [asking]);
  const pause = useCallback(() => {
    if (!asking) stage.current?.hold();
    setView((v) => (v === "playing" ? "paused" : v));
  }, [asking]);

  const carryOn = useCallback((right: boolean) => {
    const done = after.current;
    after.current = null;
    setAsking(null);
    stage.current?.play(true);
    // The game may end here, which stops the stage again.
    done?.(right);
  }, []);
  const answer = useCallback((i: number) => {
    if (!asking || asking.picked !== null) return;
    const { q } = asking;
    const right = q.shown[i]?.right;
    if (right === undefined) return;
    setAsking({ ...asking, picked: i });
    setTally((t) => ({ asked: t.asked + 1, right: t.right + (right ? 1 : 0) }));
    sound.current.play(right ? "right" : "wrong");
    if (right) {
      award("game", `game:${q.id.slice(0, 80)}`, 1, true);
      setTimeout(() => carryOn(true), 650);
    } else {
      deck.current!.again(q);
      revise([{ question: q.prompt, answer: q.options[q.correct], source: q.source, bookId: q.bookId, page: q.page }]);
    }
  }, [asking, award, revise, carryOn]);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : /^[a-h]$/i.test(e.key) ? e.key.toLowerCase().charCodeAt(0) - 97 : -1;
      if (view === "paused") {
        if (/^(Escape|p|P)$/.test(e.key)) resume();
      } else if (asking) {
        if (asking.picked === null) {
          if (n >= 0) answer(n);
        } else if (/^(Enter| )$/.test(e.key) && !asking.q.shown[asking.picked].right) {
          e.preventDefault();
          carryOn(false);
        }
      } else if (view === "playing" && /^(Escape|p|P)$/.test(e.key)) pause();
      else if (view === "ready" && /^(Enter| )$/.test(e.key)) {
        e.preventDefault();
        start();
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [view, asking, answer, carryOn, pause, resume, start]);
  useEffect(() => {
    const away = () => document.hidden && view === "playing" && pause();
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, [view, pause]);

  const button = "flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/65";
  const top = Math.max(best[game]?.best ?? 0, score);
  return (
    <Frame>
      <div className="absolute inset-0"><canvas ref={canvas} aria-label={`${info.name}, the game`} className="block h-full w-full touch-none" /></div>
      <div data-view={view} data-lives={lives} className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 pt-[max(12px,env(safe-area-inset-top))] sm:p-5">
        <div className="rounded-2xl bg-black/45 px-4 py-2 text-white"><p className="text-2xl font-bold tabular-nums leading-tight" aria-label="Score">{score}</p><p className="flex gap-1" aria-label={`${lives} lives left`}>{[0, 1, 2].map((i) => <Heart key={i} size={16} className={i < lives ? "text-[#ff6b61]" : "text-white/35"} fill={i < lives ? "currentColor" : "none"} />)}</p></div>
        <div className="pointer-events-auto flex gap-2">
          <button className={button} aria-label={loud ? "Turn sound off" : "Turn sound on"} onClick={() => {
            sound.current.on = !loud;
            sound.current.wake();
            localStorage.setItem("arcade-sound", loud ? "off" : "on");
            setLoud(!loud);
          }}>{loud ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
          {view === "playing" && !asking && <button className={button} aria-label="Pause" onClick={pause}><Pause size={20} /></button>}
          <Link href="/arcade" className={button} aria-label="Leave the game"><X size={21} /></Link>
        </div>
      </div>
      {word && <p key={word.id} aria-live="polite" className={cn("pointer-events-none absolute inset-x-0 top-[24%] animate-[pop_.28s_ease-out] text-center text-4xl font-extrabold drop-shadow-[0_3px_0_rgba(0,0,0,.35)] sm:text-6xl", word.good ? "text-[#ffe07a]" : "text-white")}>{word.text}</p>}

      {(view === "ready" || view === "loading") && (
        <Sheet title={info.name}>
          <p className="mt-2 text-muted">{info.hint}</p>
          <p className="mt-3">{touch ? info.touch : info.keys}</p>
          {failed ? <p role="alert" className="mt-5 text-danger">This device or browser can&apos;t draw 3D games. Try the latest Chrome, Edge or Safari.</p>
            : <button autoFocus className="btn btn-primary mt-6 min-h-14 w-full text-lg" disabled={view === "loading"} onClick={start}><Play size={20} fill="currentColor" />{view === "loading" ? "Getting ready" : "Play"}</button>}
          {!!best[game] && <p className="mt-3 text-center text-sm text-muted">Your best is {best[game]!.best}</p>}
        </Sheet>
      )}
      {view === "paused" && <Sheet title="Paused"><div className="mt-5 flex flex-col gap-2"><button autoFocus className="btn btn-primary min-h-12 text-base" onClick={resume}><Play size={18} fill="currentColor" />Keep playing</button><button className="btn min-h-12" onClick={() => setRound((n) => n + 1)}><RotateCcw size={17} />Start again</button><Link href="/arcade" className="btn min-h-12">Leave</Link></div></Sheet>}
      {view === "over" && (
        <Sheet title={score > last.current.before && last.current.before > 0 ? "New best!" : "Game over"}>
          <p className="mt-3 text-5xl font-bold tabular-nums tracking-tight">{score}</p>
          <p className="mt-1 text-muted">{score >= top && last.current.before > 0 ? `Your old best was ${last.current.before}` : `Your best is ${top}`}</p>
          <p className="mt-4">{tally.right} of {tally.asked} questions right.{tally.asked > tally.right && " The ones you missed come back in revision tomorrow."}</p>
          <div className="mt-6 flex flex-col gap-2"><button autoFocus className="btn btn-primary min-h-14 text-lg" onClick={() => setRound((n) => n + 1)}><RotateCcw size={19} />Play again</button><Link href="/arcade" className="btn min-h-12">Other games</Link></div>
        </Sheet>
      )}
      {asking && view === "playing" && <Question asking={asking} onAnswer={answer} onNext={() => carryOn(false)} />}
    </Frame>
  );
}

function Sheet({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="absolute inset-0 flex touch-auto items-center justify-center overflow-auto bg-black/35 p-4"><div className="card w-full max-w-sm animate-[rise_.22s_ease-out] p-6 shadow-2xl"><h1 className="text-3xl font-semibold tracking-tight">{title}</h1>{children}</div></div>;
}

function Question({ asking: { q, hard, why, picked }, onAnswer, onNext }: { asking: Asking; onAnswer: (i: number) => void; onNext: () => void }) {
  const wrong = picked !== null && !q.shown[picked].right;
  return (
    <div role="dialog" aria-label="Question" className="absolute inset-0 flex touch-auto items-end justify-center bg-gradient-to-t from-black/60 to-black/10 sm:items-center sm:p-4">
      <div className="max-h-[88%] w-full max-w-xl animate-[rise_.22s_ease-out] select-text overflow-y-auto overscroll-contain rounded-t-2xl border border-line bg-panel p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6">
        <p className="flex items-center gap-2 text-sm text-muted">{hard && <span className="rounded-md bg-danger/15 px-2 py-0.5 font-semibold text-danger">Hard</span>}{why}</p>
        {q.passage && <p className="mt-3 whitespace-pre-line rounded-lg bg-raised p-3 text-sm">{q.passage}</p>}
        <h2 className="mt-2.5 whitespace-pre-line break-words text-lg font-semibold leading-snug sm:text-xl">{q.prompt}</h2>
        <div className="mt-4 space-y-2">
          {q.shown.map((o, i) => (
            <button key={i} aria-disabled={picked !== null} onClick={() => onAnswer(i)} className={cn("flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left leading-snug transition-[transform,background-color,border-color] duration-100", picked === null ? "border-line bg-raised/50 hover:border-muted hover:bg-raised active:scale-[.985]" : o.right ? "border-good bg-good/15" : i === picked ? "border-danger bg-danger/15" : "border-line opacity-55")}>
              <span className="font-semibold text-muted">{i + 1}</span><span className="min-w-0 flex-1 break-words">{o.text}</span>
              {picked !== null && o.right && <Check size={19} className="mt-0.5 shrink-0 text-good" aria-label="Right answer" />}{i === picked && !o.right && <X size={19} className="mt-0.5 shrink-0 text-danger" aria-label="Your answer, wrong" />}
            </button>
          ))}
        </div>
        {wrong && <div role="status" className="mt-4">{q.explanation && <p className="text-[15px] text-muted">{q.explanation}</p>}<button autoFocus className="btn btn-primary mt-4 min-h-12 w-full text-base" onClick={onNext}>Carry on<ArrowRight size={18} /></button></div>}
      </div>
    </div>
  );
}
