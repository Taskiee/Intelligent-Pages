"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "@/components/ui/Toasts";
import type { BookDocument, LoadedPage } from "@/lib/document/book";
import type { ExtractionMethod } from "@/lib/document/model";
import { kokoro, pcmToWav, type EngineDevice, type LoadState, type VoiceId } from "@/lib/narration/kokoro";
import { NarrationPlayer, SPEEDS, type PlayerSnapshot } from "@/lib/narration/player";
import { pageUtterances } from "@/lib/narration/text";

const IDLE: PlayerSnapshot = { status: "stopped", buffering: false, page: 0, index: 0, current: null, voice: "af_heart", speed: 1, error: null };
const PREFS = "vbr:narration";
type Prefs = { voice: VoiceId; speed: number; device: EngineDevice };

function readPrefs(): Prefs {
  const fallback: Prefs = { voice: "af_heart", speed: 1, device: "wasm" };
  try {
    const p = { ...fallback, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") } as Prefs;
    return {
      voice: p.voice === "am_echo" ? "am_echo" : "af_heart",
      speed: (SPEEDS as readonly number[]).includes(p.speed) ? p.speed : 1,
      device: p.device === "webgpu" && "gpu" in navigator ? "webgpu" : "wasm",
    };
  } catch {
    return fallback;
  }
}

export function useNarration(doc: BookDocument | null, page: LoadedPage | null, method: ExtractionMethod, onPage: (n: number) => void) {
  const [player, setPlayer] = useState<NarrationPlayer | null>(null);
  const [load, setLoad] = useState<LoadState>({ phase: "idle", loaded: 0, total: 0, pace: null });
  const [device, setDeviceState] = useState<EngineDevice>("wasm");
  const methodRef = useRef(method);
  methodRef.current = method;
  const onPageRef = useRef(onPage);
  onPageRef.current = onPage;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const unlocked = useRef(false);

  useEffect(() => kokoro().onLoad(setLoad), []);

  useEffect(() => {
    if (!doc) return;
    const prefs = readPrefs();
    kokoro().setDevice(prefs.device);
    setDeviceState(prefs.device);
    const audio = new Audio();
    audio.preservesPitch = true;
    audioRef.current = audio;
    const p = new NarrationPlayer({
      engine: kokoro(), audio, pageCount: doc.pageCount, voice: prefs.voice, speed: prefs.speed,
      loadPage: async (n) => pageUtterances(n, (await doc.page(n, methodRef.current)).elements),
      onPage: (n) => onPageRef.current(n),
    });
    setPlayer(p);
    kokoro().warm();
    return () => {
      p.dispose();
      setPlayer(null);
    };
  }, [doc]);

  useEffect(() => {
    if (load.phase === "ready") player?.prepare();
  }, [player, load.phase]);
  // Some graphics chips can't run the voice. Go back to the one that works everywhere.
  useEffect(() => {
    if (load.phase !== "error" || device !== "webgpu") return;
    localStorage.setItem(PREFS, JSON.stringify({ ...readPrefs(), device: "wasm" }));
    kokoro().setDevice("wasm");
    setDeviceState("wasm");
    toast("The faster voice doesn't work on this device, so the standard one is back. Press Play to carry on.", 8000);
  }, [load.phase, device]);
  useEffect(() => void player?.forgetUpcoming(), [player, method]);
  useEffect(() => {
    if (player && page) player.setPage(page.pageNumber, pageUtterances(page.pageNumber, page.elements));
  }, [player, page]);

  const snap = useSyncExternalStore(player?.subscribe ?? noop, player?.getSnapshot ?? idle, idle);

  const controls = useMemo(() => {
    const remember = (patch: Partial<Prefs>) => localStorage.setItem(PREFS, JSON.stringify({ ...readPrefs(), ...patch }));
    // Phones only allow sound started by a tap, and the first clip takes a while
    // to generate. Playing silence inside the tap keeps permission for later.
    const unlock = () => {
      if (unlocked.current || !audioRef.current || audioRef.current.src) return;
      unlocked.current = true;
      audioRef.current.src = URL.createObjectURL(pcmToWav(new Float32Array(240), 24000));
      audioRef.current.play().catch(() => (unlocked.current = false));
    };
    return {
      toggle: () => (unlock(), player?.toggle()),
      play: () => (unlock(), player?.play()),
      pause: () => player?.pause(),
      stop: () => player?.stop(),
      skip: (s: number) => void player?.skip(s),
      playAt: (id: string, offset: number) => (unlock(), player?.playAt(id, offset)),
      retry: () => (unlock(), player?.retry()),
      setSpeed: (speed: number) => (remember({ speed }), player?.setSpeed(speed)),
      setVoice: (voice: VoiceId) => (remember({ voice }), player?.setVoice(voice)),
      setDevice: (d: EngineDevice) => {
        remember({ device: d });
        player?.pause();
        kokoro().setDevice(d);
        setDeviceState(d);
        void kokoro().load().catch(() => {}); // chosen on purpose, so start the download now
      },
    };
  }, [player]);

  return { ...snap, load, device, ...controls };
}
const noop = () => () => {};
const idle = () => IDLE;
