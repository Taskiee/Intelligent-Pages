"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/Toasts";
import { clearClips, clipCount } from "@/lib/narration/clipStore";
import { VOICES, kokoro, removeSavedVoice, savedVoice, type VoiceId } from "@/lib/narration/kokoro";
import { SPEEDS } from "@/lib/narration/player";
import { readPrefs, savePrefs, type Prefs } from "@/lib/narration/prefs";
import { forgetOffline } from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { useTheme } from "@/providers/ThemeProvider";
import { Page } from "./AppShell";
import LookSettings from "./LookSettings";
import { useWorkspace } from "./Workspace";

export default function SettingsPage() {
  const { person } = useWorkspace();
  const { theme, toggle } = useTheme();
  const router = useRouter();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [gpu, setGpu] = useState(false);
  const [clips, setClips] = useState(0);
  /** Null while checking. */
  const [voiceMb, setVoiceMb] = useState<number | null>(null);
  useEffect(() => {
    setPrefs(readPrefs());
    void clipCount().then(setClips);
    void Promise.all([savedVoice("wasm"), savedVoice("webgpu")]).then((b) => setVoiceMb(Math.ceil(b.reduce((x, y) => x + y) / 1e6)));
    void (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().then((a) => setGpu(!!a), () => {});
  }, []);
  const change = (patch: Partial<Prefs>) => {
    savePrefs(patch);
    setPrefs(readPrefs());
    if (patch.device) kokoro().setDevice(patch.device);
  };
  return (
    <Page title="Settings" intro="Make it yours. Voice and reading choices are kept on this device.">
      <div className="max-w-2xl space-y-6">
        <Group title="Listening">
          <Row label="Narrator" hint="Device is your phone or computer's own voice. It starts at once and keeps up at any speed. Female and Male sound more natural, and download once."><select aria-label="Narrator" className="field w-40" value={prefs?.voice ?? "device"} onChange={(e) => change({ voice: e.target.value as VoiceId })}>{VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select></Row>
          <Row label="Speed"><select aria-label="Speed" className="field w-40" value={prefs?.speed ?? 1} onChange={(e) => change({ speed: Number(e.target.value) })}>{SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}</select></Row>
          {gpu && prefs?.voice !== "device" && <Row label="Faster voice" hint="Uses this device's graphics chip, which helps at 2x and above. Downloads 326 MB once."><input type="checkbox" aria-label="Faster voice" className="h-5 w-5" checked={prefs?.device === "webgpu"} onChange={(e) => change({ device: e.target.checked ? "webgpu" : "wasm" })} /></Row>}
          <Row label="Voice on this device" hint={voiceMb === null ? "Checking" : voiceMb ? `The Female and Male voices are saved here, ${voiceMb} MB. Books don't download them again.` : "The Female and Male voices aren't saved here. They download when you first use one."}><button className="btn" disabled={!voiceMb} onClick={async () => (await removeSavedVoice(), setVoiceMb(0), toast("Voice removed from this device."))}>Remove</button></Row>
          <Row label="Saved audio" hint={clips ? `${clips} passages kept so replays start at once.` : "Passages you've heard are kept here so replays start at once."}><button className="btn" disabled={!clips} onClick={async () => (await clearClips(), setClips(0), toast("Saved audio cleared."))}>Clear</button></Row>
        </Group>
        <Group title="Reading">
          <Row label="Read new books with" hint="You can switch at any time inside a book."><select aria-label="Read new books with" className="field w-40" value={prefs?.method ?? "standard"} onChange={(e) => change({ method: e.target.value as Prefs["method"] })}><option value="ebook">Ebook</option><option value="standard">Standard</option><option value="gemini">Gemini AI</option></select></Row>
          <Row label="Appearance"><select aria-label="Appearance" className="field w-40" value={theme} onChange={(e) => e.target.value !== theme && toggle()}><option value="dark">Dark</option><option value="light">Light</option></select></Row>
        </Group>
        <LookSettings />
        <Group title="Account">
          <Row label={person.name} hint={person.email}><button className="btn" onClick={async () => (await createClient().auth.signOut(), await forgetOffline(), router.push("/login"), router.refresh())}>Sign out</button></Row>
        </Group>
      </div>
    </Page>
  );
}
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card"><h2 className="px-5 pt-4 text-lg font-semibold">{title}</h2><div className="mt-1 divide-y divide-line px-5">{children}</div></section>;
}
function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4"><div className="min-w-0 max-w-sm"><p className="break-words">{label}</p>{hint && <p className="mt-0.5 break-words text-sm text-muted">{hint}</p>}</div>{children}</div>;
}
