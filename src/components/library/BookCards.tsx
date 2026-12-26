"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CalendarPlus, CircleHelp, Ellipsis, Focus, FolderPlus, Heart, NotebookPen, Pencil, Share2, Trash2 } from "lucide-react";
import { useWorkspace } from "@/components/shell/Workspace";
import Dialog from "@/components/ui/Dialog";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { FORMAT_LABELS } from "@/lib/document/model";
import { percentRead } from "@/lib/progress";
import type { Book } from "@/lib/types/database.types";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/when";
import ShareDialog from "@/components/share/ShareDialog";
import { AddToDialog } from "./CollectionDialogs";
import Cover from "./Cover";

const pages = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

/** Large card for picking up where you left off. */
export function ContinueCard({ book }: { book: Book }) {
  const { openedAt } = useWorkspace();
  const pct = percentRead(book.last_page, book.page_count);
  return (
    <article className="card lift flex items-start gap-5 p-5">
      <Cover book={book} className="h-[150px] w-[106px] shrink-0 rounded-md" />
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 title={book.title} className="line-clamp-2 break-words text-[17px] font-semibold leading-snug">{book.title}</h3>
        <p className="mt-1.5 text-sm tabular-nums text-muted">Page {book.last_page} of {book.page_count}</p>
        <div className="mt-3 flex flex-wrap justify-between gap-x-3 text-xs text-muted"><span>{pct}% read</span><span>Opened {ago(openedAt(book))}</span></div>
        <div role="progressbar" aria-label={`${pct}% read`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="mt-1.5 h-1.5 shrink-0 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></div>
        <Link href={`/book/${book.id}`} aria-label={`Continue ${book.title}`} className="btn mt-4 self-start border-transparent bg-raised hover:bg-line">Continue</Link>
      </div>
    </article>
  );
}

export function BookCard({ book }: { book: Book }) {
  const { openedAt, isFavorite, toggleFavorite, rename, remove } = useWorkspace();
  const router = useRouter();
  const [dialog, setDialog] = useState<"rename" | "delete" | "collect" | "share" | null>(null);
  const [title, setTitle] = useState(book.title);
  const [busy, setBusy] = useState(false);
  const favorite = isFavorite(book.id);
  const round = "flex h-9 w-9 items-center justify-center rounded-full bg-neutral-900/85 text-white hover:bg-neutral-900";
  return (
    <li className="card lift relative min-w-0 p-2.5 focus-within:z-10 sm:p-3.5">
      <Link href={`/book/${book.id}`} className="block rounded-md">
        <Cover book={book} wide className="aspect-[16/10] w-full rounded-md" />
        <h3 title={book.title} className="mt-3 line-clamp-2 min-h-[2.75em] break-words text-[15px] font-semibold leading-snug sm:text-base">{book.title}</h3>
        <p className="mt-1.5 text-sm text-muted">{FORMAT_LABELS[book.format] ?? "PDF"}, {pages(book.page_count)}</p>
        <p className="mt-1 truncate pr-9 text-sm text-muted">Opened {ago(openedAt(book))}</p>
      </Link>
      <button onClick={() => toggleFavorite(book.id)} aria-pressed={favorite} aria-label={favorite ? `Remove ${book.title} from favorites` : `Add ${book.title} to favorites`} className={cn(round, "absolute right-4 top-4 sm:right-5 sm:top-5")}>
        <Heart size={18} fill={favorite ? "currentColor" : "none"} />
      </button>
      <div className="absolute bottom-2 right-1.5 sm:bottom-3 sm:right-2.5">
        <Menu label={`More for ${book.title}`} icon={<Ellipsis size={18} />} panelClass="bottom-11">
          {(close) => (
            <>
              <MenuItem onClick={() => router.push(`/book/${book.id}?focus=1`)}><Focus size={16} />Read in focus mode</MenuItem>
              <MenuItem onClick={() => router.push(`/notes?book=${book.id}`)}><NotebookPen size={16} />Notes</MenuItem>
              <MenuItem onClick={() => router.push(`/planner?plan=${book.id}`)}><CalendarPlus size={16} />Plan reading time</MenuItem>
              <MenuItem onClick={() => (close(), setDialog("collect"))}><FolderPlus size={16} />Add to collection</MenuItem>
              <MenuItem onClick={() => (close(), setDialog("share"))}><Share2 size={16} />Share</MenuItem>
              <MenuItem onClick={() => router.push(`/quiz?book=${book.id}`)}><CircleHelp size={16} />Quiz</MenuItem>
              <MenuItem onClick={() => (close(), setTitle(book.title), setDialog("rename"))}><Pencil size={16} />Rename</MenuItem>
              <MenuItem danger onClick={() => (close(), setDialog("delete"))}><Trash2 size={16} />Delete</MenuItem>
            </>
          )}
        </Menu>
      </div>
      {dialog === "share" && <ShareBook book={book} onClose={() => setDialog(null)} />}
      {dialog === "collect" && <AddToDialog kind="books" item={book.id} title={book.title} onClose={() => setDialog(null)} />}
      {dialog === "rename" && (
        <Dialog title="Rename book" onClose={() => setDialog(null)}>
          <form onSubmit={async (e) => (e.preventDefault(), await rename(book, title), setDialog(null))}>
            <input autoFocus aria-label="Book title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className="field w-full" />
            <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn btn-quiet" onClick={() => setDialog(null)}>Cancel</button><button className="btn btn-primary" disabled={!title.trim()}>Rename</button></div>
          </form>
        </Dialog>
      )}
      {dialog === "delete" && (
        <Dialog title="Delete this book?" description={`“${book.title}”, with its notes, cards, quiz and progress. This can't be undone.`} onClose={() => setDialog(null)}>
          <div className="flex justify-end gap-2">
            <button className="btn btn-quiet" onClick={() => setDialog(null)}>Cancel</button>
            <button className="btn border-transparent bg-danger text-canvas hover:bg-danger/85" disabled={busy} onClick={async () => (setBusy(true), await remove(book), setBusy(false), setDialog(null))}>{busy ? "Deleting" : "Delete book"}</button>
          </div>
        </Dialog>
      )}
    </li>
  );
}

function ShareBook({ book, onClose }: { book: Book; onClose: () => void }) {
  const [item] = useState(() => ({ kind: "book" as const, title: book.title, book }));
  return <ShareDialog item={item} onClose={onClose} />;
}

export function BookGrid({ books }: { books: Book[] }) {
  return <ul className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] sm:gap-5 lg:grid-cols-[repeat(auto-fill,minmax(210px,1fr))]">{books.map((b) => <BookCard key={b.id} book={b} />)}</ul>;
}
