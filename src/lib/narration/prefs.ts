"use client";

import type { ExtractionMethod } from "@/lib/document/model";
import { hasDeviceVoice } from "./device";
import type { EngineDevice, VoiceId } from "./kokoro";
import { SPEEDS } from "./player";

/** Reading choices kept on this device. Used by the player and by Settings. */
export type Prefs = { voice: VoiceId; speed: number; device: EngineDevice; method: ExtractionMethod; /** Step on the text size scale. 1 is normal. */ textSize: number };
const KEY = "vbr:narration";
/** Reading text sizes in pixels. */
export const TEXT_SIZES = [15, 17, 20, 23, 27] as const;
const METHODS: Prefs["method"][] = ["standard", "ebook", "gemini"];
const stored = (): object => JSON.parse(localStorage.getItem(KEY) ?? "{}");

export function readPrefs(): Prefs {
  const usual: VoiceId = hasDeviceVoice() ? "device" : "af_heart";
  const fallback: Prefs = { voice: usual, speed: 1, device: "wasm", method: "ebook", textSize: 1 };
  try {
    const p = { ...fallback, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") } as Prefs & { chosen?: Prefs["method"]; chosenVoice?: VoiceId };
    return {
      // "af_heart" used to be saved without anyone choosing it. `chosenVoice` is only saved when they do.
      voice: p.chosenVoice === "af_heart" || p.chosenVoice === "am_echo" ? p.chosenVoice : !p.chosenVoice && p.voice === "am_echo" ? "am_echo" : usual,
      speed: (SPEEDS as readonly number[]).includes(p.speed) ? p.speed : 1,
      device: p.device === "webgpu" && "gpu" in navigator ? "webgpu" : "wasm",
      textSize: Number.isInteger(p.textSize) ? Math.min(TEXT_SIZES.length - 1, Math.max(0, p.textSize)) : 1,
      // "standard" used to be saved without anyone choosing it. `chosen` is only saved when they do.
      method: METHODS.includes(p.chosen!) ? p.chosen! : p.method === "gemini" ? "gemini" : "ebook",
    };
  } catch {
    return fallback;
  }
}

export function savePrefs(patch: Partial<Prefs>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...stored(), ...readPrefs(), ...patch, ...(patch.method ? { chosen: patch.method } : {}), ...(patch.voice ? { chosenVoice: patch.voice } : {}) }));
  } catch {
    // Storage is off. The choice lasts until the page closes.
  }
}
