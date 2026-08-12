"use client";

import Link from "next/link";
import type { Book, ReadingProgress } from "@/lib/types/database.types";

type Props = {
  book: Book;
  progress?: ReadingProgress;
  onDelete: () => void;
  isDeleting: boolean;
};

export default function BookCard({ book, progress, onDelete, isDeleting }: Props) {
  const pct = progress?.percentage ?? Math.round((book.last_page / book.page_count) * 100);

  return (
    <div className="group relative">
      <Link
        href={`/book/${book.id}`}
        className="focus-ring flex flex-col overflow-hidden rounded-lg border border-line bg-white transition hover:shadow-md dark:border-neutral-700 dark:bg-neutral-900"
      >
        <div className="flex aspect-[3/4] items-center justify-center bg-gradient-to-br from-accent/10 to-accent2/10 dark:from-accent-dark/10 dark:to-accent2-dark/10">
          <span className="px-4 text-center font-serif text-sm text-ink/50 line-clamp-4 dark:text-neutral-400">{book.title}</span>
        </div>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="line-clamp-2 font-serif text-base text-ink dark:text-neutral-100">{book.title}</h3>
          <p className="text-xs text-ink/50 dark:text-neutral-500">
            Page {book.last_page} of {book.page_count}
          </p>
          <div className="mt-auto h-1.5 w-full overflow-hidden rounded-full bg-line dark:bg-neutral-800">
            <div className="h-full bg-accent transition-all dark:bg-accent-dark" style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
        </div>
      </Link>

      <button
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onDelete();
        }}
        disabled={isDeleting}
        title="Delete book"
        className="focus-ring absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-ink/50 opacity-0 shadow-sm transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 disabled:opacity-100 dark:bg-neutral-900/90 dark:text-neutral-400 dark:hover:bg-red-950 dark:hover:text-red-400"
      >
        {isDeleting ? "…" : "✕"}
      </button>
    </div>
  );
}
