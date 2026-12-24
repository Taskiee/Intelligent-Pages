"use client";

import { useEffect, useRef } from "react";

/** A modal built on the browser's own dialog, which handles focus and Escape. */
export default function Dialog({ title, description, onClose, children }: { title: string; description?: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => (e.preventDefault(), onClose())}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-[min(620px,calc(100vw-2rem))] rounded-xl border border-line bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/70"
    >
      <div className="p-5 sm:p-6">
        <h2 className="text-xl font-semibold">{title}</h2>
        {description && <p className="mt-1.5 text-muted">{description}</p>}
        <div className="mt-5">{children}</div>
      </div>
    </dialog>
  );
}
