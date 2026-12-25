"use client";

import { useCallback } from "react";
import { useNotices } from "@/hooks/useNotices";
import { useRewards } from "@/hooks/useRewards";
import { useStudyClock } from "@/hooks/useStudyClock";

/** Keeps timers and tasks finishing on time on every screen. */
export default function StudyClock() {
  const { notify, post } = useNotices();
  const { award } = useRewards();
  useStudyClock(notify, post, useCallback((id: string) => award("task", `task:${id}`), [award]));
  return null;
}
