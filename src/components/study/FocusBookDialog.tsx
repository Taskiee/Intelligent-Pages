"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Search } from "lucide-react";
import Cover from "@/components/library/Cover";
import { useWorkspace } from "@/components/shell/Workspace";
import Dialog from "@/components/ui/Dialog";

/** Asks which book to read, then opens it straight in focus mode. */
export default function FocusBookDialog({ onClose }: { onClose: () => void }) {
  const { books } = useWorkspace();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [opening, startOpening] = useTransition();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = books.filter((b) => words.every((w) => b.title.toLowerCase().includes(w)));
  const open = (id: string) => startOpening(() => router.push(`/book/${id}?focus=1`));

  return (
    <Dialog title="Which book do you want to read?" description="It opens in focus mode at the page you left." onClose={onClose}>
      <form onSubmit={(e) => (e.preventDefault(), found[0] && !opening && open(found[0].id))}>
        <label className="relative block">
          <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input autoFocus type="search" aria-label="Book name" placeholder="Type a book name" className="field w-full !pl-10" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </form>
      <ul aria-label="Books" className="-mx-2 mt-3 max-h-[min(380px,50vh)] overflow-y-auto p-1">
        {found.map((b) => (
          <li key={b.id}>
            <button disabled={opening} onClick={() => open(b.id)} className="flex w-full items-center gap-4 rounded-lg p-2 text-left hover:bg-raised disabled:opacity-60">
              {b.thumbnail_url ? <Cover book={b} className="h-14 w-10 shrink-0 rounded" /> : <span className="flex h-14 w-10 shrink-0 items-center justify-center rounded bg-raised text-muted"><BookOpen size={17} /></span>}
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 break-words font-medium">{b.title}</span>
                <span className="mt-0.5 block text-sm text-muted">Page {b.last_page} of {b.page_count}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!found.length && <p className="py-3 text-muted">No book matches &ldquo;{query.trim()}&rdquo;.</p>}
      <div className="mt-4 flex items-center justify-between gap-3">
        <p role="status" className="text-sm text-muted">{opening && "Opening your book"}</p>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  );
}
