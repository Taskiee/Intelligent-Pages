"use client";

import type { ExtractionMethod } from "@/lib/document/model";
import type { EngineDevice, VoiceId } from "./kokoro";
import { SPEEDS } from "./player";

/** Reading choices kept on this device. Used by the player and by Settings. */
export type Prefs = { voice: VoiceId; speed: number; device: EngineDevice; method: ExtractionMethod };
const KEY = "vbr:narration";

export function readPrefs(): Prefs {
  const fallback: Prefs = { voice: "af_heart", speed: 1, device: "wasm", method: "standard" };
  try {
    const p = { ...fallback, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") } as Prefs;
    return {
      voice: p.voice === "am_echo" ? "am_echo" : "af_heart",
      speed: (SPEEDS as readonly number[]).includes(p.speed) ? p.speed : 1,
      device: p.device === "webgpu" && "gpu" in navigator ? "webgpu" : "wasm",
      method: p.method === "gemini" ? "gemini" : "standard",
    };
  } catch {
    return fallback;
  }
}

export function savePrefs(patch: Partial<Prefs>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), ...patch }));
  } catch {
    // Storage is off. The choice lasts until the page closes.
  }
}
