"use client";

import { useEffect, useRef } from "react";
import type { Party } from "@/lib/celebrate";
import { useLook } from "@/hooks/useLook";

type Bit = { x: number; y: number; vx: number; vy: number; spin: number; angle: number; w: number; h: number; color: string; life: number };
const COLORS = ["#ffcd3c", "#34d399", "#6092ff", "#fc8181", "#b296ff", "#ff9f5a"];

/** Confetti and rising points. Only draws while something is on screen, and never blocks a click. */
export default function Celebration() {
  const { look } = useLook();
  return <Confetti off={look.calm} />;
}

/** The same, for pages without an account. */
export function Confetti({ off = false }: { off?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el || off) return;
    const g = el.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let at = { x: innerWidth / 2, y: innerHeight / 3 };
    let bits: Bit[] = [];
    let words: { x: number; y: number; text: string; life: number }[] = [];
    let frame = 0;
    let last = 0;
    const follow = (e: PointerEvent) => (at = { x: e.clientX, y: e.clientY });
    const draw = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000 || 0.016);
      last = now;
      const ratio = Math.min(2, devicePixelRatio);
      if (el.width !== Math.round(innerWidth * ratio) || el.height !== Math.round(innerHeight * ratio)) [el.width, el.height] = [Math.round(innerWidth * ratio), Math.round(innerHeight * ratio)];
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, innerWidth, innerHeight);
      bits = bits.filter((b) => (b.life -= dt) > 0 && b.y < innerHeight + 20);
      for (const b of bits) {
        b.vy += 620 * dt;
        b.vx *= 1 - 1.2 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.angle += b.spin * dt;
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.angle);
        g.globalAlpha = Math.min(1, b.life * 2.5);
        g.fillStyle = b.color;
        g.fillRect(-b.w / 2, (-b.h / 2) * Math.abs(Math.cos(b.angle * 2)), b.w, b.h * Math.abs(Math.cos(b.angle * 2)) + 1);
        g.restore();
      }
      words = words.filter((w) => (w.life -= dt) > 0);
      const ink = getComputedStyle(document.documentElement).getPropertyValue("--good");
      for (const w of words) {
        w.y -= 46 * dt;
        g.globalAlpha = Math.min(1, w.life * 2.5);
        g.font = "700 20px 'Inter Variable', sans-serif";
        g.textAlign = "center";
        g.fillStyle = `rgb(${ink})`;
        g.fillText(w.text, w.x, w.y);
      }
      g.globalAlpha = 1;
      frame = bits.length || words.length ? requestAnimationFrame(draw) : 0;
      if (!frame) g.clearRect(0, 0, innerWidth, innerHeight);
    };
    const party = (e: Event) => {
      const { size, text } = (e as CustomEvent<Party>).detail;
      if (text) words.push({ x: Math.max(30, Math.min(innerWidth - 30, at.x)), y: Math.max(40, at.y - 16) - words.length * 22, text, life: 1.1 });
      if (!still.matches) {
        const burst = (n: number, x: number, y: number, power: number, up: number, spread: number) => {
          for (let i = 0; i < n; i++) {
            const angle = -Math.PI / 2 + up + (Math.random() - 0.5) * spread;
            const v = power * (0.45 + Math.random() * 0.75);
            bits.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, spin: (Math.random() - 0.5) * 14, angle: Math.random() * 6, w: 5 + Math.random() * 5, h: 7 + Math.random() * 7, color: COLORS[(Math.random() * COLORS.length) | 0], life: size === "big" ? 2.6 : 0.8 });
          }
        };
        if (size === "big") {
          burst(70, 0, innerHeight * 0.75, 900, 0.5, 0.9);
          burst(70, innerWidth, innerHeight * 0.75, 900, -0.5, 0.9);
        } else burst(12, at.x, at.y, 260, 0, 2.4);
      }
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    };
    window.addEventListener("pointerdown", follow, true);
    window.addEventListener("celebrate", party);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", follow, true);
      window.removeEventListener("celebrate", party);
    };
  }, [off]);
  return <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-[80] h-full w-full" />;
}
