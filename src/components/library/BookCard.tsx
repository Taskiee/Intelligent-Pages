"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";
import { FORMAT_LABELS } from "@/lib/document/model";
import type { Book, ReadingProgress } from "@/lib/types/database.types";

type Props = { book: Book; progress?: ReadingProgress; onDelete: () => void; isDeleting: boolean };

// Cloth-binding colours, picked by title so a book always looks the same.
const CLOTH = ["#2f5d73", "#6b4a63", "#4a6448", "#7a5233", "#3f4f7d", "#7d3f45"];

export default function BookCard({ book, progress, onDelete, isDeleting }: Props) {
  const pct = Math.min(100, progress?.percentage ?? 0);
  const cloth = CLOTH[[...book.title].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % CLOTH.length];
  return (
    <li className="group relative">
      <Link href={`/book/${book.id}`} className="block rounded-r-md rounded-l-sm">
        <div className="relative flex aspect-[3/4] flex-col justify-between overflow-hidden rounded-l-sm rounded-r-md p-4 pl-6 text-white" style={{ background: cloth }}>
          <span className="absolute inset-y-0 left-0 w-2.5 bg-black/20" aria-hidden />
          <span className="line-clamp-5 break-words font-serif text-[15px] font-semibold leading-snug">{book.title}</span>
          <span className="text-xs text-white/80">{FORMAT_LABELS[book.format] ?? "PDF"}</span>
        </div>
        <p className="mt-2.5 truncate text-sm font-medium">{book.title}</p>
        <p className="text-xs text-muted">Page {book.last_page} of {book.page_count}{pct > 0 && `, ${Math.round(pct)}% read`}</p>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
        </div>
      </Link>
      <button onClick={onDelete} disabled={isDeleting} aria-label={`Delete ${book.title}`} title="Delete book" className="btn btn-icon absolute right-2 top-2 border-transparent bg-black/45 text-white hover:bg-black/70 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100">
        <Trash2 size={16} />
      </button>
    </li>
  );
}
