"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpenText, CircleHelp, Gamepad2, MonitorPlay, Pause, Play } from "lucide-react";
import { celebrate } from "@/lib/celebrate";
import { ACTS, LATE, QUESTIONS, flight, goodTap, height, shuffled, type Act } from "@/lib/welcome";
import { cn } from "@/lib/utils";
import { Confetti } from "@/components/progress/Celebration";
import Owl, { type Mood } from "./Owl";

const LOOK: Record<Act, { tab: string; icon: typeof Play; title: string; text: string }> = {
  listen: { tab: "Listen", icon: BookOpenText, title: "Your books, read to you", text: "Upload a PDF, Word file or ebook. Owld reads it aloud and marks the line it's on." },
  quiz: { tab: "Quiz", icon: CircleHelp, title: "Find out what stuck", text: "Get a quiz on the pages you just read. What you miss comes back until you know it." },
  watch: { tab: "Watch", icon: MonitorPlay, title: "Make videos count", text: "Study YouTube lessons with timed notes, a quiz and a transcript beside them." },
  play: { tab: "Play", icon: Gamepad2, title: "Take a break that teaches", text: "Football, racing and running games that ask questions from your own quizzes." },
};
const STAY = 8000;
const LINES = ["Small steps, taken daily,", "carry you through", "the longest book."];
const NOTES: [string, string][] = [["0:42", "Test yourself, don't just reread"], ["1:24", "Space it out over days"]];
const chip = "min-h-11 rounded-xl px-3 text-sm font-semibold";

export default function Stage() {
  const [act, setAct] = useState<Act>("listen");
  const [mood, setMood] = useState<Mood>("");
  const [still, setStill] = useState(false);
  /** Once someone picks or plays, the owl stays with it until they go quiet. */
  const [touched, setTouched] = useState(0);
  const [paused, setPaused] = useState(false);
  const queue = useRef<Act[]>([]);
  const pupils = [useRef<SVGGElement>(null), useRef<SVGGElement>(null)];
  const eyes = useRef(pupils);
  const ball = useRef<SVGGElement>(null);
  const owl = useRef<HTMLButtonElement>(null);
  const moodTimer = useRef(0);
  const game = useRef({ on: false, count: 0, start: 0, hit: false, lost: 0 });
  const [score, setScore] = useState({ on: false, count: 0, best: 0, lost: false });

  const feel = useCallback((m: Mood, ms = 900) => {
    window.clearTimeout(moodTimer.current);
    setMood("");
    // A frame between, so the same move can play twice running.
    requestAnimationFrame(() => setMood(m));
    moodTimer.current = window.setTimeout(() => setMood(""), ms);
  }, []);
  const show = useCallback((next: Act) => {
    game.current = { on: false, count: 0, start: performance.now(), hit: false, lost: 0 };
    setScore((s) => ({ ...s, on: false, count: 0, lost: false }));
    setAct(next);
  }, []);

  useEffect(() => {
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
    const set = () => setStill(quiet.matches);
    set();
    quiet.addEventListener("change", set);
    queue.current = shuffled();
    setAct(queue.current.shift()!);
    try {
      setScore((s) => ({ ...s, best: Number(localStorage.getItem("owld-best")) || 0 }));
    } catch {}
    return () => (quiet.removeEventListener("change", set), window.clearTimeout(moodTimer.current));
  }, []);

  useEffect(() => {
    if (still || paused) return;
    const timer = window.setTimeout(() => {
      if (!queue.current.length) queue.current = shuffled(act);
      const next = queue.current.shift()!;
      show(next === act ? queue.current.shift() ?? next : next);
      setTouched(0);
    }, touched ? 15000 : STAY);
    return () => window.clearTimeout(timer);
  }, [act, touched, still, paused, show]);

  // Eyes and ball, drawn straight to the page so nothing re-renders sixty times a second.
  useEffect(() => {
    if (still) {
      eyes.current.forEach((p) => p.current?.setAttribute("transform", act === "listen" ? "translate(0 9)" : ""));
      ball.current?.setAttribute("transform", "translate(105 0)");
      return;
    }
    let frame = 0;
    let aim: [number, number] | null = null;
    let seen = 0;
    const at: [number, number] = [0, 0];
    const move = (e: PointerEvent) => {
      const box = owl.current?.getBoundingClientRect();
      if (!box) return;
      const dx = e.clientX - (box.left + box.width / 2);
      const dy = e.clientY - (box.top + box.height * 0.45);
      const far = Math.hypot(dx, dy) || 1;
      const reach = Math.min(16, far / 14);
      aim = [(dx / far) * reach, (dy / far) * reach];
      seen = performance.now();
    };
    game.current.start = performance.now();
    const draw = (now: number) => {
      const g = game.current;
      let look: [number, number] = [0, 0];
      if (act === "play") {
        const p = (now - g.start) / flight(g.on ? g.count : 0);
        let x = 105;
        let y = -height(Math.min(p, 1)) * 66;
        if (g.lost) {
          const t = (now - g.lost) / 1000;
          x += 130 * t;
          y = Math.min(238, -60 * t + 520 * t * t);
          if (t > 1.5) {
            Object.assign(g, { lost: 0, on: false, start: now });
            setScore((s) => ({ ...s, on: false, lost: false }));
          }
        } else if (p >= 1 && (!g.on || g.hit)) {
          if (g.on) {
            const count = ++g.count;
            setScore((s) => ({ ...s, count }));
          }
          g.hit = false;
          g.start = now;
          feel("hop", 260);
        } else if (g.on && p > LATE) {
          g.lost = now;
          feel("no", 700);
          const { count } = g;
          setScore((s) => {
            const best = Math.max(s.best, count);
            try {
              localStorage.setItem("owld-best", String(best));
            } catch {}
            return { ...s, best, lost: true };
          });
        }
        ball.current?.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((now / 6) % 360).toFixed(0)})`);
        look = g.lost ? [12, 10] : [0, y < -30 ? -15 : -10];
      } else if (aim && now - seen < 2500) look = aim;
      else if (act === "listen") look = [Math.sin(now / 420) * 9, 13];
      else if (act === "watch") look = [12, Math.sin(now / 900) * 5 + 6];
      else look = [Math.sin(now / 1300) * 7, Math.cos(now / 1700) * 4];
      at[0] += (look[0] - at[0]) * 0.16;
      at[1] += (look[1] - at[1]) * 0.16;
      eyes.current.forEach((r) => r.current?.setAttribute("transform", `translate(${at[0].toFixed(2)} ${at[1].toFixed(2)})`));
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    window.addEventListener("pointermove", move);
    return () => (cancelAnimationFrame(frame), window.removeEventListener("pointermove", move));
  }, [act, still, feel]);

  function tap() {
    setTouched((n) => n + 1);
    if (act !== "play" || still) return feel("spin", 1100);
    const g = game.current;
    if (g.lost) return;
    const p = (performance.now() - g.start) / flight(g.on ? g.count : 0);
    // The first tap only starts the game, so nobody loses before they've begun.
    if (!g.on) {
      g.on = true;
      g.count = 0;
      g.hit = true;
      setScore((s) => ({ ...s, on: true, count: 0 }));
    } else if (!g.hit && goodTap(p)) g.hit = true;
  }

  const { title, text } = LOOK[act];
  return (
    <section aria-label="What Owld does" className="owl-stage flex min-h-0 flex-col items-center overflow-hidden px-4 pb-4 pt-5 text-[#00131e] md:px-10 md:pb-8 md:pt-10" data-still={still || undefined}>
      <Confetti off={still} />
      <div key={`${act}-words`} className="owl-in w-full max-w-xl text-center">
        <h2 className="text-balance text-[26px] font-bold leading-[1.1] tracking-tight md:text-[44px]">{title}</h2>
        <p className="mx-auto mt-2 max-w-md text-pretty text-[15px] leading-snug md:mt-3 md:text-lg">{text}</p>
      </div>
      <button ref={owl} type="button" onClick={tap} aria-label={act === "play" && !still ? "Head the ball" : "Say hello to the owl"} className="my-1 min-h-0 flex-1 touch-manipulation select-none rounded-3xl">
        <Owl act={act} mood={mood} pupils={pupils} ball={ball} className="h-[clamp(120px,21vh,190px)] w-auto md:h-full md:max-h-[460px] md:min-h-[200px]" />
      </button>
      <div key={act} className="owl-in flex h-[104px] w-full max-w-md items-center justify-center md:h-[104px]">
        {act === "listen" && <p className="text-center font-serif text-xl leading-relaxed md:text-2xl">{LINES.map((l, i) => <span key={l}><span className="owl-line" style={{ animationDelay: `${i * 1.6}s` }}>{l}</span>{" "}</span>)}</p>}
        {act === "quiz" && <Ask onAnswer={(right) => (setTouched((n) => n + 1), feel(right ? "yes" : "no", 1100))} />}
        {act === "watch" && <ul className="w-full max-w-xs space-y-2">{NOTES.map(([at, note], i) => <li key={at} className="owl-note flex items-center gap-2.5 rounded-xl bg-white px-3 py-2 text-sm font-medium" style={{ animationDelay: `${0.5 + i * 1.8}s` }}><span className="rounded-md bg-[#00131e] px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">{at}</span>{note}</li>)}</ul>}
        {act === "play" && (
          <p role="status" className="text-center font-semibold">
            {still ? "Three games are waiting inside." : score.lost ? <><span className="block text-3xl font-bold tabular-nums">{score.count}</span>Your best is {score.best}. Tap to go again.</> : score.on ? <><span className="block text-4xl font-bold tabular-nums">{score.count}</span>Tap as the ball lands</> : <>Tap the owl to play. Then tap each time the ball lands.{score.best > 0 && <span className="block font-normal">Your best is {score.best}.</span>}</>}
          </p>
        )}
      </div>
      <div className="mt-3 flex items-center gap-1.5">
        {ACTS.map((a) => {
          const Icon = LOOK[a].icon;
          return <button key={a} type="button" aria-pressed={a === act} onClick={() => (show(a), setTouched((n) => n + 1))} className={cn("flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold md:px-4", a === act ? "bg-[#00131e] text-white" : "hover:bg-[#00131e]/10")}><Icon size={16} className="max-[430px]:hidden" />{LOOK[a].tab}</button>;
        })}
        {!still && <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Keep changing" : "Stop changing"} className="flex size-11 items-center justify-center rounded-full hover:bg-[#00131e]/10">{paused ? <Play size={16} /> : <Pause size={16} />}</button>}
      </div>
    </section>
  );
}

/** A real question to answer before signing in. */
function Ask({ onAnswer }: { onAnswer: (right: boolean) => void }) {
  const [n, setN] = useState(() => Math.floor(Math.random() * QUESTIONS.length));
  const [picked, setPicked] = useState<number | null>(null);
  const [run, setRun] = useState(0);
  const q = QUESTIONS[n % QUESTIONS.length];
  const right = picked === q.right;
  return (
    <div className="w-full text-center">
      <p role="status" className="text-balance font-semibold leading-snug md:text-lg">{picked === null ? q.ask : `${right ? (run > 1 ? `${run} in a row! ` : "Yes! ") : "Not quite. "}${q.why}`}</p>
      <div className="mt-2.5 flex justify-center gap-2">
        {picked === null ? q.options.map((o, i) => (
          <button key={o} type="button" onClick={() => {
            const ok = i === q.right;
            setPicked(i);
            setRun((r) => (ok ? r + 1 : 0));
            onAnswer(ok);
            if (ok) celebrate("small");
          }} className={cn(chip, "bg-white hover:bg-[#e9fbff]")}>{o}</button>
        )) : <button type="button" autoFocus onClick={() => (setN((x) => x + 1), setPicked(null))} className={cn(chip, "bg-[#00131e] px-5 text-white")}>Next question</button>}
      </div>
    </div>
  );
}
