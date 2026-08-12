"use client";

import type { ExtractionMode } from "@/hooks/usePageText";
import { cn } from "@/lib/utils";

type Props = {
  mode: ExtractionMode;
  onChange: (mode: ExtractionMode) => void;
};

/**
 * Lets the reader choose per-book whether pages are extracted with the
 * free PDF.js/OCR pipeline or sent page-by-page to Gemini's vision input.
 * Gemini extraction usually reads scanned or stylized pages far more
 * accurately, at the cost of one API call per page.
 */
export default function ExtractionModeToggle({ mode, onChange }: Props) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-line bg-white px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-900">
      <span className="text-xs text-ink/50 dark:text-neutral-500">Extraction:</span>
      <div className="flex gap-0.5 rounded bg-paper p-0.5 dark:bg-neutral-800">
        <button
          onClick={() => onChange("standard")}
          title="Free — PDF.js text layer, with OCR fallback for scanned pages"
          className={cn(
            "focus-ring rounded px-2 py-1 text-xs font-medium",
            mode === "standard"
              ? "bg-white text-ink shadow-sm dark:bg-neutral-700 dark:text-neutral-100"
              : "text-ink/50 hover:text-ink dark:text-neutral-400 dark:hover:text-neutral-100"
          )}
        >
          Standard
        </button>
        <button
          onClick={() => onChange("gemini")}
          title="Higher quality — sends each page image to Gemini for transcription (uses your GEMINI_API_KEY)"
          className={cn(
            "focus-ring rounded px-2 py-1 text-xs font-medium",
            mode === "gemini"
              ? "bg-white text-ink shadow-sm dark:bg-neutral-700 dark:text-neutral-100"
              : "text-ink/50 hover:text-ink dark:text-neutral-400 dark:hover:text-neutral-100"
          )}
        >
          Gemini AI
        </button>
      </div>
    </div>
  );
}
