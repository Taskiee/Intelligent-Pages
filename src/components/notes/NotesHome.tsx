"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Ellipsis, FolderPlus, NotebookPen, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Cover from "@/components/library/Cover";
import { AddToDialog, CollectionDialog, DeleteCollectionDialog } from "@/components/library/CollectionDialogs";
import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import Dialog from "@/components/ui/Dialog";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { useCollections } from "@/hooks/useCollections";
import { useNoteList, type NoteCard } from "@/hooks/useNoteList";
import { matches } from "@/lib/library";
import { words } from "@/lib/notes";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/when";

type List = ReturnType<typeof useNoteList>;

export default function NotesHome({ groupId }: { groupId?: string }) {
  const { books } = useWorkspace();
  const titles = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);
  const list = useNoteList(titles);
  const { collections: groups, toggle } = useCollections("notes");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<"note" | "group" | "edit" | "delete" | null>(null);
  // Fetched now, so a card opens straight into the editor.
  useEffect(() => void import("./NotesEditor"), []);

  const group = groups.find((g) => g.id === groupId);
  const inGroup = group ? list.notes.filter((n) => group.items.includes(n.id)) : list.notes;
  const shown = inGroup.filter((n) => matches(`${n.title} ${n.text}`, query));
  const choices = list.notes.map((n) => ({ id: n.id, title: n.title }));
  const close = () => setDialog(null);
  const chip = (on: boolean) => cn("inline-flex min-h-9 max-w-56 items-center gap-2 rounded-full border px-3.5 text-sm", on ? "border-transparent bg-accent text-on-accent" : "border-line text-muted hover:text-ink");

  return (
    <Page wide title="Notes" intro="Everything you've written, from your books and on its own." action={<button className="btn btn-primary min-h-11" onClick={() => setDialog("note")}><Plus size={18} />New note</button>}>
      <label className="relative block max-w-xl">
        <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input type="search" aria-label="Search your notes" placeholder="Search your notes" value={query} onChange={(e) => setQuery(e.target.value)} className="field min-h-11 w-full !pl-10" />
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Note groups" className="contents">
          <Link href="/notes" scroll={false} aria-current={!group ? "page" : undefined} className={chip(!group)}>All notes</Link>
          {groups.map((g) => <Link key={g.id} href={`/notes?group=${g.id}`} scroll={false} aria-current={group?.id === g.id ? "page" : undefined} className={chip(group?.id === g.id)}><span className="truncate">{g.name}</span><span className="tabular-nums opacity-75">{list.notes.filter((n) => g.items.includes(n.id)).length}</span></Link>)}
        </nav>
        <button className="btn btn-quiet min-h-9" onClick={() => setDialog("group")}><FolderPlus size={16} />New group</button>
        {group && (
          <Menu label={`More for ${group.name}`} icon={<Ellipsis size={18} />}>
            {(shut) => <><MenuItem onClick={() => (shut(), setDialog("edit"))}><Pencil size={16} />Rename or choose notes</MenuItem><MenuItem danger onClick={() => (shut(), setDialog("delete"))}><Trash2 size={16} />Delete group</MenuItem></>}
          </Menu>
        )}
      </div>
      {list.failed && <p role="alert" className="note mt-6">Notes from your books couldn&apos;t be loaded. <button className="link" onClick={list.refresh}>Try again</button></p>}
      <div className="mt-6">
        {shown.length ? <ul className="grid grid-cols-1 gap-5 min-[560px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{shown.map((n) => <Card key={n.id} note={n} list={list} />)}</ul>
          : list.loading ? <p className="text-muted">Opening your notes</p>
          : query.trim() ? <p className="text-muted">No note matches “{query.trim()}”.</p>
          : group ? <p className="text-muted">This group is empty. <button className="link" onClick={() => setDialog("edit")}>Choose notes for it</button></p>
          : !list.failed && <button onClick={() => setDialog("note")} className="card flex w-full flex-col items-center px-6 py-16 text-center hover:bg-raised/40"><NotebookPen size={28} strokeWidth={1.6} /><span className="mt-3 font-medium">Write your first note</span><span className="mt-1 max-w-sm text-sm text-muted">Notes you take while reading a book show up here too.</span></button>}
      </div>
      {dialog === "note" && <NewNote onClose={close} onCreate={(title) => {
        const id = list.create(title);
        if (group) toggle(group.id, `note:${id}`);
        router.push(`/notes?note=${id}`);
      }} />}
      {dialog === "group" && <CollectionDialog kind="notes" choices={choices} onClose={close} onSaved={(id) => router.push(`/notes?group=${id}`)} />}
      {dialog === "edit" && group && <CollectionDialog kind="notes" collection={group} choices={choices} onClose={close} />}
      {dialog === "delete" && group && <DeleteCollectionDialog kind="notes" collection={group} onClose={close} onDeleted={() => router.push("/notes")} />}
    </Page>
  );
}

function Card({ note, list }: { note: NoteCard; list: List }) {
  const { books } = useWorkspace();
  const book = books.find((b) => b.id === note.bookId);
  const [dialog, setDialog] = useState<"rename" | "delete" | "group" | null>(null);
  const [title, setTitle] = useState(note.title);
  return (
    <li className="card lift relative focus-within:z-10 flex h-[238px] flex-col hover:border-muted/60">
      <Link href={note.href} className="flex min-h-0 flex-1 flex-col rounded-xl p-5">
        <span className="flex items-start gap-3">
          {book && <Cover book={book} className="h-11 w-8 shrink-0 rounded-sm [&>span]:hidden" />}
          <span className="min-w-0"><h2 title={note.title} className="line-clamp-2 break-words font-semibold leading-snug">{note.title}</h2></span>
        </span>
        <p className="mt-3 line-clamp-4 flex-1 break-words font-serif text-[15px] leading-relaxed text-muted">{note.text.slice(0, 320) || "Nothing written yet."}</p>
        <p className="mt-3 pr-10 text-sm text-muted">{words(note.words)}, edited {ago(note.updatedAt)}</p>
      </Link>
      <div className="absolute bottom-3 right-3">
        <Menu label={`More for ${note.title}`} icon={<Ellipsis size={18} />} panelClass="bottom-11">
          {(close) => (
            <>
              <MenuItem onClick={() => (close(), setDialog("group"))}><FolderPlus size={16} />Add to group</MenuItem>
              {note.noteId && <MenuItem onClick={() => (close(), setTitle(note.title), setDialog("rename"))}><Pencil size={16} />Rename</MenuItem>}
              <MenuItem danger onClick={() => (close(), setDialog("delete"))}><Trash2 size={16} />Delete</MenuItem>
            </>
          )}
        </Menu>
      </div>
      {dialog === "group" && <AddToDialog kind="notes" item={note.id} title={note.title} onClose={() => setDialog(null)} />}
      {dialog === "rename" && (
        <Dialog title="Rename note" onClose={() => setDialog(null)}>
          <form onSubmit={(e) => (e.preventDefault(), list.rename(note.noteId!, title), setDialog(null))}>
            <input autoFocus aria-label="Note name" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className="field w-full" />
            <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn btn-quiet" onClick={() => setDialog(null)}>Cancel</button><button className="btn btn-primary" disabled={!title.trim()}>Rename</button></div>
          </form>
        </Dialog>
      )}
      {dialog === "delete" && (
        <Dialog title="Delete this note?" description={note.bookId ? `Everything you wrote about “${note.title}”. The book stays in your library. This can't be undone.` : `“${note.title}” and everything in it. This can't be undone.`} onClose={() => setDialog(null)}>
          <div className="flex justify-end gap-2"><button className="btn btn-quiet" onClick={() => setDialog(null)}>Cancel</button><button className="btn border-transparent bg-danger text-canvas hover:bg-danger/85" onClick={() => (setDialog(null), void list.remove(note))}>Delete note</button></div>
        </Dialog>
      )}
    </li>
  );
}

function NewNote({ onClose, onCreate }: { onClose: () => void; onCreate: (title: string) => void }) {
  const { books } = useWorkspace();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [bookId, setBookId] = useState("");
  return (
    <Dialog title="New note" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), bookId ? router.push(`/notes?book=${bookId}`) : onCreate(title))}>
        {books.length > 0 && <label className="block text-sm font-medium">About<select value={bookId} onChange={(e) => setBookId(e.target.value)} className="field mt-1.5 w-full font-normal"><option value="">Anything, not one book</option>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>}
        {bookId ? <p className="text-sm text-muted">Opens this book&apos;s notes, the same ones you see while reading it.</p> : <label className="block text-sm font-medium">Name<input autoFocus value={title} maxLength={120} placeholder="Untitled note" onChange={(e) => setTitle(e.target.value)} className="field mt-1.5 w-full font-normal" /></label>}
        <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary">{bookId ? "Open notes" : "Create note"}</button></div>
      </form>
    </Dialog>
  );
}
