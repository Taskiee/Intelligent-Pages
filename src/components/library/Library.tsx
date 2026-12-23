"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Book, ReadingProgress } from "@/lib/types/database.types";
import { cn } from "@/lib/utils";
import BookCard from "./BookCard";
import { ACCEPT, uploadBook, type UploadStage } from "./uploadBook";

export default function Library({ initialBooks, progressByBook }: { initialBooks: Book[]; progressByBook: Record<string, ReadingProgress> }) {
  const [books, setBooks] = useState(initialBooks);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [stage, setStage] = useState<UploadStage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function add(file: File | undefined) {
    if (!file || stage) return;
    setError(null);
    setStage({ label: "Checking the file", fraction: null });
    try {
      router.push(`/book/${await uploadBook(file, setStage)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The upload failed. Try again.");
      setStage(null);
    }
  }

  async function remove(book: Book) {
    if (!window.confirm(`Delete “${book.title}”? Its file, notes, cards and progress go too. This can't be undone.`)) return;
    setDeletingId(book.id);
    setError(null);
    const supabase = createClient();
    // Row first: if this fails nothing is lost. Notes, pages and cards go with it.
    const { error: failed } = await supabase.from("books").delete().eq("id", book.id);
    if (failed) setError(`“${book.title}” couldn't be deleted: ${failed.message}`);
    else {
      await supabase.storage.from("books").remove([book.storage_path]);
      setBooks((prev) => prev.filter((b) => b.id !== book.id));
    }
    setDeletingId(null);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void add(e.dataTransfer.files[0]);
      }}
    >
      <h1 className="font-serif text-3xl font-semibold">Your library</h1>
      <input ref={input} type="file" accept={ACCEPT} className="hidden" aria-label="Choose a book file" onChange={(e) => (void add(e.target.files?.[0]), (e.target.value = ""))} />
      <div className={cn("mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-dashed p-5 transition-colors", dragging ? "border-accent bg-accent/10" : "border-line")}>
        {stage ? (
          <div className="w-full" role="status">
            <p className="text-sm font-medium">{stage.label}{stage.fraction !== null && ` (${Math.round(stage.fraction * 100)}%)`}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised">
              <div className={cn("h-full bg-accent transition-[width]", stage.fraction === null && "animate-pulse")} style={{ width: `${Math.round((stage.fraction ?? 1) * 100)}%` }} />
            </div>
          </div>
        ) : (
          <>
            <button onClick={() => input.current?.click()} className="btn btn-primary min-h-11 px-4">
              <Upload size={17} /> Upload a book
            </button>
            <p className="text-sm text-muted">Or drop a file here. PDF, DOC, DOCX or EPUB, up to 100 MB.</p>
          </>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}

      {books.length ? (
        <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
          {books.map((b) => (
            <BookCard key={b.id} book={b} progress={progressByBook[b.id]} onDelete={() => remove(b)} isDeleting={deletingId === b.id} />
          ))}
        </ul>
      ) : (
        <p className="mt-10 max-w-prose text-muted">Nothing here yet. Upload a textbook, paper or notes, and you can listen to it while following the original page.</p>
      )}
    </div>
  );
}
