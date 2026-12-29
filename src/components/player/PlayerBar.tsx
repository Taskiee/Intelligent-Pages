"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle, Moon, Pause, Play, RotateCcw, RotateCw, Settings2, Square } from "lucide-react";
import type { useNarration } from "@/hooks/useNarration";
import { currentVoice, deviceVoices, hasDeviceVoice, listVoices } from "@/lib/narration/device";
import { toast } from "@/components/ui/Toasts";
import { VOICES, type VoiceId } from "@/lib/narration/kokoro";
import { LANGS, type Lang } from "@/lib/narration/language";
import { SPEEDS } from "@/lib/narration/player";
import { cn } from "@/lib/utils";

type Props = {
  narration: ReturnType<typeof useNarration>;
  pageNumber: number;
  pageCount: number;
  onGo: (page: number) => void;
  language: { lang: Lang; chosen: Lang | null; onChange: (l: Lang | null) => void };
};
const mb = (n: number) => Math.round(n / 1_048_576);

/** Said once a visit, not for every book. */
let toldUnsaved = false;

export default function PlayerBar({ narration: n, pageNumber, pageCount, onGo, language }: Props) {
  const menu = useRef<HTMLDetailsElement>(null);
  const playing = n.status === "playing";
  const [hasGpu, setHasGpu] = useState(false);
  const [ownVoice, setOwnVoice] = useState(true);
  useEffect(() => {
    setOwnVoice(hasDeviceVoice());
    const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    void gpu?.requestAdapter().then((a) => setHasGpu(!!a), () => {});
  }, []);

  const [now, setNow] = useState(0);
  useEffect(() => {
    if (typeof n.sleep !== "number") return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, [n.sleep]);
  const left = typeof n.sleep === "number" && now ? Math.max(0, Math.ceil((n.sleep - now) / 60_000)) : 0;
  useEffect(() => {
    const close = (e: Event) => {
      if (menu.current?.open && (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.current.contains(e.target as Node))) menu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  const own = n.voice === "device";
  const { unsaved } = n.load;
  useEffect(() => {
    if (!unsaved || toldUnsaved) return;
    toldUnsaved = true;
    toast("This device has no room to keep the voice, so it will download again next time. Free some space, or choose Device, which needs no download.", 12000);
  }, [unsaved]);
  const slow = !own && n.load.pace !== null && n.load.pace < n.speed;
  const canSwitch = hasGpu && n.device === "wasm";
  const status =
    n.status === "error" ? null
    : !own && n.load.phase === "loading" ? (n.load.saved ? "Opening the voice saved on this device" : n.load.total > 1e6 ? `Downloading the voice, ${mb(n.load.loaded)} of ${mb(n.load.total)} MB. This happens once.` : "Preparing the voice")
    : n.buffering && slow ? `Getting the next part ready. ${canSwitch ? "The faster voice should stop these waits." : n.speed > 1 ? `This device makes speech at about ${n.load.pace!.toFixed(1)}x, slower than ${n.speed}x playback.` : "Pausing for a minute lets it get ahead."}`
    : n.buffering ? "Preparing audio"
    : playing ? "Reading aloud" : n.status === "paused" ? "Paused" : "Ready to read this page";

  return (
    <footer className="border-t border-line bg-panel px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-4">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2 sm:grid sm:grid-cols-[1fr_auto_1fr]">
        <div className="order-3 flex min-w-0 flex-1 items-center text-sm text-muted sm:order-1" role="status">
          {n.status === "error" ? (
            <span className="flex flex-wrap items-center gap-2 text-danger">{n.error}<button className="btn text-ink" onClick={n.retry}>Try again</button></span>
          ) : (
            <span className="flex flex-wrap items-center gap-2">{status}{slow && canSwitch && n.load.phase === "ready" && <button className="btn text-ink" onClick={() => n.setDevice("webgpu")}>Use faster voice (326 MB)</button>}</span>
          )}
        </div>
        <div className="order-1 flex items-center justify-center gap-1.5 sm:order-2">
          <button className="btn btn-quiet min-h-11 px-2 tabular-nums" onClick={() => n.skip(-10)} aria-label="Back 10 seconds" title="Back 10 seconds"><RotateCcw size={18} />10</button>
          <button className="btn btn-primary h-12 w-12 rounded-full px-0" onClick={n.toggle} aria-label={playing ? "Pause" : "Play"} title={`${playing ? "Pause" : "Play"} (Space)`}>
            {playing && n.buffering ? <LoaderCircle size={22} className="animate-spin" /> : playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" className="ml-0.5" />}
          </button>
          <button className="btn btn-quiet min-h-11 px-2 tabular-nums" onClick={() => n.skip(10)} aria-label="Forward 10 seconds" title="Forward 10 seconds">10<RotateCw size={18} /></button>
          <button className="btn btn-quiet btn-icon min-h-11" onClick={n.stop} aria-label="Stop and return to the top of the page" title="Stop and return to the top of the page"><Square size={16} fill="currentColor" /></button>
        </div>
        <div className="order-2 flex items-center justify-end gap-2 sm:order-3">
          <select aria-label="Playback speed" className="field" value={n.speed} onChange={(e) => n.setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}
          </select>
          <select aria-label="Voice" className="field" value={n.voice} onChange={(e) => n.setVoice(e.target.value as VoiceId)}>
            {VOICES.map((v) => <option key={v.id} value={v.id} disabled={v.id === "device" && !ownVoice}>{v.label}</option>)}
          </select>
          <details ref={menu} className="relative">
            <summary className={cn("btn btn-quiet cursor-pointer list-none px-2 [&::-webkit-details-marker]:hidden", n.sleep !== null && "btn-on")} aria-label="Listening options" title="Listening options">{n.sleep !== null ? <><Moon size={17} /><span className="text-sm tabular-nums">{n.sleep === "page" ? "Page" : `${left} min`}</span></> : <Settings2 size={17} />}</summary>
            <div className="absolute bottom-11 right-0 z-30 w-72 max-w-[85vw] space-y-4 rounded-lg border border-line bg-raised p-4 text-sm shadow-lg">
              <label className="block font-medium">Sleep timer
                <select aria-label="Sleep timer" className="field mt-1.5 w-full font-normal" value={n.sleep === null ? "" : n.sleep === "page" ? "page" : "on"} onChange={(e) => (n.setSleep(e.target.value === "" ? null : e.target.value === "page" ? "page" : Number(e.target.value)), menu.current?.removeAttribute("open"))}>
                  <option value="">Off</option>
                  {typeof n.sleep === "number" && <option value="on" disabled>{left} minutes left</option>}
                  {[5, 15, 30, 45, 60].map((m) => <option key={m} value={m}>Stop after {m} minutes</option>)}
                  <option value="page">Stop at the end of this page</option>
                </select>
              </label>
              <label className="block font-medium">Book language
                <select aria-label="Book language" className="field mt-1.5 w-full font-normal" value={language.chosen ?? ""} onChange={(e) => language.onChange((e.target.value || null) as Lang | null)}>
                  <option value="">Automatic ({LANGS[language.lang].name})</option>
                  {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l].name}</option>)}
                </select>
                <span className="mt-1.5 block font-normal text-muted">Sets the voice, and how scanned pages are read.</span>
              </label>
              {own && <DeviceVoice key={language.lang} lang={language.lang} onPick={n.setDeviceVoice} />}
              {hasGpu && !own && (
                <label className="flex gap-2.5">
                  <input type="checkbox" className="mt-1" checked={n.device === "webgpu"} onChange={(e) => n.setDevice(e.target.checked ? "webgpu" : "wasm")} />
                  <span>Use this device&apos;s graphics chip<span className="mt-0.5 block text-muted">Prepares audio faster, which helps at 2x and above. Downloads 326 MB once instead of 92 MB.</span></span>
                </label>
              )}
            </div>
          </details>
        </div>
      </div>
      <PageNav pageNumber={pageNumber} pageCount={pageCount} onGo={onGo} />
    </footer>
  );
}

/** Phones and computers often have several voices of their own. */
function DeviceVoice({ lang, onPick }: { lang: Lang; onPick: (lang: Lang, uri: string) => void }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [uri, setUri] = useState("");
  useEffect(() => {
    let on = true;
    void listVoices().then(() => on && (setVoices(deviceVoices(lang)), setUri(currentVoice(lang)?.voiceURI ?? "")));
    return () => void (on = false);
  }, [lang]);
  if (voices.length < 2) return null;
  return (
    <label className="block font-medium">Device voice
      <select aria-label="Device voice" className="field mt-1.5 w-full font-normal" value={uri} onChange={(e) => (setUri(e.target.value), onPick(lang, e.target.value))}>
        {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}{v.localService ? "" : " (needs internet)"}</option>)}
      </select>
    </label>
  );
}

function PageNav({ pageNumber, pageCount, onGo }: Omit<Props, "narration" | "language">) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(false);
  function go(e: React.FormEvent) {
    e.preventDefault();
    const page = Number(draft);
    if (!Number.isInteger(page) || page < 1 || page > pageCount) return setError(true);
    onGo(page);
    // So Space goes back to playing and pausing.
    (document.activeElement as HTMLElement | null)?.blur();
    setDraft("");
    setError(false);
  }
  return (
    <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-line pt-2">
      <p className="text-sm font-medium tabular-nums" aria-label={`Page ${pageNumber} of ${pageCount}`}>{pageNumber} / {pageCount}</p>
      <div className="flex gap-1.5">
        <button className="btn btn-icon" onClick={() => onGo(pageNumber - 1)} disabled={pageNumber <= 1} aria-label="Previous page"><ChevronLeft size={18} /></button>
        <button className="btn" onClick={() => onGo(pageNumber + 1)} disabled={pageNumber >= pageCount}>Next page<ChevronRight size={18} /></button>
      </div>
      <form onSubmit={go} noValidate className="flex items-center justify-end gap-2 text-sm">
        {error && <span role="alert" className="hidden text-danger sm:block">Enter 1 to {pageCount}</span>}
        <label htmlFor="goto" className="hidden text-muted sm:block">Go to page</label>
        <input id="goto" inputMode="numeric" aria-label="Go to page" aria-invalid={error} placeholder={error ? `1–${pageCount}` : "Page"} value={draft} onChange={(e) => (setDraft(e.target.value), setError(false))} className={`field w-16 text-center ${error ? "border-danger" : ""}`} />
        <button className="btn">Go</button>
      </form>
    </div>
  );
}
