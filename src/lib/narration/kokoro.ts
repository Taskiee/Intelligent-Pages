"use client";

import { readClip, writeClip } from "./clipStore";
import { LANGS, type Lang } from "./language";

type KokoroVoice = "af_heart" | "am_echo";
export type VoiceId = "device" | KokoroVoice;
export const VOICES: { id: VoiceId; label: string }[] = [
  { id: "device", label: "Device" },
  { id: "af_heart", label: "Female" },
  { id: "am_echo", label: "Male" },
];
/** "wasm" works everywhere (92 MB download). "webgpu" is quicker but downloads 326 MB. */
export type EngineDevice = "wasm" | "webgpu";
export type LoadState = { phase: "idle" | "loading" | "ready" | "error"; loaded: number; total: number; pace: number | null; /** The files are already on this device, so this is opening, not downloading. */ saved?: boolean; /** The voice works, but there was no room to keep it. */ unsaved?: boolean };
/** `pace` is seconds of speech made per second of work. Below the playback speed, there will be gaps. */

export interface SpeechEngine {
  speak(text: string, voice: VoiceId, lang?: Lang): Promise<{ blob: Blob; seconds: number }>;
  onLoad(listener: (s: LoadState) => void): () => void;
  /** True once the voice is running, so work can be done ahead at no download cost. */
  isReady(voice?: VoiceId): boolean;
  /** Seconds of speech made per second of work, once measured. */
  pace?(voice?: VoiceId): number | null;
}

const FILES: Record<EngineDevice, string> = { wasm: "model_quantized.onnx", webgpu: "model.onnx" };
const STORE = "owld-voice-v1"; // written by public/tts/keep.js
const OLD_STORE = "transformers-cache";

/** Bytes of the voice kept on this device, or 0 unless all of it is there. */
export async function savedVoice(device: EngineDevice): Promise<number> {
  try {
    const old = await caches.open(OLD_STORE);
    const key = (await old.keys()).find((k) => k.url.includes("Kokoro") && k.url.endsWith(`/${FILES[device]}`));
    if (key) return Number((await old.match(key))?.headers.get("content-length")) || 1;
    const path = "/tts/keep.js";
    const { kept } = (await import(/* webpackIgnore: true */ path)) as { kept: (cache: Cache, file: string) => Promise<{ total: number; done: boolean } | null> };
    const have = await kept(await caches.open(STORE), FILES[device]);
    return have?.done ? have.total : 0;
  } catch {
    return 0;
  }
}
export async function removeSavedVoice() {
  await Promise.all([STORE, OLD_STORE].map((n) => caches.delete(n))).catch(() => {});
}

/** Kokoro running in a background worker in this browser. No server and no per-use cost. */
class KokoroEngine implements SpeechEngine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<number, { resolve: (v: { blob: Blob; seconds: number }) => void; reject: (e: Error) => void }>();
  private nextId = 1;
  private listeners = new Set<(s: LoadState) => void>();
  private state: LoadState = { phase: "idle", loaded: 0, total: 0, pace: null };
  private device: EngineDevice = "wasm";
  private made = 0;

  setDevice(device: EngineDevice) {
    if (device === this.device) return;
    this.device = device;
    this.shutdown(new Error("Voice engine changed"));
    this.set({ phase: "idle", loaded: 0, total: 0, pace: null });
  }

  onLoad(listener: (s: LoadState) => void) {
    this.listeners.add(listener);
    listener(this.state);
    return () => void this.listeners.delete(listener);
  }

  isReady() {
    return this.state.phase === "ready";
  }

  pace() {
    return this.state.pace;
  }

  private set(patch: Partial<LoadState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  private shutdown(reason: Error) {
    this.worker?.terminate();
    this.worker = null;
    this.made = 0;
    this.ready = null;
    this.pending.forEach((p) => p.reject(reason));
    this.pending.clear();
  }

  load(): Promise<void> {
    if (this.ready) return this.ready;
    this.set({ phase: "loading", loaded: 0, total: 0, saved: false, unsaved: false });
    // Asks the browser not to clear the voice when it runs short of space.
    void navigator.storage?.persist?.().catch(() => {});
    void savedVoice(this.device).then((bytes) => this.state.phase === "loading" && this.set({ saved: bytes > 0 }));
    this.ready = new Promise<void>((resolve, reject) => {
      const fail = (message: string) => {
        const error = new Error(message);
        reject(error);
        this.shutdown(error);
        this.set({ phase: "error", loaded: 0, total: 0 });
      };
      const worker = new Worker("/tts/worker-2.js", { type: "module" });
      this.worker = worker;
      worker.onerror = () => fail("The voice engine stopped. Check your connection and try again.");
      worker.onmessage = ({ data }) => {
        if (data.type === "progress") this.set({ phase: "loading", loaded: data.loaded, total: data.total });
        else if (data.type === "ready") {
          this.set({ phase: "ready", loaded: 0, total: 0, unsaved: data.saved === false });
          resolve();
        } else if (data.type === "audio") {
          // Timed inside the worker, so waiting in line doesn't count. The first
          // clip includes warming up, so it doesn't count either.
          if (this.made++ > 0) {
            const pace = data.pcm.length / data.rate / Math.max(0.001, data.ms / 1000);
            this.set({ pace: this.state.pace === null ? pace : this.state.pace * 0.7 + pace * 0.3 });
          }
          this.pending.get(data.id)?.resolve({ blob: pcmToWav(data.pcm, data.rate), seconds: data.pcm.length / data.rate });
          this.pending.delete(data.id);
        } else if (data.type === "error") {
          console.error("[kokoro]", data.message);
          if (data.loading) fail("The voice couldn't be downloaded. Check your connection and try again.");
          else {
            this.pending.get(data.id)?.reject(new Error("This passage couldn't be narrated."));
            this.pending.delete(data.id);
          }
        }
      };
      worker.postMessage({ type: "load", device: this.device });
    });
    this.ready.catch(() => {});
    return this.ready;
  }

  /** All of the voice is on this device, so starting it downloads nothing. */
  async isDownloaded() {
    return (await savedVoice(this.device)) > 0;
  }

  /** Starts the voice early, but never by downloading it. */
  async warm() {
    if (!this.ready && (await this.isDownloaded())) void this.load().catch(() => {});
  }

  async speak(text: string, narrator: VoiceId, lang: Lang = "en") {
    const voice = LANGS[lang].voices[narrator === "device" ? "af_heart" : narrator];
    const saved = await readClip(voice, text);
    if (saved) return saved;
    await this.load();
    const id = this.nextId++;
    const clip = await new Promise<{ blob: Blob; seconds: number }>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: "speak", id, text, voice, lang });
    });
    void writeClip(voice, text, clip.blob, clip.seconds);
    return clip;
  }
}

let engine: KokoroEngine | null = null;
export const kokoro = () => (engine ??= new KokoroEngine());

export function pcmToWav(pcm: Float32Array, rate: number): Blob {
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const ascii = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.length * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: "audio/wav" });
}
