"use client";

import { useCallback } from "react";
import { useStudyState } from "@/lib/study/store";

export type Look = {
  /** A background from the list, "photo" for the reader's own, or "plain". */
  background: string;
  /** How much of the page colour lies over it, in percent. */
  dim: number;
  accent: string;
  /** No confetti or rising points. */
  calm?: boolean;
};
const DEFAULT: Look = { background: "plain", dim: 60, accent: "plain" };
export const LEAST_DIM = 45;

export function useLook() {
  const [look, setLook] = useStudyState<Look>("global", "look", DEFAULT);
  const change = useCallback((patch: Partial<Look>) => setLook((prev) => ({ ...prev, ...patch })), [setLook]);
  return { look, change };
}
export const usePhoto = () => useStudyState<string | null>("global", "backgroundPhoto", null);
