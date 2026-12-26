"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookOpen, ChevronLeft, Cloud, CloudOff, FolderPlus, MonitorPlay, Share2 } from "lucide-react";
import dynamic from "next/dynamic";
import { AddToDialog } from "@/components/library/CollectionDialogs";
import ShareDialog from "@/components/share/ShareDialog";
import { Page } from "@/components/shell/AppShell";
import BookPicker from "@/components/shell/BookPicker";
import { useWorkspace } from "@/components/shell/Workspace";
import { useFreeNote } from "@/hooks/useNoteList";
import { useNotes, type Notes } from "@/hooks/useNotes";
import { noteText, wordCount, words } from "@/lib/notes";
import { noteVideo } from "@/lib/stamps";
import type { ShareItem } from "@/lib/share/files";
import type { Book } from "@/lib/types/database.types";
import NotesHome from "./NotesHome";
import { NotesDownloads } from "./NotesPanel";

const NotesEditor = dynamic(() => import("./NotesEditor"), { ssr: false, loading: () => <p className="p-6 text-muted">Opening your notes</p> });

/** All notes as cards, or one of them open. */
export default function NotesPage({ bookId, noteId, groupId }: { bookId?: string; noteId?: string; groupId?: string }) {
  const { books } = useWorkspace();
  const book = books.find((b) => b.id === bookId);
  if (noteId) return <FreeNotePage key={noteId} id={noteId} />;
  if (book) return <BookNotes key={book.id} book={book} />;
  return <NotesHome groupId={groupId} />;
}

function BookNotes({ book }: { book: Book }) {
  const notes = useNotes(book.id, book.user_id);
  return <NoteSheet notes={notes} title={book.title} item={`book:${book.id}`} picker={<BookPicker book={book} path="/notes" />} heading={<h1 className="break-words text-2xl font-semibold tracking-tight">{book.title}</h1>} action={<Link href={`/book/${book.id}`} className="btn"><BookOpen size={16} />Open book</Link>} />;
}

function FreeNotePage({ id }: { id: string }) {
  const { note, missing, notes, rename } = useFreeNote(id);
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [note?.title]);
  if (missing) return <Page title="This note is gone"><p className="text-muted">It was deleted.</p><Link href="/notes" className="btn mt-4">See all notes</Link></Page>;
  const title = note?.title ?? "";
  return (
    <NoteSheet
      notes={notes} title={title} item={`note:${id}`}
      action={noteVideo(id) ? <a href={`/study?v=${noteVideo(id)}`} className="btn"><MonitorPlay size={16} />Open video</a> : undefined}
      heading={<input aria-label="Note name" value={draft ?? title} maxLength={120} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== null && (rename(draft), setDraft(null))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="-mx-2 w-[calc(100%+1rem)] rounded-md bg-transparent px-2 text-2xl font-semibold tracking-tight hover:bg-raised/60" />}
    />
  );
}

type SheetProps = { notes: Pick<Notes, "html" | "status" | "update" | "retryLoad" | "retrySave">; title: string; item: string; heading: React.ReactNode; picker?: React.ReactNode; action?: React.ReactNode };
function NoteSheet({ notes, title, item, heading, picker, action }: SheetProps) {
  const [grouping, setGrouping] = useState(false);
  const [sharing, setSharing] = useState<ShareItem | null>(null);
  const status = { saving: "Saving", error: "Not saved to your account", loading: "Opening", unavailable: "Not available", idle: "Saved to your account", saved: "Saved to your account" }[notes.status];
  const Icon = notes.status === "error" || notes.status === "unavailable" ? CloudOff : Cloud;
  return (
    <div className="flex h-full min-h-[560px] flex-col px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2"><Link href="/notes" className="btn btn-quiet -ml-2 pl-2"><ChevronLeft size={18} />All notes</Link>{picker}</div>
        <p role="status" className="flex items-center gap-2 text-sm text-muted"><Icon size={17} />{status}{notes.status === "error" && <button className="link" onClick={notes.retrySave}>Save again</button>}</p>
      </div>
      <section className="card mt-4 flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 sm:px-7 sm:pt-6">
          <div className="min-w-0 flex-1 basis-60">{heading}<p className="mt-1 text-sm text-muted">{words(wordCount(noteText(notes.html)))}. Saves as you type.</p></div>
          <div className="flex flex-wrap gap-2"><button className="btn" onClick={() => setGrouping(true)}><FolderPlus size={16} />Add to group</button><button className="btn" disabled={notes.status === "loading" || notes.status === "unavailable"} onClick={async () => {
            // What was just typed goes in too.
            if (notes.status === "saving" || notes.status === "error") await notes.retrySave();
            setSharing({ kind: "note", title, ...(item.startsWith("book:") ? { bookId: item.slice(5) } : { noteId: item.slice(5) }) });
          }}><Share2 size={16} />Share</button>{action}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden border-y border-line bg-canvas">
          {notes.status === "unavailable" ? <div role="alert" className="p-5"><p>Your notes couldn&apos;t be loaded.</p><button className="btn mt-3" onClick={notes.retryLoad}>Try again</button></div>
            : notes.status === "loading" ? <p className="p-6 text-muted">Opening your notes</p>
            : <div className="h-full [&_.ProseMirror]:!px-5 [&_.ProseMirror]:!py-6 sm:[&_.ProseMirror]:!px-8 [&_.ProseMirror]:font-serif [&_.ProseMirror]:text-[17px]"><NotesEditor html={notes.html} onChange={notes.update} /></div>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 sm:px-7"><NotesDownloads html={notes.html} title={title} /></div>
      </section>
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
      {grouping && <AddToDialog kind="notes" item={item} title={title} onClose={() => setGrouping(false)} />}
    </div>
  );
}
