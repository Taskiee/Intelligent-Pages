"use client";

import type { ExtractionMethod } from "@/lib/document/model";
import type { EngineDevice, VoiceId } from "./kokoro";
import { SPEEDS } from "./player";

/** Reading choices kept on this device. Used by the player and by Settings. */
export type Prefs = { voice: VoiceId; speed: number; device: EngineDevice; method: ExtractionMethod };
const KEY = "vbr:narration";
const METHODS: Prefs["method"][] = ["standard", "ebook", "gemini"];
const stored = (): object => JSON.parse(localStorage.getItem(KEY) ?? "{}");

export function readPrefs(): Prefs {
  const fallback: Prefs = { voice: "af_heart", speed: 1, device: "wasm", method: "ebook" };
  try {
    const p = { ...fallback, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") } as Prefs & { chosen?: Prefs["method"] };
    return {
      voice: p.voice === "am_echo" ? "am_echo" : "af_heart",
      speed: (SPEEDS as readonly number[]).includes(p.speed) ? p.speed : 1,
      device: p.device === "webgpu" && "gpu" in navigator ? "webgpu" : "wasm",
      // "standard" used to be saved without anyone choosing it. `chosen` is only saved when they do.
      method: METHODS.includes(p.chosen!) ? p.chosen! : p.method === "gemini" ? "gemini" : "ebook",
    };
  } catch {
    return fallback;
  }
}

export function savePrefs(patch: Partial<Prefs>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...stored(), ...readPrefs(), ...patch, ...(patch.method ? { chosen: patch.method } : {}) }));
  } catch {
    // Storage is off. The choice lasts until the page closes.
  }
}
