"use client";

import { useState } from "react";

export type ChatMessage = { role: "user" | "assistant"; content: string };

type Props = {
  bookId: string;
  pageNumber: number;
  pageText: string;
  lastCapturedSelection: string | null;
  /** When true, skips its own border/header — the parent (FloatingAssistant) already provides that chrome. */
  embedded?: boolean;
};

export default function AiChatPanel({ bookId, pageNumber, pageText, lastCapturedSelection, embedded }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [notConfigured, setNotConfigured] = useState(false);

  async function send() {
    const text = input.trim();
    if (!text || isSending) return;
    setIsSending(true);
    setInput("");
    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);

    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId,
          pageNumber,
          pageText,
          message: text,
          recentHistory: nextMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      setNotConfigured(data.configured === false);
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply ?? data.error ?? "Something went wrong." }]);
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", content: "Request failed — please try again." }]);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div
      className={
        embedded
          ? "flex h-full flex-col overflow-hidden"
          : "flex h-full flex-col overflow-hidden rounded-lg border border-line bg-white dark:border-neutral-700 dark:bg-neutral-900"
      }
    >
      {!embedded && (
        <div className="border-b border-line bg-paper px-3 py-2 text-sm font-medium text-ink dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100">
          Ask about this page
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {!messages.length && (
          <p className="text-sm text-ink/40 dark:text-neutral-500">
            Ask a question about page {pageNumber}. Only this page&apos;s text and recent history are sent.
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-right" : "text-left"}>
            <span
              className={
                m.role === "user"
                  ? "inline-block max-w-[85%] rounded-lg bg-accent px-3 py-2 text-sm text-white dark:bg-accent-dark"
                  : "inline-block max-w-[85%] rounded-lg bg-paper px-3 py-2 text-sm text-ink dark:bg-neutral-800 dark:text-neutral-100"
              }
            >
              {m.content}
            </span>
          </div>
        ))}
        {notConfigured && (
          <p className="rounded-md bg-accent2/10 px-3 py-2 text-xs text-accent2 dark:bg-accent2-dark/10 dark:text-accent2-dark">
            Add GEMINI_API_KEY to enable real answers — see .env.example.
          </p>
        )}
      </div>

      <div className="border-t border-line p-2 dark:border-neutral-700">
        {lastCapturedSelection && (
          <button
            onClick={() => setInput((prev) => (prev ? `${prev}\n\n${lastCapturedSelection}` : lastCapturedSelection))}
            className="focus-ring mb-2 rounded-md border border-line px-2 py-1 text-xs text-ink/60 hover:bg-paper dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            Insert last captured selection
          </button>
        )}
        <div className="flex gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            placeholder="Ask a question…"
            className="focus-ring flex-1 resize-none rounded-md border border-line bg-white px-2.5 py-1.5 text-sm text-ink outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
          />
          <button
            onClick={send}
            disabled={isSending || !input.trim()}
            className="focus-ring self-end rounded-md bg-accent px-3 py-1.5 text-sm text-white hover:bg-accent/90 disabled:opacity-50 dark:bg-accent-dark dark:hover:bg-accent-dark/90"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
