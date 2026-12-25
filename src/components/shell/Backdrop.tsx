"use client";

import { useEffect } from "react";
import { useLook, usePhoto } from "@/hooks/useLook";
import { BACKGROUNDS } from "@/lib/backgrounds";

/** Puts the chosen accent colour on the whole app, books included. */
export function Accent() {
  const { look } = useLook();
  useEffect(() => {
    document.documentElement.dataset.accent = look.accent;
    try {
      // Read before the first paint next time, so the colour doesn't jump.
      localStorage.setItem("accent", look.accent);
    } catch {
      // Storage is off. The colour arrives a moment later instead.
    }
  }, [look.accent]);
  return null;
}

/** The chosen background, behind everything but the menu, cards and book pages. */
export default function Backdrop() {
  const { look } = useLook();
  if (look.background === "plain") return null;
  return (
    <div aria-hidden data-backdrop={look.background} className="absolute inset-0 -z-10 overflow-hidden">
      {look.background === "photo" ? <Photo /> : <div className="absolute inset-0" style={BACKGROUNDS.find((b) => b.id === look.background)?.css} />}
      <div className="absolute inset-0 bg-canvas" style={{ opacity: look.dim / 100 }} />
    </div>
  );
}
function Photo() {
  const [photo] = usePhoto();
  return photo?.startsWith("data:image/") ? <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url("${photo}")` }} /> : null;
}
