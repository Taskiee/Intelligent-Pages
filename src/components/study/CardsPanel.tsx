"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { toast } from "@/components/ui/Toasts";
import { useCards } from "@/hooks/useCards";
import type { BookDocument } from "@/lib/document/book";
import { LIMITS, checkNewCard, quizPageRange, type StudyCard } from "@/lib/study/rules";
import { cn } from "@/lib/utils";
import { askForQuiz, recentPages } from "./recentPages";

export default function CardsPanel({ doc, pageNumber, onGo }: { doc: BookDocument; pageNumber: number; onGo: (page: number) => void }) {
  const { cards, add, remove } = useCards(doc.book.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const range = quizPageRange(pageNumber);

  async function make() {
    const full = checkNewCard(cards);
    if (full) return setError(full);
    setBusy(true);
    setError(null);
    try {
      const recent = await recentPages(doc, pageNumber);
      const data = await askForQuiz({ bookId: doc.book.id, currentPage: pageNumber, pages: recent.pages, mode: "concepts" });
      add({ kind: "concepts", title: data.concepts.title, ...data.range, points: data.concepts.points });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The card couldn't be made. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function save(kind: "docx" | "pdf") {
    try {
      const { exportCardsToDocx, exportCardsToPdf } = await import("@/lib/export/cards");
      await (kind === "docx" ? exportCardsToDocx : exportCardsToPdf)(cards, doc.book.title);
    } catch {
      toast("The download couldn't be made. Try again.");
    }
  }

  return (
    <div className="p-4">
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={make} disabled={busy}>{busy ? "Finding key concepts" : `Key concepts from ${range.from === range.to ? `page ${range.from}` : `pages ${range.from} to ${range.to}`}`}</button>
        {cards.length > 0 && (
          <>
            <button className="btn" onClick={() => save("docx")}><Download size={15} />DOCX</button>
            <button className="btn" onClick={() => save("pdf")}><Download size={15} />PDF</button>
          </>
        )}
      </div>
      <p role={error ? "alert" : undefined} className={cn("mt-2 text-sm", error ? "text-danger" : "text-muted")}>{error ?? `${cards.length} of ${LIMITS.cards} cards.${cards.length ? "" : " Questions you miss in a quiz are saved here too."}`}</p>
      <ul className="mt-4 space-y-4">
        {cards.map((c) => <Card key={c.id} card={c} onDelete={() => remove(c.id)} onGo={onGo} />)}
      </ul>
    </div>
  );
}

function Card({ card, onDelete, onGo }: { card: StudyCard; onDelete: () => void; onGo: (page: number) => void }) {
  const [shown, setShown] = useState<Record<number, boolean>>({});
  return (
    <li className={cn("rounded-md border border-line border-l-4 bg-raised p-4", card.kind === "missed" ? "border-l-danger" : "border-l-accent")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-serif text-lg font-semibold leading-snug">{card.title}</h3>
          <button className="text-sm text-muted hover:text-ink hover:underline" onClick={() => onGo(card.from)}>{card.kind === "missed" ? "Questions to review" : "Key concepts"}, {card.from === card.to ? `page ${card.from}` : `pages ${card.from} to ${card.to}`}</button>
        </div>
        <button className="btn btn-quiet btn-icon -mr-2 -mt-2" onClick={onDelete} aria-label={`Delete card ${card.title}`}><Trash2 size={16} /></button>
      </div>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-snug">
        {card.points.map((p, i) => (
          <li key={i}>
            {p.text}
            {p.answer && (shown[i] ? <p className="mt-1 font-medium text-good">{p.answer}</p> : <button className="ml-2 text-sm font-medium text-accent hover:underline" onClick={() => setShown({ ...shown, [i]: true })}>Show answer</button>)}
          </li>
        ))}
      </ul>
    </li>
  );
}
