import type { SpeechEngine, VoiceId } from "./kokoro";
import type { Utterance } from "./text";

export const SPEEDS = [1, 1.25, 1.5, 2, 2.5, 3] as const;

export type PlayerSnapshot = {
  status: "stopped" | "playing" | "paused" | "error";
  /** Playing was asked for, but the next audio isn't ready yet. */
  buffering: boolean;
  page: number;
  index: number;
  current: Utterance | null;
  voice: VoiceId;
  speed: number;
  error: string | null;
};
type Clip = { url: string; seconds: number };

/** What the player needs from an <audio> element, so it can be tested without a browser. */
export type AudioLike = {
  src: string;
  currentTime: number;
  playbackRate: number;
  play(): Promise<void>;
  pause(): void;
  onended: ((...a: never[]) => unknown) | null;
  onerror: ((...a: never[]) => unknown) | null;
};

type Options = {
  engine: SpeechEngine;
  audio: AudioLike;
  pageCount: number;
  /** Utterances for a page. Resolves after the page has been read. */
  loadPage: (page: number) => Promise<Utterance[]>;
  /** Called when narration itself moves to another page. */
  onPage: (page: number) => void;
  /** The sleep timer has stopped playback. */
  onSleep?: () => void;
  voice: VoiceId;
  speed: number;
  createUrl?: (b: Blob) => string;
  revokeUrl?: (u: string) => void;
};

/** Clips kept ready ahead of the voice while playing, and before Play is pressed. */
const AHEAD = 30;
const AHEAD_PAUSED = 40;
const AHEAD_STOPPED = 6;
/** After running dry on a slow device, clips to gather before carrying on. One longer pause beats a gap after every sentence. */
const CUSHION = 4;
/** Clips kept in memory for skipping back. */
const KEEP = 80;
/** Used only for clips that haven't been made yet. */
const CHARS_PER_SECOND = 14.5;

/**
 * Plays a page as a queue of short Kokoro clips. Sentences are generated ahead
 * of the voice and across page breaks, so long text sounds continuous and the
 * highlighted sentence is always the one being heard.
 */
export class NarrationPlayer {
  private snap: PlayerSnapshot;
  private listeners = new Set<() => void>();
  private list: Utterance[] = [];
  private clips = new Map<string, Clip>();
  private making = false;
  /** Changes whenever playback is redirected, so late results are ignored. */
  private turn = 0;
  private upcoming: { page: number; list: Utterance[] } | null = null;
  private loadedKey: string | null = null;
  private disposed = false;
  private sleepAt: number | "page" | null = null;

  constructor(private o: Options) {
    this.snap = { status: "stopped", buffering: false, page: 0, index: 0, current: null, voice: o.voice, speed: o.speed, error: null };
    o.audio.onended = () => void this.step();
    o.audio.onerror = () => {
      if (this.snap.status === "playing" && this.loadedKey) this.fail("The audio stopped unexpectedly.");
    };
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  getSnapshot = () => this.snap;
  private set(patch: Partial<PlayerSnapshot>) {
    if (this.disposed) return;
    const next = { ...this.snap, ...patch };
    next.current = this.list[next.index] ?? null;
    this.snap = next;
    this.listeners.forEach((l) => l());
  }

  /** Shows a page. If narration is running, it carries on from the top of that page. */
  setPage(page: number, list: Utterance[]) {
    if (page === this.snap.page) {
      // Same page, new text (for example, switched to Gemini extraction).
      const same = list.length === this.list.length && list.every((u, i) => u.key === this.list[i].key && u.spoken === this.list[i].spoken && u.lang === this.list[i].lang);
      if (same) return;
    }
    const playing = this.snap.status === "playing";
    this.halt();
    this.list = list;
    this.set({ page, index: 0, status: playing ? "playing" : "stopped", error: null });
    if (playing) void this.playFrom(0);
    else void this.fill();
  }

  /** Call when the voice becomes ready, to have the first sentences waiting. */
  prepare() {
    void this.fill();
  }

  play() {
    if (this.snap.status === "playing") return;
    if (this.snap.status === "paused" && this.loadedKey === this.clipKey(this.snap.index)) {
      this.set({ status: "playing", error: null });
      this.start();
      this.fill();
      return;
    }
    void this.playFrom(this.snap.index);
  }

  pause() {
    if (this.snap.status !== "playing") return;
    this.o.audio.pause();
    this.set({ status: "paused", buffering: false });
    // A pause is the best time to get ahead, so resuming is smooth.
    void this.fill();
  }

  toggle() {
    if (this.snap.status === "playing") this.pause();
    else this.play();
  }

  /** Stops and returns to the top of the current page. */
  stop() {
    this.halt();
    this.set({ status: "stopped", buffering: false, index: 0, error: null });
  }

  playElement(elementId: string) {
    const index = this.list.findIndex((u) => u.elementId === elementId);
    if (index >= 0) void this.playFrom(index);
  }
  /** Starts at the sentence containing a character position. */
  playAt(elementId: string, offset: number) {
    const index = this.list.findIndex((u) => u.elementId === elementId && offset < u.end);
    if (index >= 0) void this.playFrom(index);
    else this.playElement(elementId);
  }

  /** Moves by seconds of listening time, across sentence breaks. */
  async skip(seconds: number) {
    if (!this.list.length) return;
    let index = this.snap.index;
    const here = this.loadedKey === this.clipKey(index) ? this.o.audio.currentTime : 0;
    // Clips are recorded at 1x, so ten heard seconds at 2x is twenty recorded ones.
    let target = here + seconds * this.snap.speed;
    while (target < 0 && index > 0) target += this.lengthOf(--index);
    while (index < this.list.length && target >= this.lengthOf(index)) target -= this.lengthOf(index++);
    if (index >= this.list.length) {
      if (this.snap.page < this.o.pageCount) return this.nextPage(this.snap.status === "playing");
      index = this.list.length - 1;
      target = 0;
    }
    const wasPlaying = this.snap.status === "playing";
    await this.playFrom(index, Math.max(0, target), wasPlaying);
  }

  setSpeed(speed: number) {
    this.o.audio.playbackRate = speed;
    this.set({ speed });
  }

  setVoice(voice: VoiceId) {
    if (voice === this.snap.voice) return;
    const wasPlaying = this.snap.status === "playing";
    this.halt();
    this.upcoming = null;
    this.set({ voice, buffering: false, status: wasPlaying ? "playing" : this.snap.status === "error" ? "stopped" : this.snap.status });
    if (wasPlaying) void this.playFrom(this.snap.index);
  }

  /** Pauses at a clock time, at the end of the sentence being read, or once this page is finished. */
  sleep(at: number | "page" | null) {
    this.sleepAt = at;
  }

  retry() {
    void this.playFrom(this.snap.index);
  }

  dispose() {
    this.halt();
    this.disposed = true;
    this.clips.forEach((c) => this.revoke(c.url));
    this.clips.clear();
    this.listeners.clear();
  }

  // ── internals ───────────────────────────────────────────────────────────

  private clipKey(index: number, page = this.snap.page, list = this.list) {
    const u = list[index];
    return u ? `${this.snap.voice}|${u.lang ?? "en"}|${page}|${u.key}|${u.spoken}` : "";
  }
  private lengthOf(index: number) {
    return this.clips.get(this.clipKey(index))?.seconds ?? Math.max(0.6, this.list[index].spoken.length / CHARS_PER_SECOND);
  }
  private revoke(url: string) {
    (this.o.revokeUrl ?? URL.revokeObjectURL)(url);
  }
  private halt() {
    this.turn++;
    this.loadedKey = null;
    this.o.audio.pause();
  }
  private fail(message: string) {
    // The position is kept, so Retry carries on from the same sentence.
    this.halt();
    this.set({ status: "error", buffering: false, error: message });
  }

  private async playFrom(index: number, offset = 0, play = true, ranDry = false) {
    this.halt();
    const turn = this.turn;
    if (!this.list.length) {
      // Nothing to say here (a full-page picture, say), so carry on.
      if (play && this.snap.page < this.o.pageCount) await this.nextPage(true);
      else this.set({ status: "stopped", buffering: false });
      return;
    }
    const status = play ? "playing" : this.snap.status === "playing" ? "paused" : this.snap.status === "error" ? "paused" : this.snap.status;
    const ready = this.clips.has(this.clipKey(index));
    this.set({ index, status, buffering: play && !ready, error: null });
    if (!play && !ready) return;
    let clip: Clip;
    try {
      clip = await this.make(index);
      if (ranDry && !ready && (this.o.engine.pace?.(this.snap.voice) ?? Infinity) < this.snap.speed)
        for (let i = index + 1; i < Math.min(this.list.length, index + CUSHION) && turn === this.turn; i++) await this.make(i);
    } catch (err) {
      if (turn === this.turn) this.fail(err instanceof Error ? err.message : "Narration failed.");
      return;
    }
    if (turn !== this.turn) return;
    this.loadedKey = this.clipKey(index);
    this.o.audio.src = clip.url;
    this.o.audio.playbackRate = this.snap.speed;
    if (offset) this.o.audio.currentTime = Math.min(offset, Math.max(0, clip.seconds - 0.05));
    this.set({ buffering: false });
    if (this.snap.status === "playing") {
      this.start();
      this.fill();
    }
  }

  private start() {
    const turn = this.turn;
    this.o.audio.playbackRate = this.snap.speed;
    this.o.audio.play().catch((err: Error) => {
      if (turn !== this.turn || err.name === "AbortError") return;
      if (err.name === "NotAllowedError") this.set({ status: "paused", buffering: false });
      else this.fail(err.name === "VoiceError" ? err.message : "The audio couldn't play.");
    });
  }

  private async step() {
    if (!this.loadedKey) return; // the silent clip that unlocks audio on phones
    if (this.snap.status !== "playing") return;
    const last = this.snap.index + 1 >= this.list.length;
    if (this.sleepAt !== null && (this.sleepAt === "page" ? last : Date.now() >= this.sleepAt)) {
      this.sleepAt = null;
      this.halt();
      // Ready to carry on from the next sentence, or the next page.
      this.set({ status: "paused", buffering: false, ...(last ? {} : { index: this.snap.index + 1 }) });
      if (last && this.snap.page < this.o.pageCount) await this.nextPage(false);
      this.o.onSleep?.();
      return;
    }
    if (this.snap.index + 1 < this.list.length) return this.playFrom(this.snap.index + 1, 0, true, true);
    if (this.snap.page < this.o.pageCount) return this.nextPage(true);
    this.stop();
  }

  private async nextPage(play: boolean) {
    this.halt();
    const turn = this.turn;
    const page = this.snap.page + 1;
    this.set({ buffering: play, status: play ? "playing" : this.snap.status });
    try {
      const list = this.upcoming?.page === page ? this.upcoming.list : await this.o.loadPage(page);
      if (turn !== this.turn) return;
      this.list = list;
      this.set({ page, index: 0 });
      this.o.onPage(page);
      if (play) await this.playFrom(0, 0, true, true);
    } catch {
      if (turn === this.turn) this.fail(`Page ${page} couldn't be read.`);
    }
  }

  private jobs = new Map<string, Promise<Clip>>();
  private make(index: number, page = this.snap.page, list = this.list): Promise<Clip> {
    const key = this.clipKey(index, page, list);
    const have = this.clips.get(key);
    if (have) {
      this.clips.delete(key); // move to the newest end
      this.clips.set(key, have);
      return Promise.resolve(have);
    }
    const running = this.jobs.get(key);
    if (running) return running;
    const job = this.o.engine.speak(list[index].spoken, this.snap.voice, list[index].lang).then(({ blob, seconds }) => {
      const clip = { url: (this.o.createUrl ?? URL.createObjectURL)(blob), seconds };
      if (this.disposed) this.revoke(clip.url);
      else {
        this.clips.set(key, clip);
        for (const [k, c] of this.clips) {
          if (this.clips.size <= KEEP) break;
          if (k === this.loadedKey) continue;
          this.clips.delete(k);
          this.revoke(c.url);
        }
      }
      return clip;
    });
    this.jobs.set(key, job);
    const done = () => void this.jobs.delete(key);
    job.then(done, done);
    return job;
  }

  /** Generates upcoming sentences one at a time, so a jump never waits behind a long queue. */
  private async fill() {
    if (this.making) return;
    this.making = true;
    try {
      while (!this.disposed && (this.snap.status === "playing" || (this.snap.status !== "error" && this.o.engine.isReady(this.snap.voice)))) {
        const { index, page } = this.snap;
        const ahead = this.snap.status === "playing" ? AHEAD : this.snap.status === "paused" ? AHEAD_PAUSED : AHEAD_STOPPED;
        let next = -1;
        for (let i = index; i < Math.min(this.list.length, index + 1 + ahead); i++)
          if (!this.clips.has(this.clipKey(i))) { next = i; break; }
        if (next >= 0) {
          await this.make(next);
          continue;
        }
        const spare = index + ahead - this.list.length + 1;
        if (spare <= 0 || this.snap.status === "stopped" || page >= this.o.pageCount) break;
        if (this.upcoming?.page !== page + 1) this.upcoming = { page: page + 1, list: await this.o.loadPage(page + 1) };
        if (this.snap.page !== page) continue;
        const list = this.upcoming.list;
        const n = list.slice(0, spare).findIndex((_, i) => !this.clips.has(this.clipKey(i, page + 1, list)));
        if (n < 0) break;
        await this.make(n, page + 1, list);
      }
    } catch {
      // Playback reports the problem if it reaches the sentence that failed.
    } finally {
      this.making = false;
    }
  }
  /** Forget text read ahead, for example after changing extraction method. */
  forgetUpcoming() {
    this.upcoming = null;
  }
}
