"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { segmentPageText } from "@/lib/utils";

export type ReadAloudSpeed = 0.5 | 1 | 1.25 | 1.5 | 2;
export const READ_ALOUD_SPEEDS: ReadAloudSpeed[] = [0.5, 1, 1.25, 1.5, 2];

export type HighlightRange = { start: number; end: number } | null;

/**
 * Speaks one sentence per SpeechSynthesisUtterance rather than the whole
 * page. The Web Speech API has no seek/scrub control, so per-sentence
 * utterances are what makes reliable rewind, live rate changes, and
 * accurate highlighting possible.
 */
export function useReadAloud(text: string) {
  // Same segmentation the text panel renders from — this is what keeps
  // the spoken sentence index and the highlighted sentence on screen in
  // sync. Previously each side split sentences its own way, which is why
  // highlighting could drift and appear stuck on the wrong line.
  const sentences = useMemo(() => segmentPageText(text).map((s) => s.text), [text]);
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeed] = useState<ReadAloudSpeed>(1);
  const [wordHighlight, setWordHighlight] = useState<HighlightRange>(null);
  const [supportsWordBoundary, setSupportsWordBoundary] = useState<boolean | null>(null);

  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const shouldContinueRef = useRef(false);

  const speakSentence = useCallback(
    (index: number) => {
      if (typeof window === "undefined" || !window.speechSynthesis) return;
      if (index < 0 || index >= sentences.length) {
        setIsPlaying(false);
        setSentenceIndex(0);
        setWordHighlight(null);
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(sentences[index]);
      utterance.rate = speed;
      utteranceRef.current = utterance;

      // Feature-detect boundary support live rather than assuming — Safari
      // and some mobile browsers never fire onboundary events.
      let boundaryFired = false;

      utterance.onboundary = (event) => {
        if (event.name !== "word" && event.name !== undefined) return;
        boundaryFired = true;
        setSupportsWordBoundary(true);
        setWordHighlight({ start: event.charIndex, end: event.charIndex + (event.charLength || 1) });
      };

      utterance.onstart = () => {
        setSentenceIndex(index);
        setIsPlaying(true);
        setIsPaused(false);
      };

      utterance.onend = () => {
        if (!boundaryFired) setSupportsWordBoundary(false);
        setWordHighlight(null);
        if (shouldContinueRef.current) speakSentence(index + 1);
      };

      utterance.onerror = () => {
        setIsPlaying(false);
      };

      window.speechSynthesis.speak(utterance);
    },
    [sentences, speed]
  );

  const play = useCallback(() => {
    shouldContinueRef.current = true;
    speakSentence(sentenceIndex);
  }, [speakSentence, sentenceIndex]);

  const pause = useCallback(() => {
    window.speechSynthesis?.pause();
    setIsPaused(true);
  }, []);

  const resume = useCallback(() => {
    window.speechSynthesis?.resume();
    setIsPaused(false);
  }, []);

  const stop = useCallback(() => {
    shouldContinueRef.current = false;
    window.speechSynthesis?.cancel();
    setIsPlaying(false);
    setIsPaused(false);
    setWordHighlight(null);
  }, []);

  const rewind = useCallback(
    (seconds = 10) => {
      // Approximate ~2.5 words/sec at 1x to decide how many sentences to
      // step back, since there's no true scrub position mid-utterance.
      const wordsPerSecond = 2.5 * speed;
      const approxWords = seconds * wordsPerSecond;
      const currentWords = sentences[sentenceIndex]?.split(/\s+/).length ?? 8;
      const sentencesBack = Math.max(1, Math.round(approxWords / Math.max(currentWords, 1)));
      const target = Math.max(0, sentenceIndex - sentencesBack);
      shouldContinueRef.current = true;
      speakSentence(target);
    },
    [sentenceIndex, sentences, speed, speakSentence]
  );

  const skipForward = useCallback(
    (seconds = 10) => {
      const wordsPerSecond = 2.5 * speed;
      const approxWords = seconds * wordsPerSecond;
      const currentWords = sentences[sentenceIndex]?.split(/\s+/).length ?? 8;
      const sentencesForward = Math.max(1, Math.round(approxWords / Math.max(currentWords, 1)));
      const target = Math.min(sentences.length - 1, sentenceIndex + sentencesForward);
      shouldContinueRef.current = true;
      speakSentence(target);
    },
    [sentenceIndex, sentences, speed, speakSentence]
  );

  // Changing speed mid-speech restarts the current sentence at the new rate
  // — SpeechSynthesisUtterance.rate can't be changed on an in-flight utterance.
  const setSpeedLive = useCallback(
    (next: ReadAloudSpeed) => {
      setSpeed(next);
      if (isPlaying) {
        shouldContinueRef.current = true;
        setTimeout(() => speakSentence(sentenceIndex), 0);
      }
    },
    [isPlaying, sentenceIndex, speakSentence]
  );

  useEffect(() => {
    return () => {
      shouldContinueRef.current = false;
      window.speechSynthesis?.cancel();
    };
  }, []);

  // Reset to the top when the underlying page text changes.
  useEffect(() => {
    stop();
    setSentenceIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return {
    sentences,
    sentenceIndex,
    isPlaying,
    isPaused,
    speed,
    wordHighlight,
    supportsWordBoundary,
    play,
    pause,
    resume,
    stop,
    rewind,
    skipForward,
    setSpeed: setSpeedLive,
  };
}
