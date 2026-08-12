"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Book, ReadingProgress } from "@/lib/types/database.types";
import BookCard from "./BookCard";

type Props = {
  initialBooks: Book[];
  progressByBook: Record<string, ReadingProgress>;
};

export default function LibraryGrid({ initialBooks, progressByBook }: Props) {
  const [books, setBooks] = useState(initialBooks);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(book: Book) {
    const confirmed = window.confirm(`Delete "${book.title}"? This removes the file, notes, and progress. This can't be undone.`);
    if (!confirmed) return;

    setDeletingId(book.id);
    const supabase = createClient();

    // Storage object first, then the row — the row's FK cascades clean up
    // page_text/notes/reading_progress/ai_messages regardless of storage
    // outcome, but removing storage first avoids orphaning a file if the
    // row delete succeeds and this step is skipped.
    await supabase.storage.from("books").remove([book.storage_path]);
    const { error } = await supabase.from("books").delete().eq("id", book.id);

    if (error) {
      window.alert(`Couldn't delete "${book.title}": ${error.message}`);
      setDeletingId(null);
      return;
    }

    setBooks((prev) => prev.filter((b) => b.id !== book.id));
    setDeletingId(null);
  }

  if (!books.length) {
    return (
      <div className="rounded-lg border border-dashed border-line bg-white/50 px-6 py-16 text-center dark:border-neutral-700 dark:bg-neutral-900/50">
        <p className="font-serif text-lg text-ink/70 dark:text-neutral-300">No books yet</p>
        <p className="mt-1 text-sm text-ink/50 dark:text-neutral-500">Upload a PDF to start reading, extracting, and taking notes.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
      {books.map((book) => (
        <BookCard
          key={book.id}
          book={book}
          progress={progressByBook[book.id]}
          onDelete={() => handleDelete(book)}
          isDeleting={deletingId === book.id}
        />
      ))}
    </div>
  );
}
