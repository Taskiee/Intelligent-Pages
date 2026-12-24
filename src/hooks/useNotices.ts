"use client";

import { useCallback } from "react";
import { toast } from "@/components/ui/Toasts";
import { useStudyState } from "@/lib/study/store";

export type Notice = { id: string; text: string; at: string; read: boolean };
const NONE: Notice[] = [];

/** Things that finished while you were looking elsewhere. Shown behind the bell. */
export function useNotices() {
  const [notices, setNotices] = useStudyState<Notice[]>("global", "notices", NONE);
  const notify = useCallback((text: string) => {
    toast(text, 8000);
    setNotices((prev) => [{ id: crypto.randomUUID(), text, at: new Date().toISOString(), read: false }, ...prev].slice(0, 20));
  }, [setNotices]);
  const markRead = useCallback(() => setNotices((prev) => (prev.some((n) => !n.read) ? prev.map((n) => ({ ...n, read: true })) : prev)), [setNotices]);
  const clear = useCallback(() => setNotices([]), [setNotices]);
  return { notices, unread: notices.some((n) => !n.read), notify, markRead, clear };
}
