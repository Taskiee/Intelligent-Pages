"use client";

import { useEffect, useRef } from "react";

/**
 * Scrolls the narrated element into view inside its own panel. Holds off for a
 * few seconds after the reader scrolls by hand, so it never fights them.
 */
export function useFollow<T extends HTMLElement>(selector: string | null, active: boolean) {
  const ref = useRef<T>(null);
  const touchedAt = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const touched = () => (touchedAt.current = Date.now());
    el.addEventListener("wheel", touched, { passive: true });
    el.addEventListener("touchmove", touched, { passive: true });
    return () => {
      el.removeEventListener("wheel", touched);
      el.removeEventListener("touchmove", touched);
    };
  }, []);

  useEffect(() => {
    const box = ref.current;
    if (!box || !selector || !active || Date.now() - touchedAt.current < 5000) return;
    const target = box.querySelector(selector);
    if (!target) return;
    const t = target.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (t.top >= b.top + b.height * 0.08 && t.bottom <= b.bottom - b.height * 0.2) return;
    const top = box.scrollTop + t.top - b.top - (t.height > b.height * 0.6 ? 16 : b.height * 0.3);
    box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [selector, active]);

  return ref;
}
