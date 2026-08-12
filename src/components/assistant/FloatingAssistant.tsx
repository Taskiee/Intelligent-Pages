"use client";

import { useState } from "react";
import AiChatPanel from "./AiChatPanel";
import { cn } from "@/lib/utils";

type Props = {
  bookId: string;
  pageNumber: number;
  pageText: string;
  lastCapturedSelection: string | null;
};

/**
 * A chatbot-style floating bubble rather than a permanent docked column.
 * Docking it in the layout was squeezing the book page and transcript
 * panels below their natural width; as an overlay it costs no layout
 * space, so those two can split the screen 50/50 as intended, and it only
 * takes over the screen when the reader actually opens it.
 */
export default function FloatingAssistant({ bookId, pageNumber, pageText, lastCapturedSelection }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {open && (
        <div className="fixed bottom-24 right-6 z-50 h-[520px] w-[380px] max-w-[calc(100vw-3rem)] overflow-hidden rounded-lg border border-line bg-white shadow-2xl dark:border-neutral-700 dark:bg-neutral-900">
          <div className="flex items-center justify-between border-b border-line bg-paper px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800">
            <span className="text-sm font-medium text-ink dark:text-neutral-100">AI Assistant</span>
            <button
              onClick={() => setOpen(false)}
              className="focus-ring rounded px-1.5 py-0.5 text-xs text-ink/60 hover:bg-white dark:text-neutral-400 dark:hover:bg-neutral-700"
              title="Close"
            >
              ✕
            </button>
          </div>
          <div className="h-[calc(100%-41px)]">
            <AiChatPanel
              bookId={bookId}
              pageNumber={pageNumber}
              pageText={pageText}
              lastCapturedSelection={lastCapturedSelection}
              embedded
            />
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        title={open ? "Close AI Assistant" : "Ask about this page"}
        className={cn(
          "focus-ring fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full text-xl shadow-lg transition",
          open
            ? "bg-ink text-white dark:bg-neutral-100 dark:text-ink"
            : "bg-accent text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90"
        )}
      >
        {open ? "✕" : "💬"}
      </button>
    </>
  );
}
