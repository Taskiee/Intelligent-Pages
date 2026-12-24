"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Book } from "@/lib/types/database.types";
import { useWorkspace } from "./Workspace";

/** The book a study page is about: the one in the address, or the last one opened. */
export function useChosenBook(id: string | undefined): Book | null {
  const { books } = useWorkspace();
  return books.find((b) => b.id === id) ?? books[0] ?? null;
}

export default function BookPicker({ book, path }: { book: Book; path: string }) {
  const { books } = useWorkspace();
  const router = useRouter();
  return (
    <select aria-label="Book" className="field w-full max-w-sm truncate pr-8 sm:w-80" value={book.id} onChange={(e) => router.replace(`${path}?book=${e.target.value}`)}>
      {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
    </select>
  );
}

export function NoBooks({ children }: { children: React.ReactNode }) {
  return (
    <div className="card p-6">
      <p>{children}</p>
      <Link href="/library?upload=1" className="btn btn-primary mt-4">Upload a book</Link>
    </div>
  );
}
