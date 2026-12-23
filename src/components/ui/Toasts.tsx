"use client";

import { useSyncExternalStore } from "react";

type Toast = { id: number; text: string };
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string, ms = 4500) {
  const id = nextId++;
  toasts = [...toasts.slice(-2), { id, text }];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, ms);
}

const EMPTY: Toast[] = [];
export default function Toasts() {
  const items = useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => toasts, () => EMPTY);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-16 z-[70] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <p key={t.id} className="rounded-md border border-line bg-raised px-4 py-2.5 text-sm font-medium text-ink shadow-lg">{t.text}</p>
      ))}
    </div>
  );
}
