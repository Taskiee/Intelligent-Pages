"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Props = {
  label: string;
  icon: React.ReactNode;
  buttonClass?: string;
  panelClass?: string;
  onOpen?: () => void;
  children: (close: () => void) => React.ReactNode;
};

/** A button that opens a small panel. Closes on Escape, on a click elsewhere, or when `close` is called. */
export default function Menu({ label, icon, buttonClass, panelClass, onOpen, children }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-label={label} title={label} aria-expanded={open} aria-haspopup="menu" onClick={() => (!open && onOpen?.(), setOpen(!open))} className={buttonClass ?? "btn btn-quiet btn-icon"}>{icon}</button>
      {open && <div className={cn("absolute right-0 z-50 min-w-48 rounded-lg border border-line bg-panel p-1.5 shadow-2xl", panelClass ?? "top-11")}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function MenuItem({ onClick, danger, children }: { onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm hover:bg-raised", danger && "text-danger")}>{children}</button>;
}
