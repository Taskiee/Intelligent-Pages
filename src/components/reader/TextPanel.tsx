"use client";

import { useMemo, useRef, useState } from "react";
import type { PageTextState } from "@/hooks/usePageText";
import type { HighlightRange } from "@/hooks/useReadAloud";
import { segmentPageText } from "@/lib/utils";

type Props = {
  pageState: PageTextState;
  activeSentenceIndex: number;
  isSpeaking: boolean;
  wordHighlight: HighlightRange;
  supportsWordBoundary: boolean | null;
  notesModeActive: boolean;
  highlightColor: string;
  onSentencesSelected: (paragraphs: string[]) => void;
};

/**
 * Renders extracted page text as paragraphs of individually-addressable
 * sentence spans, so read-aloud can highlight the active word (or, for
 * browsers that don't fire Web Speech boundary events, the active
 * sentence) and Notes Mode can click-drag a contiguous range.
 *
 * Segmentation comes from the same segmentPageText() the read-aloud hook
 * uses — splitting the text two different ways here vs. there was the
 * root cause of highlighting drifting or sticking on the wrong sentence.
 */
export default function TextPanel({
  pageState,
  activeSentenceIndex,
  isSpeaking,
  wordHighlight,
  supportsWordBoundary,
  notesModeActive,
  highlightColor,
  onSentencesSelected,
}: Props) {
  const flatSentences = useMemo(() => segmentPageText(pageState.text ?? ""), [pageState.text]);
  const paragraphCount = flatSentences.length ? flatSentences[flatSentences.length - 1].paragraphIndex + 1 : 0;

  const dragStart = useRef<number | null>(null);
  const [dragEnd, setDragEnd] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  function handleMouseDown(flatIdx: number) {
    if (!notesModeActive) return;
    dragStart.current = flatIdx;
    setDragEnd(flatIdx);
    setIsDragging(true);
  }
  function handleMouseEnter(flatIdx: number) {
    if (!notesModeActive || !isDragging) return;
    setDragEnd(flatIdx);
  }
  function handleMouseUp() {
    if (!notesModeActive || dragStart.current === null || dragEnd === null) {
      setIsDragging(false);
      return;
    }
    const lo = Math.min(dragStart.current, dragEnd);
    const hi = Math.max(dragStart.current, dragEnd);
    const selected = flatSentences.slice(lo, hi + 1);

    // Group by paragraph to preserve paragraph breaks in the capture.
    const grouped: string[] = [];
    let currentPara = -1;
    let buffer: string[] = [];
    selected.forEach(({ text, paragraphIndex }) => {
      if (paragraphIndex !== currentPara && buffer.length) {
        grouped.push(buffer.join(" "));
        buffer = [];
      }
      currentPara = paragraphIndex;
      buffer.push(text);
    });
    if (buffer.length) grouped.push(buffer.join(" "));

    if (grouped.length) onSentencesSelected(grouped);
    dragStart.current = null;
    setDragEnd(null);
    setIsDragging(false);
  }

  function isInDragRange(flatIdx: number) {
    if (dragStart.current === null || dragEnd === null) return false;
    const lo = Math.min(dragStart.current, dragEnd);
    const hi = Math.max(dragStart.current, dragEnd);
    return flatIdx >= lo && flatIdx <= hi;
  }

  if (pageState.status === "extracting") {
    return (
      <div className="space-y-3 p-6" aria-live="polite">
        <p className="text-sm font-medium text-accent dark:text-accent-dark">Extracting page text…</p>
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-3 animate-pulse rounded bg-line dark:bg-neutral-800" style={{ width: `${90 - i * 6}%` }} />
        ))}
      </div>
    );
  }

  if (pageState.status === "ocr") {
    return (
      <div className="space-y-4 p-6" aria-live="polite">
        <p className="text-sm font-medium text-accent2 dark:text-accent2-dark">
          No selectable text found — running OCR on this page…
        </p>
        <div className="h-2 w-full overflow-hidden rounded-full bg-line dark:bg-neutral-800">
          <div
            className="h-full bg-accent2 transition-all dark:bg-accent2-dark"
            style={{ width: `${Math.round(pageState.ocrProgress * 100)}%` }}
          />
        </div>
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-3 animate-pulse rounded bg-line dark:bg-neutral-800" style={{ width: `${85 - i * 8}%` }} />
        ))}
      </div>
    );
  }

  if (pageState.status === "error") {
    return <div className="p-6 text-sm text-red-600 dark:text-red-400">Couldn&apos;t extract this page: {pageState.error}</div>;
  }

  // Fallback (no Web Speech boundary events, e.g. Safari): tint the whole
  // active sentence, subtly, rather than a solid block — word highlighting
  // is the primary signal and takes over the instant it's available.
  const sentenceFallbackStyle = { backgroundColor: `${highlightColor}55`, borderRadius: 3 };

  let renderIndex = -1;

  return (
    <div
      onMouseUp={handleMouseUp}
      onMouseLeave={() => isDragging && handleMouseUp()}
      className={notesModeActive ? "cursor-text select-none p-6" : "p-6"}
    >
      {pageState.source === "ocr" && (
        <p className="mb-3 inline-block rounded-full bg-accent2/10 px-2.5 py-1 text-xs font-medium text-accent2 dark:bg-accent2-dark/10 dark:text-accent2-dark">
          OCR text — may contain recognition errors
        </p>
      )}
      {pageState.source === "gemini" && (
        <p className="mb-3 inline-block rounded-full bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent dark:bg-accent-dark/10 dark:text-accent-dark">
          AI-extracted text (Gemini)
        </p>
      )}
      {pageState.geminiFallbackReason && (
        <p className="mb-3 rounded-md bg-accent2/10 px-2.5 py-2 text-xs text-accent2 dark:bg-accent2-dark/10 dark:text-accent2-dark">
          {pageState.geminiFallbackReason}
        </p>
      )}
      {Array.from({ length: paragraphCount }).map((_, paragraphIndex) => (
        <p key={paragraphIndex} className="mb-4 font-serif text-[17px] leading-relaxed text-ink dark:text-neutral-100">
          {flatSentences
            .filter((s) => s.paragraphIndex === paragraphIndex)
            .map((sentence) => {
              renderIndex += 1;
              const flatIdx = renderIndex;
              const isActive = isSpeaking && flatIdx === activeSentenceIndex;
              const hasWordHighlight = isActive && wordHighlight && supportsWordBoundary !== false;
              const dragged = isInDragRange(flatIdx);

              return (
                <span
                  key={flatIdx}
                  onMouseDown={() => handleMouseDown(flatIdx)}
                  onMouseEnter={() => handleMouseEnter(flatIdx)}
                  style={
                    dragged
                      ? { backgroundColor: "#3d5a4c33", borderRadius: 3 }
                      : isActive && !hasWordHighlight
                      ? sentenceFallbackStyle
                      : undefined
                  }
                  className={notesModeActive ? "hover:bg-accent/10 dark:hover:bg-accent-dark/10" : undefined}
                >
                  {hasWordHighlight
                    ? renderWithWordHighlight(sentence.text, wordHighlight, highlightColor)
                    : sentence.text}{" "}
                </span>
              );
            })}
        </p>
      ))}
    </div>
  );
}

function renderWithWordHighlight(sentence: string, range: HighlightRange, color: string) {
  if (!range) return sentence;
  const before = sentence.slice(0, range.start);
  const word = sentence.slice(range.start, range.end);
  const after = sentence.slice(range.end);
  return (
    <>
      {before}
      <mark className="rounded px-0.5" style={{ backgroundColor: color }}>
        {word}
      </mark>
      {after}
    </>
  );
}
