import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceAudio, dropUrl, rankVoices, urlFor, withDevice } from "@/lib/narration/device";
import type { SpeechEngine } from "@/lib/narration/kokoro";
import type { AudioLike } from "@/lib/narration/player";

const v = (name: string, lang: string, localService = true, def = false) => ({ name, lang, localService, default: def, voiceURI: name });
class U { voice: unknown = null; lang = ""; rate = 1; onstart?: () => void; onend?: () => void; onboundary?: (e: { charIndex: number }) => void; onerror?: (e: { error: string }) => void; constructor(public text: string) {} }
let said: U[];
let voices: ReturnType<typeof v>[];
const synth = { speaking: false, pending: false, paused: false, getVoices: () => voices, resume() {}, cancel() { synth.speaking = false; }, speak(u: U) { said.push(u); synth.speaking = true; } };
const el = () => ({ src: "", currentTime: 0, playbackRate: 1, play: async () => {}, pause: vi.fn(), onended: null, onerror: null }) as AudioLike & { pause: ReturnType<typeof vi.fn> };
const kokoro = { speak: vi.fn(async () => ({ blob: new Blob(["x"]), seconds: 2 })), onLoad: () => () => {}, isReady: () => false } as unknown as SpeechEngine;
const load = async (text: string, lang: "en" | "hi" = "en") => urlFor((await withDevice(kokoro).speak(text, "device", lang)).blob);

beforeEach(() => {
  vi.useFakeTimers();
  said = [];
  voices = [v("Local", "en-US")];
  Object.assign(synth, { speaking: false, pending: false });
  const store: Record<string, string> = {};
  vi.stubGlobal("window", { speechSynthesis: synth });
  vi.stubGlobal("navigator", { language: "en-IN", onLine: true });
  vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, x: string) => (store[k] = x) });
  vi.stubGlobal("SpeechSynthesisUtterance", U);
});
afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()));

describe("choosing the device's voice", () => {
  it("prefers voices on the device, skips joke ones and other languages", () => {
    const list = [v("Google US", "en-US", false), v("Zarvox", "en-US"), v("Rishi", "en_IN"), v("Lekha", "hi-IN"), v("Samantha", "en-US", true, true)];
    expect(rankVoices(list, "en", "en-IN").map((x) => x.name)).toEqual(["Samantha", "Rishi", "Google US", "Zarvox"]);
    expect(rankVoices(list, "hi").map((x) => x.name)).toEqual(["Lekha"]);
    expect(rankVoices([list[0]], "en", "", false)).toEqual([]);
  });
  it("says so when there's no voice for the language, and never touches Kokoro", async () => {
    await expect(load("नमस्ते", "hi")).rejects.toThrow("no Hindi voice");
    await load("Hello.");
    expect(kokoro.speak).not.toHaveBeenCalled();
    expect(withDevice(kokoro).isReady("device")).toBe(true);
    expect(withDevice(kokoro).isReady("af_heart")).toBe(false);
  });
});

describe("speaking", () => {
  it("speaks at the chosen speed and reports the end once", async () => {
    const a = new VoiceAudio(el());
    const end = vi.fn();
    a.onended = end;
    a.src = await load("One two three.");
    a.playbackRate = 3;
    const p = a.play();
    expect([said[0].text, said[0].rate]).toEqual(["One two three.", 3]);
    said[0].onstart!();
    await p;
    said[0].onend!();
    said[0].onend!();
    expect(end).toHaveBeenCalledTimes(1);
  });
  it("carries on from the same word after a pause and a change of speed", async () => {
    const a = new VoiceAudio(el());
    a.src = await load("One two three four.");
    a.play().catch(() => {});
    said[0].onstart!();
    said[0].onboundary!({ charIndex: 4 });
    a.pause();
    said[0].onend!(); // late news from the part that was stopped
    a.play().catch(() => {});
    expect(said[1].text).toBe("two three four.");
    said[1].onboundary!({ charIndex: 4 });
    a.playbackRate = 2;
    vi.advanceTimersByTime(100);
    expect([said[2].text, said[2].rate]).toEqual(["three four.", 2]);
  });
  it("starts at a whole word when skipping", async () => {
    const a = new VoiceAudio(el());
    a.src = await load("Alpha bravo charlie delta echo.");
    a.currentTime = 1;
    a.play().catch(() => {});
    expect(said[0].text).toBe("charlie delta echo.");
  });
  it("gives online voices short pieces", async () => {
    voices = [v("Online", "en-US", false)];
    const text = "word ".repeat(60).trim();
    const a = new VoiceAudio(el());
    const end = vi.fn();
    a.onended = end;
    a.src = await load(text);
    a.play().catch(() => {});
    for (let i = 0; i < said.length; i++) { said[i].onstart!(); synth.speaking = false; said[i].onend!(); }
    expect(said.length).toBe(2);
    expect(said.map((u) => u.text.trim()).join(" ")).toBe(text);
    expect(end).toHaveBeenCalledTimes(1);
  });
  it("moves on when the browser never reports the end, and gives up when nothing starts", async () => {
    const a = new VoiceAudio(el());
    const end = vi.fn();
    a.onended = end;
    a.src = await load("Hello there.");
    a.play().catch(() => {});
    said[0].onstart!();
    synth.speaking = false;
    vi.advanceTimersByTime(1500);
    expect(end).toHaveBeenCalledTimes(1);
    a.src = await load("Again.");
    const p = a.play();
    const failed = expect(p).rejects.toThrow("didn't start");
    vi.advanceTimersByTime(8000);
    await failed;
  });
  it("still plays recorded clips", async () => {
    const raw = el();
    const a = new VoiceAudio(raw);
    const end = vi.fn();
    a.onended = end;
    a.src = "blob:1";
    await a.play();
    raw.onended!();
    expect([raw.src, said.length, end.mock.calls.length]).toEqual(["blob:1", 0, 1]);
    const url = await load("Hi.");
    dropUrl(url);
  });
});
