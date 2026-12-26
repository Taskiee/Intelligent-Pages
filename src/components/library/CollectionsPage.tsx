"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, Ellipsis, Folder, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { useCollections, type Collection } from "@/hooks/useCollections";
import { NO_FILTER, findBooks } from "@/lib/library";
import type { Book } from "@/lib/types/database.types";
import { BookGrid } from "./BookCards";
import BookFinder from "./BookFinder";
import { CollectionDialog, DeleteCollectionDialog } from "./CollectionDialogs";
import Cover from "./Cover";

const inside = (c: Collection, books: Book[]) => books.filter((b) => c.items.includes(b.id));
const count = (n: number) => `${n} ${n === 1 ? "book" : "books"}`;

export default function CollectionsPage({ id }: { id?: string }) {
  const { collections, ready } = useCollections("books");
  const { books } = useWorkspace();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const open = id ? collections.find((c) => c.id === id) : undefined;
  if (open) return <OneCollection key={open.id} collection={open} />;
  return (
    <Page title="Collections" intro="Folders for books that belong together. A book can be in more than one." action={<button className="btn btn-primary min-h-11" onClick={() => setCreating(true)}><FolderPlus size={18} />New collection</button>}>
      {id && ready && <p role="alert" className="note mb-6">That collection was deleted.</p>}
      {collections.length ? <CollectionGrid collections={collections} /> : !ready ? <p className="text-muted">Opening your collections</p> : (
        <button onClick={() => setCreating(true)} className="card flex w-full flex-col items-center px-6 py-16 text-center hover:bg-raised/40"><Folder size={28} strokeWidth={1.6} /><span className="mt-3 font-medium">Make your first collection</span><span className="mt-1 max-w-sm text-sm text-muted">Put the books for one subject, semester or project together.</span></button>
      )}
      {creating && <CollectionDialog kind="books" choices={books} onClose={() => setCreating(false)} onSaved={(made) => router.push(`/collections?id=${made}`)} />}
    </Page>
  );
}

export function CollectionGrid({ collections }: { collections: Collection[] }) {
  return <ul className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{collections.map((c) => <CollectionCard key={c.id} collection={c} />)}</ul>;
}

function CollectionCard({ collection }: { collection: Collection }) {
  const { books } = useWorkspace();
  const mine = inside(collection, books);
  return (
    <li className="card lift relative focus-within:z-10 p-3.5">
      <Link href={`/collections?id=${collection.id}`} className="block rounded-md">
        {/* The books themselves, standing on a shelf. */}
        <span className="flex aspect-[16/10] w-full items-end justify-center gap-2 overflow-hidden rounded-md bg-raised px-3 pt-4">
          {mine.length ? mine.slice(0, 3).map((b) => <Cover key={b.id} book={b} className="h-full w-[29%] rounded-t-md" />) : <Folder size={30} strokeWidth={1.5} className="m-auto text-muted" />}
        </span>
        <h3 title={collection.name} className="mt-3.5 truncate pr-9 font-semibold">{collection.name}</h3>
        <p className="mt-1 text-sm text-muted">{count(mine.length)}</p>
      </Link>
      <div className="absolute bottom-3 right-3"><CollectionMenu collection={collection} up /></div>
    </li>
  );
}

function CollectionMenu({ collection, up, onDeleted }: { collection: Collection; up?: boolean; onDeleted?: () => void }) {
  const { books } = useWorkspace();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  return (
    <>
      <Menu label={`More for ${collection.name}`} icon={<Ellipsis size={18} />} panelClass={up ? "bottom-11" : "top-11"}>
        {(close) => <><MenuItem onClick={() => (close(), setDialog("edit"))}><Pencil size={16} />Rename or choose books</MenuItem><MenuItem danger onClick={() => (close(), setDialog("delete"))}><Trash2 size={16} />Delete collection</MenuItem></>}
      </Menu>
      {dialog === "edit" && <CollectionDialog kind="books" collection={collection} choices={books} onClose={() => setDialog(null)} />}
      {dialog === "delete" && <DeleteCollectionDialog kind="books" collection={collection} onClose={() => setDialog(null)} onDeleted={onDeleted} />}
    </>
  );
}

function OneCollection({ collection }: { collection: Collection }) {
  const { books } = useWorkspace();
  const router = useRouter();
  const [finder, setFinder] = useState(NO_FILTER);
  const [choosing, setChoosing] = useState(false);
  const mine = inside(collection, books);
  const shown = findBooks(mine, finder);
  return (
    <Page
      title={collection.name}
      intro={<><Link href="/collections" className="inline-flex items-center gap-0.5 rounded hover:text-ink"><ChevronLeft size={16} />All collections</Link><span className="ml-4">{count(mine.length)}</span></>}
      action={<div className="flex gap-2"><button className="btn btn-primary min-h-11" onClick={() => setChoosing(true)}><FolderPlus size={18} />Choose books</button><CollectionMenu collection={collection} onDeleted={() => router.push("/collections")} /></div>}
    >
      {mine.length > 4 && <div className="mb-6"><BookFinder value={finder} onChange={setFinder} /></div>}
      {shown.length ? <BookGrid books={shown} /> : <p className="text-muted">{mine.length ? "No book here matches your search." : "This collection is empty. Choose the books that belong in it."}</p>}
      {choosing && <CollectionDialog kind="books" collection={collection} choices={books} onClose={() => setChoosing(false)} />}
    </Page>
  );
}
