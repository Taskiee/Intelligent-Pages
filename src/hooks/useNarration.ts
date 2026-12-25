"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "@/components/ui/Toasts";
import type { BookDocument, LoadedPage } from "@/lib/document/book";
import type { ExtractionMethod } from "@/lib/document/model";
import { kokoro, pcmToWav, type EngineDevice, type LoadState, type VoiceId } from "@/lib/narration/kokoro";
import { NarrationPlayer, type PlayerSnapshot } from "@/lib/narration/player";
import { readPrefs, savePrefs } from "@/lib/narration/prefs";
import type { Lang } from "@/lib/narration/language";
import { pageUtterances } from "@/lib/narration/text";

/** When playback stops by itself: a clock time, or the end of the page. */
export type Sleep = number | "page" | null;
const IDLE: PlayerSnapshot = { status: "stopped", buffering: false, page: 0, index: 0, current: null, voice: "af_heart", speed: 1, error: null };
export function useNarration(doc: BookDocument | null, page: LoadedPage | null, method: ExtractionMethod, lang: Lang, onPage: (n: number) => void) {
  const [player, setPlayer] = useState<NarrationPlayer | null>(null);
  const [load, setLoad] = useState<LoadState>({ phase: "idle", loaded: 0, total: 0, pace: null });
  const [device, setDeviceState] = useState<EngineDevice>("wasm");
  const methodRef = useRef(method);
  methodRef.current = method;
  const langRef = useRef(lang);
  langRef.current = lang;
  const [sleep, setSleepState] = useState<Sleep>(null);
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
      loadPage: async (n) => pageUtterances(n, (await doc.page(n, methodRef.current)).elements, langRef.current),
      onSleep: () => {
        setSleepState(null);
        toast("Sleep timer finished. Press Play to carry on.", 8000);
      },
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
    savePrefs({ device: "wasm" });
    kokoro().setDevice("wasm");
    setDeviceState("wasm");
    toast("The faster voice doesn't work on this device, so the standard one is back. Press Play to carry on.", 8000);
  }, [load.phase, device]);
  useEffect(() => void player?.forgetUpcoming(), [player, method, lang]);
  useEffect(() => {
    if (player && page) player.setPage(page.pageNumber, pageUtterances(page.pageNumber, page.elements, lang));
  }, [player, page, lang]);

  const snap = useSyncExternalStore(player?.subscribe ?? noop, player?.getSnapshot ?? idle, idle);

  const controls = useMemo(() => {
    const remember = savePrefs;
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
      /** Minutes, "page" for the end of this page, or null for off. */
      setSleep: (choice: number | "page" | null) => {
        const at = typeof choice === "number" ? Date.now() + choice * 60_000 : choice;
        setSleepState(at);
        player?.sleep(at);
      },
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

  return { ...snap, load, device, sleep, ...controls };
}
const noop = () => () => {};
const idle = () => IDLE;
