import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { football } from "@/lib/arcade/football";
import { racing } from "@/lib/arcade/racing";
import { runner } from "@/lib/arcade/runner";
import { Sound } from "@/lib/arcade/sound";
import type { Hooks, MakeGame } from "@/lib/arcade/stage";

const DT = 1 / 60;
function play(make: MakeGame) {
  const log = { asks: [] as string[], lives: 3, score: 0, over: false };
  let done: ((right: boolean) => void) | null = null;
  const hooks: Hooks = { sound: new Sound(false), calm: true, ask: (kind, _why, then) => (log.asks.push(kind), (done = then)), score: (n) => (log.score = n), lives: (n) => (log.lives = n), say: () => {}, over: () => (log.over = true) };
  const game = make(hooks);
  return { game, log, reply: (right: boolean) => { const d = done!; done = null; d(right); }, waiting: () => !!done };
}
beforeEach(() => {
  let seed = 7;
  vi.spyOn(Math, "random").mockImplementation(() => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
});
afterEach(() => vi.restoreAllMocks());

/** Plays well: looks at the next row and does the right thing in time. */
function run(seconds: number) {
  const { game, log, reply, waiting } = play(runner);
  for (let t = 0; t < seconds; t += DT) {
    const me = game.peek!();
    const next = me.ahead.filter((a) => a.z < 0.7).sort((a, b) => b.z - a.z);
    const row = next.length ? next.filter((a) => Math.abs(a.z - next[0].z) < 1) : [];
    const at = (lane: number) => row.find((a) => a.lane === lane)?.kind;
    if (row.length && row[0].z > -20) {
      if (at(me.lane) === "shelf") {
        const good = [-1, 0, 1].filter((l) => at(l) !== "shelf").sort((a, b) => Math.abs(a - me.lane) - Math.abs(b - me.lane))[0];
        game.key!(good < me.lane ? "ArrowLeft" : "ArrowRight", true);
      } else if (at(me.lane) === "hurdle" && me.y === 0 && row[0].z > -5.5) game.key!("ArrowUp", true);
      else if (at(me.lane) === "banner" && row[0].z > -3.5) game.key!("ArrowDown", true);
    }
    game.update(DT, true);
    if (waiting()) reply(true);
  }
  return log;
}
function drive(seconds: number) {
  const { game, log, reply, waiting } = play(racing);
  for (let t = 0; t < seconds; t += DT) {
    const me = game.peek!();
    const next = me.ahead.filter((a) => a.z < 6).sort((a, b) => b.z - a.z);
    const row = next.length ? next.filter((a) => Math.abs(a.z - next[0].z) < 2) : [];
    const free = [-1, 0, 1].filter((l) => !row.some((a) => Math.round(a.lane) === l)).sort((a, b) => Math.abs(a - me.lane) - Math.abs(b - me.lane))[0] ?? 0;
    const off = free - me.lane;
    game.key!("ArrowLeft", off < -0.08);
    game.key!("ArrowRight", off > 0.08);
    game.update(DT, true);
    if (waiting()) reply(true);
  }
  return log;
}

describe("arcade games", () => {
  it("runner: a good player gets through three minutes with hardly a trip", () => {
    const log = run(180);
    expect(log.score).toBeGreaterThan(3000);
    expect(log.asks.length).toBeLessThanOrEqual(3);
  });
  it("racing: there's always a gap to drive through", () => {
    const log = drive(180);
    expect(log.score).toBeGreaterThan(3000);
    expect(log.asks.length).toBeLessThanOrEqual(3);
  });
  it("standing still gets you hit soon, and three wrong answers end it", () => {
    for (const make of [runner, racing]) {
      const { game, log, reply, waiting } = play(make);
      let first = 0;
      for (let t = 0; t < 240 && !log.over; t += DT) {
        game.update(DT, true);
        if (!waiting()) continue;
        first ||= t;
        reply(false);
      }
      expect(log).toMatchObject({ lives: 0, over: true });
      expect(first).toBeLessThan(15);
    }
  });
  it("football: every shot asks, hard after a miss, and the keeper can be beaten but not always", () => {
    const { game, log, reply, waiting } = play(football);
    let goals = 0;
    for (let i = 0; i < 60; i++) {
      game.key!(i % 2 ? "ArrowLeft" : "ArrowRight", true);
      for (let k = 0; k < (i ? 74 : 37); k++) game.update(DT, true); // well inside one post, then the other
      game.key!(i % 2 ? "ArrowLeft" : "ArrowRight", false);
      const before = log.asks.length;
      game.key!("Space", true);
      for (let k = 0; k < 400 && !waiting(); k++) game.update(DT, true);
      expect(log.asks.length).toBe(before + 1);
      if (log.asks[before] === "normal") goals++;
      reply(true);
    }
    expect(goals).toBeGreaterThan(12);
    expect(goals).toBeLessThan(54);
    expect(log.lives).toBe(3);
  });
});
