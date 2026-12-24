"use client";

import Link from "next/link";
import { BookOpen, Cloud, CloudOff } from "lucide-react";
import dynamic from "next/dynamic";
import { Page } from "@/components/shell/AppShell";
import BookPicker, { NoBooks, useChosenBook } from "@/components/shell/BookPicker";
import { useNotes } from "@/hooks/useNotes";
import type { Book } from "@/lib/types/database.types";
import { NotesDownloads } from "./NotesPanel";

const NotesEditor = dynamic(() => import("./NotesEditor"), { ssr: false, loading: () => <p className="p-6 text-muted">Opening your notes</p> });

export default function NotesPage({ bookId }: { bookId?: string }) {
  const book = useChosenBook(bookId);
  if (!book) return <Page title="Notes"><NoBooks>Each book has its own notes, so you need a book first.</NoBooks></Page>;
  return <NotesFor key={book.id} book={book} />;
}

function NotesFor({ book }: { book: Book }) {
  const notes = useNotes(book.id, book.user_id);
  const words = notes.html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  const status = notes.status === "saving" ? "Saving" : notes.status === "error" ? "Not saved" : notes.status === "loading" ? "Opening" : notes.status === "unavailable" ? "Not available" : "Saved to your account";
  const Icon = notes.status === "error" || notes.status === "unavailable" ? CloudOff : Cloud;
  return (
    <div className="mx-auto flex h-full min-h-[560px] max-w-[1000px] flex-col px-4 py-6 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BookPicker book={book} path="/notes" />
        <p role="status" className="flex items-center gap-2 text-sm text-muted"><Icon size={17} />{status}{notes.status === "error" && <button className="link" onClick={notes.retrySave}>Save again</button>}</p>
      </div>
      <section className="card mt-5 flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 sm:px-7 sm:pt-6">
          <div className="min-w-0"><h1 className="break-words text-2xl font-semibold tracking-tight">{book.title}</h1><p className="mt-1 text-sm text-muted">{words} {words === 1 ? "word" : "words"}. Saves as you type.</p></div>
          <Link href={`/book/${book.id}`} className="btn"><BookOpen size={16} />Open book</Link>
        </div>
        <div className="mx-3 min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-canvas sm:mx-6">
          {notes.status === "unavailable" ? <div role="alert" className="p-5"><p>Your notes couldn&apos;t be loaded.</p><button className="btn mt-3" onClick={notes.retryLoad}>Try again</button></div>
            : notes.status === "loading" ? <p className="p-6 text-muted">Opening your notes</p>
            : <div className="h-full [&_.ProseMirror]:mx-auto [&_.ProseMirror]:max-w-[42rem] [&_.ProseMirror]:!py-8 [&_.ProseMirror]:font-serif [&_.ProseMirror]:text-[17px]"><NotesEditor html={notes.html} onChange={notes.update} /></div>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 sm:px-7"><NotesDownloads html={notes.html} title={book.title} /></div>
      </section>
    </div>
  );
}
