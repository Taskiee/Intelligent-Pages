"use client";

import { useRef, useState } from "react";
import { Check, ImagePlus } from "lucide-react";
import { LEAST_DIM, useLook, usePhoto } from "@/hooks/useLook";
import { ACCENTS, BACKGROUNDS, shrinkPhoto } from "@/lib/backgrounds";
import { cn } from "@/lib/utils";

export default function LookSettings() {
  const { look, change } = useLook();
  const [photo, setPhoto] = usePhoto();
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const tile = (on: boolean) => cn("relative h-16 w-full overflow-hidden rounded-lg border", on ? "border-ink ring-2 ring-ink" : "border-line hover:border-muted");
  const tick = <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-canvas"><Check size={13} strokeWidth={3} /></span>;
  async function choose(f: File | undefined) {
    if (!f) return;
    try {
      setError(null);
      setPhoto(await shrinkPhoto(f));
      change({ background: "photo", dim: Math.max(look.dim, 65) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "That picture couldn't be used. Try another.");
    }
  }
  return (
    <section className="card p-5" aria-label="Background and colour">
      <h2 className="text-lg font-semibold">Background and colour</h2>
      <p className="mt-0.5 text-sm text-muted">Follows you to your other devices. Book pages stay plain, so they&apos;re easy to read.</p>
      <div role="group" aria-label="Background" className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
        {BACKGROUNDS.map((b) => <button key={b.id} aria-pressed={look.background === b.id} onClick={() => change({ background: b.id })} className="text-left text-sm"><span className={cn("block", tile(look.background === b.id))} style={b.css}>{look.background === b.id && tick}</span><span className="mt-1.5 block text-muted">{b.name}</span></button>)}
        <button aria-pressed={look.background === "photo"} onClick={() => (photo && look.background !== "photo" ? change({ background: "photo" }) : file.current?.click())} className="text-left text-sm">
          <span className={cn("flex items-center justify-center bg-raised bg-cover bg-center", tile(look.background === "photo"))} style={photo ? { backgroundImage: `url("${photo}")` } : undefined}>{!photo && <ImagePlus size={20} className="text-muted" />}{look.background === "photo" && tick}</span>
          <span className="mt-1.5 block text-muted">Your photo</span>
        </button>
        <input ref={file} type="file" accept="image/*" className="hidden" aria-label="Choose a photo" onChange={(e) => (void choose(e.target.files?.[0]), (e.target.value = ""))} />
      </div>
      {photo && <p className="mt-3 flex gap-4 text-sm"><button className="link" onClick={() => file.current?.click()}>Choose another photo</button><button className="link" onClick={() => (setPhoto(null), look.background === "photo" && change({ background: "plain" }))}>Remove photo</button></p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {look.background !== "plain" && (
        <label className="mt-5 block text-sm">Fade the background<input type="range" min={LEAST_DIM} max={92} value={look.dim} onChange={(e) => change({ dim: Number(e.target.value) })} className="mt-2 block w-full max-w-sm accent-[rgb(var(--accent))]" /></label>
      )}
      <div role="group" aria-label="Button colour" className="mt-6 border-t border-line pt-5">
        <p className="text-sm">Button colour</p>
        <div className="mt-3 flex flex-wrap gap-3">{ACCENTS.map(([id, name]) => <button key={id} data-accent={id} title={name} aria-label={name} aria-pressed={look.accent === id} onClick={() => change({ accent: id })} className={cn("flex h-10 w-10 items-center justify-center rounded-full bg-accent text-on-accent", look.accent === id && "ring-2 ring-ink ring-offset-2 ring-offset-[rgb(var(--panel))]")}>{look.accent === id && <Check size={18} strokeWidth={3} />}</button>)}</div>
      </div>
      <label className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-5"><span>Celebrations<span className="mt-0.5 block text-sm text-muted">Confetti and rising points when you finish something.</span></span><input type="checkbox" className="h-5 w-5 shrink-0" checked={!look.calm} onChange={(e) => change({ calm: !e.target.checked })} /></label>
    </section>
  );
}
