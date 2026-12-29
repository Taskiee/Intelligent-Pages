import type { ExtractionMethod } from "./model";

/** Methods where AI works on the book after it opens. */
export type AiMethod = Exclude<ExtractionMethod, "standard">;
/** How much text goes to AI at once. Sized to fit the smallest free per-minute limit. */
export const TIDY_BATCH = { pages: 5, chars: 11_000 } as const;
/** Books up to this long are worked through to the end. Longer ones stay this far ahead of you. */
export const WHOLE_BOOK = 60;
const AHEAD = 10;
/** While the voice is playing, scans are read only this far ahead, so both can keep up. */
const AHEAD_PLAYING = 3;
const SETTLE_MS = 700;
const RETRY_MS = [15_000, 30_000, 60_000, 120_000, 300_000];

export class PageError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

/** What the worker needs from an open book. */
export type ImproverSource = {
  pageCount: number;
  /** Pages AI has already finished, now or on an earlier visit. */
  finished(method: AiMethod): Promise<Set<number>>;
  /** Reads a page's own text. Returns its length. */
  readStandard(n: number): Promise<number>;
  improve(pages: number[], method: AiMethod): Promise<void>;
  /** Pages AI has refused before. */
  blocked?(): number[];
};
export type ImproverStatus = {
  method: AiMethod;
  /** Pages this session aims for, and how many of them AI has finished. */
  total: number;
  ready: number;
  /** Pages whose own text is ready. */
  read: number;
  working: number[];
  /** Pages AI won't do. They aren't counted in `total`. */
  refused: number[];
  /** AI is unavailable. It's asked again at `retryAt`, or not today when that's null. */
  problem: { message: string; retryAt: number | null } | null;
};

/**
 * Works through a book in the background: every page's own text first, then AI
 * in batches, starting at the page being read. When AI is busy it waits and
 * tries again by itself.
 */
export class Improver {
  private focus = 1;
  private playing = false;
  private stopped = false;
  private done = new Set<number>();
  private read = new Map<number, number>();
  private working = new Set<number>();
  private refused = new Set<number>();
  private tries = new Map<number, number>();
  private failures = 0;
  private problem: ImproverStatus["problem"] = null;
  private wake: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private snap: ImproverStatus;

  constructor(private book: ImproverSource, readonly method: AiMethod, private now: () => number = Date.now) {
    this.snap = this.status();
  }

  start(focus: number) {
    this.focus = focus;
    void (async () => {
      this.done = await this.book.finished(this.method).catch(() => new Set<number>());
      if (this.method === "gemini") this.book.blocked?.().forEach((n) => this.done.has(n) || this.refused.add(n));
      this.changed();
      await this.pause(SETTLE_MS);
      void this.readAll();
      // Page pictures take one request each, so two go side by side.
      for (let i = 0; i < (this.method === "gemini" ? 2 : 1); i++) void this.improveAll();
    })();
  }
  stop() {
    this.stopped = true;
    this.poke();
  }
  setPage(n: number) {
    if (n === this.focus) return;
    this.focus = n;
    this.changed();
    this.poke();
  }
  setPlaying(on: boolean) {
    if (on === this.playing) return;
    this.playing = on;
    this.poke();
  }
  /** Asks AI again now instead of waiting. */
  retry() {
    this.problem = null;
    this.failures = 0;
    this.tries.delete(this.focus);
    this.changed();
    this.poke();
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  getSnapshot = () => this.snap;

  /** Pages to cover, nearest first: this one onward, then the ones before it. */
  private range(ahead = AHEAD): number[] {
    const { pageCount } = this.book;
    const all = Array.from({ length: pageCount }, (_, i) => i + 1);
    const onward = all.slice(this.focus - 1);
    return pageCount <= WHOLE_BOOK && ahead >= AHEAD ? [...onward, ...all.slice(0, this.focus - 1)] : onward.slice(0, ahead + 1);
  }
  private status(): ImproverStatus {
    const all = this.range();
    const range = all.filter((n) => !this.refused.has(n));
    return {
      method: this.method, total: range.length, ready: range.filter((n) => this.done.has(n)).length, read: range.filter((n) => this.read.has(n) || this.done.has(n)).length,
      refused: all.filter((n) => this.refused.has(n)), working: Array.from(this.working).sort((a, b) => a - b), problem: this.problem,
    };
  }
  private changed() {
    if (this.stopped) return;
    this.snap = this.status();
    this.listeners.forEach((l) => l());
  }
  private poke() {
    this.wake.splice(0).forEach((w) => w());
  }
  /** Waits, unless something changes first. */
  private pause(ms?: number) {
    return new Promise<void>((r) => {
      const id = ms === undefined ? undefined : setTimeout(r, ms);
      this.wake.push(() => (clearTimeout(id), r()));
    });
  }

  private async readPage(n: number): Promise<number> {
    const known = this.read.get(n);
    if (known !== undefined) return known;
    const length = await this.book.readStandard(n).catch(() => 0);
    this.read.set(n, length);
    this.changed();
    return length;
  }
  private async readAll() {
    while (!this.stopped) {
      const next = this.range(this.playing ? AHEAD_PLAYING : AHEAD).find((n) => !this.read.has(n));
      if (next === undefined) await this.pause();
      else await this.readPage(next);
    }
  }

  private async improveAll() {
    while (!this.stopped) {
      const waitFor = this.problem ? (this.problem.retryAt === null ? undefined : this.problem.retryAt - this.now()) : 0;
      if (waitFor === undefined || waitFor > 0) {
        await this.pause(waitFor);
        continue;
      }
      const batch = await this.nextBatch();
      if (this.stopped) return;
      if (!batch) {
        this.changed();
        // Another request may still be running, or everything is done.
        await this.pause();
        continue;
      }
      if (!batch.length) continue;
      this.changed();
      try {
        await this.book.improve(batch, this.method);
        batch.forEach((n) => this.done.add(n));
        this.failures = 0;
        this.problem = null;
      } catch (err) {
        if (this.stopped) return;
        const code = (err as PageError).code;
        if (code === "blocked") {
          // Asking again won't help, and the other pages needn't wait.
          batch.forEach((n) => (this.refused.add(n), this.working.delete(n)));
          this.changed();
          continue;
        }
        // One stubborn page shouldn't hold up the rest, so it goes to the back.
        batch.forEach((n) => this.tries.set(n, (this.tries.get(n) ?? 0) + 1));
        const forGood = code === "daily_limit" || code === "signed_out" || code === "not_configured" || code === "migration";
        const wait = RETRY_MS[Math.min(this.failures++, RETRY_MS.length - 1)];
        this.problem = { message: (err as Error).message, retryAt: forGood ? null : this.now() + wait };
      }
      batch.forEach((n) => this.working.delete(n));
      this.changed();
      this.poke();
    }
  }

  /** The nearest unfinished pages. Null when there are none, empty when they needed no AI. */
  private async nextBatch(): Promise<number[] | null> {
    const waiting = this.range().filter((n) => !this.done.has(n) && !this.working.has(n) && !this.refused.has(n));
    // An outage fails every page once or twice, so only repeated failures lose their place.
    const late = (n: number) => ((this.tries.get(n) ?? 0) < 3 ? 0 : this.tries.get(n)!);
    waiting.sort((a, b) => late(a) - late(b));
    if (!waiting.length) return null;
    // Taken here and now, so the request running beside this one can't take the same page.
    if (this.method === "gemini") return this.take(waiting.slice(0, 1));
    const batch: number[] = [];
    let chars = 0;
    for (const n of waiting) {
      const length = await this.readPage(n);
      if (this.stopped) return [];
      if (length < 20) {
        // A blank or picture-only page has nothing to tidy.
        this.done.add(n);
        continue;
      }
      if (batch.length && chars + length > TIDY_BATCH.chars) break;
      batch.push(n);
      chars += length;
      // A batch that keeps failing is cut down, to find the page that causes it.
      if (batch.length >= ((this.tries.get(batch[0]) ?? 0) >= 2 ? 2 : TIDY_BATCH.pages)) break;
    }
    return this.take(batch);
  }
  private take(pages: number[]) {
    pages.forEach((n) => this.working.add(n));
    return pages;
  }
}
