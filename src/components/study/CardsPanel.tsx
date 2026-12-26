"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { toast } from "@/components/ui/Toasts";
import { useCards } from "@/hooks/useCards";
import { useOldMisses, useReview } from "@/hooks/useReview";
import { useStudyReady } from "@/lib/study/store";
import type { GetDoc } from "@/hooks/useLazyDoc";
import type { Book } from "@/lib/types/database.types";
import { checkNewCard, quizPageRange, type StudyCard } from "@/lib/study/rules";
import { cn } from "@/lib/utils";
import { pageSpan } from "@/lib/when";
import { askForQuiz, recentPages } from "./recentPages";

type Props = { book: Book; getDoc: GetDoc; pageNumber: number; onGo: (page: number) => void; wide?: boolean };

export default function CardsPanel({ book, getDoc, pageNumber, onGo, wide }: Props) {
  const { cards, add, remove } = useCards(book.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const range = quizPageRange(pageNumber);
  const { forget } = useReview();
  useOldMisses(book.id, book.title, cards, useStudyReady(book.id, "cards"));
  const drop = (c: StudyCard) => {
    remove(c.id);
    forget(book.id, c.points.map((p) => p.text));
  };

  async function make() {
    const full = checkNewCard(cards);
    if (full) return setError(full);
    setBusy(true);
    setError(null);
    try {
      const recent = await recentPages(await getDoc(), pageNumber);
      const data = await askForQuiz({ bookId: book.id, currentPage: pageNumber, pages: recent.pages, mode: "concepts" });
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
      await (kind === "docx" ? exportCardsToDocx : exportCardsToPdf)(cards, book.title);
    } catch (err) {
      toast(err instanceof Error && /Choose Word/.test(err.message) ? err.message : "The download couldn't be made. Try again.");
    }
  }

  return (
    <div className={wide ? "" : "p-4"}>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={make} disabled={busy}>{busy ? "Finding key concepts" : `Key concepts from ${pageSpan(range)}`}</button>
        {cards.length > 0 && (
          <>
            <button className="btn" onClick={() => save("docx")}><Download size={15} />DOCX</button>
            <button className="btn" onClick={() => save("pdf")}><Download size={15} />PDF</button>
          </>
        )}
      </div>
      <p role={error ? "alert" : undefined} className={cn("mt-2 text-sm", error ? "text-danger" : "text-muted")}>{error ?? cards.length ? `${cards.length} ${cards.length === 1 ? "card" : "cards"}.` : "No cards yet. Questions you miss in a quiz are saved here too."}</p>
      <ul className={cn("mt-5 grid grid-cols-1 items-start gap-5", wide && "md:grid-cols-2")}>
        {cards.map((c) => <Card key={c.id} card={c} onDelete={() => drop(c)} onGo={onGo} />)}
      </ul>
    </div>
  );
}

function Card({ card, onDelete, onGo }: { card: StudyCard; onDelete: () => void; onGo: (page: number) => void }) {
  const [shown, setShown] = useState<Record<number, boolean>>({});
  return (
    <li className={cn("rounded-lg border border-line border-l-4 bg-panel p-5", card.kind === "missed" ? "border-l-danger" : "border-l-accent")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold leading-snug">{card.title}</h3>
          <button className="text-sm text-muted hover:text-ink hover:underline" onClick={() => onGo(card.from)}>{card.kind === "missed" ? "Questions to review" : "Key concepts"}, {pageSpan(card)}</button>
        </div>
        <button className="btn btn-quiet btn-icon -mr-2 -mt-2" onClick={onDelete} aria-label={`Delete card ${card.title}`}><Trash2 size={16} /></button>
      </div>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-snug">
        {card.points.map((p, i) => (
          <li key={i} className="break-words">
            {p.text}
            {p.answer && (shown[i] ? <p className="mt-1 font-medium text-good">{p.answer}</p> : <button className="ml-2 text-sm link" onClick={() => setShown({ ...shown, [i]: true })}>Show answer</button>)}
          </li>
        ))}
      </ul>
    </li>
  );
}
