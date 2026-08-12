export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function formatMMSS(totalSeconds: number) {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function parseMMSS(input: string): number | null {
  const match = input.trim().match(/^(\d{1,3}):([0-5]\d)$/);
  if (!match) return null;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

/** Splits paragraph text into sentences for TTS + notes-mode selection. */
export function splitIntoSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const matches = normalized.match(/[^.!?]+[.!?]+(\s+|$)|[^.!?]+$/g);
  return (matches ?? [normalized]).map((s) => s.trim()).filter(Boolean);
}

export type FlatSentence = { text: string; paragraphIndex: number };

/**
 * Single source of truth for turning page text into a flat sentence list.
 * Both the read-aloud hook (for speaking/indexing) and the text panel (for
 * rendering/highlighting) must call this exact function — splitting the
 * same text two different ways was what caused sentence indices to drift
 * out of sync and highlighting to lag or stick on the wrong sentence.
 */
export function segmentPageText(text: string): FlatSentence[] {
  const paragraphs = text ? text.split(/\n\n+/) : [];
  const flat: FlatSentence[] = [];
  paragraphs.forEach((paragraph, paragraphIndex) => {
    splitIntoSentences(paragraph).forEach((sentence) => {
      flat.push({ text: sentence, paragraphIndex });
    });
  });
  return flat;
}
