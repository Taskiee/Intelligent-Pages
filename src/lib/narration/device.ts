import type { SpeechEngine } from "./kokoro";
import { LANGS, type Lang } from "./language";
import type { AudioLike } from "./player";

/**
 * The voice built into the phone or computer. Nothing is downloaded and it keeps
 * up at any speed, because the system speaks the words itself. It can't be saved
 * as audio, so a "clip" here is only the words, and VoiceAudio says them.
 */
type Said = { text: string; lang: Lang };
type VoiceInfo = Pick<SpeechSynthesisVoice, "name" | "lang" | "localService" | "default" | "voiceURI">;

/** Characters spoken in a second at 1x. Only used to place skips. */
const CPS = 14.5;
/** Some browsers cut online voices off after about 15 seconds, so they get shorter pieces. */
const ONLINE_PIECE = 160;
const KEY = "vbr:device-voices";

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
export const hasDeviceVoice = () => !!synth();

/** Joke voices that some systems list beside the real ones. */
const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
const base = (tag: string) => tag.replace("_", "-").toLowerCase().split("-")[0];

/** Voices for a language, best first: on the device, then the system's own choice, then the reader's region. */
export function rankVoices<V extends VoiceInfo>(voices: V[], lang: Lang, region = "", online = true): V[] {
  const score = (v: V) =>
    (v.localService ? 100 : 0) + (NOVELTY.test(v.name) ? -200 : 0) + (v.default ? 20 : 0) +
    (region && v.lang.replace("_", "-").toLowerCase() === region.toLowerCase() ? 10 : 0) + (/natural|enhanced|premium|siri/i.test(v.name) ? 15 : 0);
  return voices.filter((v) => base(v.lang) === lang && (online || v.localService)).sort((a, b) => score(b) - score(a));
}
export const deviceVoices = (lang: Lang) => rankVoices(synth()?.getVoices() ?? [], lang, navigator.language, navigator.onLine);

const picks = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
};
export function currentVoice(lang: Lang) {
  const list = deviceVoices(lang);
  return list.find((v) => v.voiceURI === picks()[lang]) ?? list[0] ?? null;
}
export function pickVoice(lang: Lang, uri: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...picks(), [lang]: uri }));
  } catch {
    // Storage is off, so the first voice is used.
  }
}

/** Browsers fill the list a moment after the page opens. Some phones never do, but still speak. */
let listed: Promise<void> | null = null;
export function listVoices() {
  const s = synth();
  if (!s || s.getVoices().length) return Promise.resolve();
  return (listed ??= new Promise((done) => {
    s.addEventListener?.("voiceschanged", () => done(), { once: true });
    setTimeout(done, 1500);
  }));
}

const PREFIX = "device:";
const words = new WeakMap<Blob, Said>();
const waiting = new Map<string, Said>();
let made = 0;
export function urlFor(blob: Blob) {
  const said = words.get(blob);
  if (!said) return URL.createObjectURL(blob);
  const url = `${PREFIX}${++made}`;
  waiting.set(url, said);
  return url;
}
export const dropUrl = (url: string) => (url.startsWith(PREFIX) ? void waiting.delete(url) : URL.revokeObjectURL(url));

/** Sends each sentence to whichever voice is chosen. */
export function withDevice(kokoro: SpeechEngine): SpeechEngine {
  return {
    onLoad: (l) => kokoro.onLoad(l),
    isReady: (voice) => voice === "device" || kokoro.isReady(),
    pace: (voice) => (voice === "device" ? null : kokoro.pace?.() ?? null),
    async speak(text, voice, lang = "en") {
      if (voice !== "device") return kokoro.speak(text, voice, lang);
      const s = synth();
      if (!s) throw new Error("This browser has no voice of its own. Choose Female or Male.");
      await listVoices();
      if (s.getVoices().length && !deviceVoices(lang).length) throw new Error(`This device has no ${LANGS[lang].name} voice. Choose Female or Male.`);
      const blob = new Blob([]);
      words.set(blob, { text, lang });
      return { blob, seconds: Math.max(0.6, text.length / CPS) };
    },
  };
}

const problem = (name: string, message: string) => Object.assign(new Error(message), { name });
const SILENT = "Your device's voice didn't start. Try again, or choose Female or Male.";

/** One player for both kinds of clip: recorded audio, and words for the device to say. */
export class VoiceAudio implements AudioLike {
  onended: AudioLike["onended"] = null;
  onerror: AudioLike["onerror"] = null;
  private url = "";
  private said: Said | null = null;
  private rate = 1;
  /** The last word known to have started, as a place in the text. */
  private mark = 0;
  private exact = false;
  private from = 0;
  private begun = 0;
  /** Changes whenever speech is redirected, so late events are ignored. */
  private turn = 0;
  private speaking = false;
  private watch: ReturnType<typeof setInterval> | undefined;
  private settle: { ok: () => void; fail: (e: Error) => void } | null = null;
  /** Kept here because some browsers forget an utterance halfway through. */
  private live: SpeechSynthesisUtterance | null = null;

  constructor(private el: AudioLike) {
    el.onended = () => void (!this.said && this.onended?.());
    el.onerror = () => void (!this.said && this.onerror?.());
  }
  get src() {
    return this.url;
  }
  set src(url: string) {
    this.hush();
    this.url = url;
    this.said = waiting.get(url) ?? null;
    this.mark = this.from = 0;
    this.exact = false;
    if (this.said) this.el.pause();
    else this.el.src = url;
  }
  get playbackRate() {
    return this.rate;
  }
  set playbackRate(rate: number) {
    this.el.playbackRate = rate;
    if (rate === this.rate) return;
    this.rate = rate;
    this.again();
  }
  get currentTime() {
    if (!this.said) return this.el.currentTime;
    const guess = this.speaking && !this.exact && this.begun ? this.from + ((Date.now() - this.begun) / 1000) * this.rate * CPS : this.mark;
    return Math.min(this.said.text.length, guess) / CPS;
  }
  set currentTime(seconds: number) {
    if (!this.said) {
      this.el.currentTime = seconds;
      return;
    }
    const at = Math.max(0, Math.floor(seconds * CPS));
    this.mark = at ? this.said.text.lastIndexOf(" ", at) + 1 : 0;
    this.again();
  }
  play() {
    if (!this.said) return this.el.play();
    return new Promise<void>((ok, fail) => {
      this.hush();
      this.settle = { ok, fail };
      this.speaking = true;
      this.say(this.mark);
    });
  }
  pause() {
    this.el.pause();
    this.hush();
  }
  /** Carries on from the same word, after a change of speed or voice. */
  again() {
    if (!this.said || !this.speaking) return;
    this.turn++;
    this.say(this.mark);
  }

  private hush() {
    this.turn++;
    clearInterval(this.watch);
    this.settle?.fail(problem("AbortError", "Stopped"));
    this.settle = null;
    if (this.speaking) synth()?.cancel();
    this.speaking = false;
    this.live = null;
  }
  private broke(error: Error) {
    const { settle } = this;
    this.settle = null;
    this.hush();
    if (settle) settle.fail(error);
    else this.onerror?.();
  }
  private say(at: number) {
    const s = synth();
    const said = this.said;
    if (!s || !said) return this.broke(problem("VoiceError", SILENT));
    const turn = this.turn;
    const voice = currentVoice(said.lang);
    let end = said.text.length;
    if (voice && !voice.localService && end - at > ONLINE_PIECE) {
      const piece = said.text.slice(at, at + ONLINE_PIECE);
      const cut = Math.max(piece.lastIndexOf(", "), piece.lastIndexOf("; "));
      const space = piece.lastIndexOf(" ");
      end = at + (cut > ONLINE_PIECE * 0.4 ? cut + 1 : space > 0 ? space : ONLINE_PIECE);
    }
    const u = new SpeechSynthesisUtterance(said.text.slice(at, end));
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? said.lang;
    u.rate = this.rate;
    const mine = () => turn === this.turn;
    const begin = () => {
      if (!this.begun) this.begun = Date.now();
      this.settle?.ok();
      this.settle = null;
    };
    u.onstart = () => mine() && begin();
    u.onboundary = (e) => {
      if (!mine()) return;
      begin();
      this.exact = true;
      this.mark = Math.max(this.mark, at + e.charIndex);
    };
    const finish = () => {
      if (!mine()) return;
      begin();
      this.turn++;
      clearInterval(this.watch);
      this.mark = end;
      if (said.text.slice(end).trim()) return this.say(end);
      this.speaking = false;
      this.live = null;
      this.onended?.();
    };
    u.onend = finish;
    u.onerror = (e) => mine() && this.broke(e.error === "not-allowed" ? problem("NotAllowedError", "Press Play to start.") : problem("VoiceError", SILENT));
    this.live = u;
    this.from = at;
    this.begun = 0;
    const go = () => {
      if (!mine()) return;
      if (s.paused) s.resume();
      s.speak(u);
      // Not every browser says when it has started or finished.
      let quiet = 0;
      const asked = Date.now();
      clearInterval(this.watch);
      this.watch = setInterval(() => {
        if (!mine()) return;
        quiet = s.speaking || s.pending ? 0 : quiet + 1;
        if (this.begun && quiet >= 3) finish();
        else if (!this.begun && Date.now() - asked > 7000) this.broke(problem("VoiceError", SILENT));
      }, 400);
    };
    if (s.speaking || s.pending) {
      s.cancel();
      setTimeout(go, 60); // speaking straight after a cancel is dropped by some browsers
    } else go();
  }
}
