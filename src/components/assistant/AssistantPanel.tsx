"use client";

import { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import type { BookDocument } from "@/lib/document/book";
import type { OutlineItem } from "@/lib/document/model";
import { passagesFor } from "@/lib/document/search";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Message = { role: "user" | "assistant"; content: string };
export type ExplainRequest = { text: string; id: number };

type Props = { doc: BookDocument | null; outline: OutlineItem[]; onGo: (page: number) => void; bookId: string; pageNumber: number; pageText: string; explain: ExplainRequest | null; onClose: () => void };

/** AI help, always apart from the book's own words and labelled as AI. */
export default function AssistantPanel({ doc, outline, onGo, bookId, pageNumber, pageText, explain, onClose }: Props) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(0);
  const [failed, setFailed] = useState<{ error: string; text: string; mode?: "explain" } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const handled = useRef(0);

  useEffect(() => {
    void createClient().from("ai_messages").select("role, content").eq("book_id", bookId).order("created_at", { ascending: false }).limit(40)
      .then(({ data }) => setMessages((now) => [...(data ?? []).reverse(), ...(now ?? [])]));
  }, [bookId]);
  useEffect(() => void end.current?.scrollIntoView({ block: "end" }), [messages, busy, failed]);

  async function ask(text: string, mode?: "explain") {
    if (!text.trim() || busy) return;
    const history = messages ?? [];
    setFailed(null);
    setBusy(true);
    setMessages([...history, { role: "user", content: mode === "explain" ? `Explain: “${text}”` : text }]);
    try {
      // A short follow-up ("why?") is looked up together with the question before it.
      const before = text.split(/\s+/).length < 6 ? history.filter((m) => m.role === "user").at(-1)?.content ?? "" : "";
      const passages = mode === "explain" || !doc ? [] : await doc.allText(setLooking).then((t) => passagesFor(t.pages.filter((p) => p.page !== pageNumber), `${text} ${before}`), () => []);
      setLooking(0);
      const res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId, pageNumber, pageText, message: text, history: history.slice(-6), mode, passages, pageCount: doc?.pageCount, outline: outline.filter((o) => o.level === 1).slice(0, 60).map((o) => ({ title: o.title, page: o.page })) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No answer came back. Try again.");
      setMessages((prev) => [...(prev ?? []), { role: "assistant", content: data.reply }]);
    } catch (err) {
      setMessages((prev) => (prev ?? []).slice(0, -1));
      setFailed({ error: err instanceof TypeError ? "You seem to be offline. Check your connection and try again." : (err as Error).message, text, mode });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!explain || !messages || busy || handled.current === explain.id) return;
    handled.current = explain.id;
    void ask(explain.text, "explain");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [explain, messages, busy]);

  return (
    <aside role="dialog" aria-label="AI assistant" className="fixed inset-x-3 bottom-3 z-50 flex h-[70dvh] flex-col overflow-hidden rounded-lg border border-line bg-panel shadow-2xl sm:inset-x-auto sm:bottom-36 sm:right-4 sm:h-[min(560px,65dvh)] sm:w-[400px]">
      <div className="flex items-center justify-between border-b border-line bg-raised py-1 pl-3 pr-1">
        <span className="text-sm font-semibold">AI assistant</span>
        <button className="btn btn-quiet btn-icon" onClick={onClose} aria-label="Close assistant"><X size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-[15px] leading-relaxed" aria-live="polite">
        {messages && !messages.length && !busy && !failed && <p className="text-muted">Ask about page {pageNumber} or anything else in the book, such as “Where is this explained?” You can also select a passage and choose Explain. Answers are written by AI, so check the pages they point to.</p>}
        {messages?.map((m, i) => (
          <div key={i} className={cn(m.role === "user" && "ml-8 rounded-md bg-raised px-3 py-2")}>
            {m.role === "assistant" && <p className="mb-0.5 text-xs font-medium text-muted">Written by AI</p>}
            <p className="line-clamp-[40] whitespace-pre-wrap break-words">{m.role === "assistant" ? <WithPages text={m.content} last={doc?.pageCount ?? 0} onGo={onGo} /> : m.content}</p>
          </div>
        ))}
        {busy && <p role="status" className="text-muted">{looking > 0 ? `Looking through the book, page ${looking}` : "Thinking"}</p>}
        {failed && <div role="alert" className="note"><p>{failed.error}</p><button className="btn mt-2" onClick={() => ask(failed.text, failed.mode)}>Try again</button></div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => (e.preventDefault(), void ask(draft), setDraft(""))} className="flex items-end gap-2 border-t border-line p-2">
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), e.currentTarget.form?.requestSubmit())} rows={2} aria-label="Your question" placeholder="Ask about this book" className="field flex-1 resize-none py-2" />
        <button className="btn btn-primary btn-icon" disabled={busy || !draft.trim()} aria-label="Send"><Send size={17} /></button>
      </form>
    </aside>
  );
}

/** Page numbers in an answer open that page. */
function WithPages({ text, last, onGo }: { text: string; last: number; onGo: (page: number) => void }) {
  const link = (n: string, key: number) => (Number(n) >= 1 && Number(n) <= last ? <button key={key} className="link" onClick={() => onGo(Number(n))}>{n}</button> : n);
  return (
    <>
      {text.split(/(\b(?:[Pp]ages?|pp?\.)\s\d+(?:(?:\s?[-–,]\s?|\s(?:and|to|or)\s)\d+)*)/).map((part, i) => (i % 2 ? part.split(/(\d+)/).map((x, k) => (k % 2 ? link(x, i * 100 + k) : x)) : part))}
    </>
  );
}
