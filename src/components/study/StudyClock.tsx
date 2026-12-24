"use client";

import { useNotices } from "@/hooks/useNotices";
import { useStudyClock } from "@/hooks/useStudyClock";

/** Keeps timers and tasks finishing on time on every screen. */
export default function StudyClock() {
  useStudyClock(useNotices().notify);
  return null;
}
