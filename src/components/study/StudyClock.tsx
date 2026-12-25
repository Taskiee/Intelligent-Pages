"use client";

import { useNotices } from "@/hooks/useNotices";
import { useStudyClock } from "@/hooks/useStudyClock";

/** Keeps timers and tasks finishing on time on every screen. */
export default function StudyClock() {
  const { notify, post } = useNotices();
  useStudyClock(notify, post);
  return null;
}
