"use client";

import { useCallback } from "react";
import { toast } from "@/components/ui/Toasts";
import { alertDevice } from "@/lib/alerts";
import { useStudyState } from "@/lib/study/store";
import { addNotices, type Notice } from "@/lib/study/notices";

export type { Notice };
const NONE: Notice[] = [];

/** Reminders, and things that finished while you were looking elsewhere. Shown behind the bell. */
export function useNotices() {
  const [notices, setNotices] = useStudyState<Notice[]>("global", "notices", NONE);
  const post = useCallback((next: Notice[]) => {
    if (!next.length) return;
    const text = next.length === 1 ? [next[0].text, next[0].detail].filter(Boolean).join(". ") : `${next.length} things in your plan need you. Look behind the bell.`;
    toast(text, 8000);
    void alertDevice(next.length === 1 ? next[0].text : "Your plan", next.length === 1 ? next[0].detail ?? "" : `${next.length} things need you.`);
    setNotices((prev) => addNotices(prev, next));
  }, [setNotices]);
  const notify = useCallback((text: string, taskId?: string) => post([{ id: crypto.randomUUID(), text, at: new Date().toISOString(), read: false, taskId }]), [post]);
  const markRead = useCallback(() => setNotices((prev) => (prev.some((n) => !n.read) ? prev.map((n) => ({ ...n, read: true })) : prev)), [setNotices]);
  const setHidden = useCallback((id: string, hidden: boolean) => setNotices((prev) => prev.map((n) => (n.id === id ? { ...n, hidden } : n))), [setNotices]);
  const hideAll = useCallback(() => setNotices((prev) => prev.map((n) => ({ ...n, hidden: true }))), [setNotices]);
  const dropHidden = useCallback(() => setNotices((prev) => prev.filter((n) => !n.hidden)), [setNotices]);
  return { notices, unread: notices.filter((n) => !n.read && !n.hidden).length, post, notify, markRead, setHidden, hideAll, dropHidden };
}
