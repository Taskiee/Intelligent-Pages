"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { useCollections, type Collection, type CollectionKind } from "@/hooks/useCollections";
import { matches } from "@/lib/library";

const WORDS = { books: { one: "collection", new: "New collection", thing: "book", sample: "Semester 3 finance" }, notes: { one: "group", new: "New group", thing: "note", sample: "Exam revision" } } as const;
const tick = "h-[18px] w-[18px] shrink-0 accent-[rgb(var(--accent))]";

/** Chooses which folders one book or note is in. */
export function AddToDialog({ kind, item, title, onClose }: { kind: CollectionKind; item: string; title: string; onClose: () => void }) {
  const { collections, create, toggle } = useCollections(kind);
  const [name, setName] = useState("");
  // Changed only at the end: taking a book out of the open collection would remove its card, and this dialog with it.
  const [flipped, setFlipped] = useState<string[]>([]);
  const w = WORDS[kind];
  const done = () => {
    onClose();
    flipped.forEach((id) => toggle(id, item));
  };
  return (
    <Dialog title={`Add to a ${w.one}`} description={title} onClose={onClose}>
      {collections.length > 0 && (
        <ul className="-mx-2 max-h-[40vh] overflow-y-auto">
          {collections.map((c) => <li key={c.id}><label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-raised"><input type="checkbox" className={tick} checked={c.items.includes(item) !== flipped.includes(c.id)} onChange={() => setFlipped((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]))} /><span className="min-w-0 flex-1 truncate">{c.name}</span></label></li>)}
        </ul>
      )}
      <form className="mt-3 flex items-end gap-2" onSubmit={(e) => (e.preventDefault(), name.trim() && (create(name, [item]), setName("")))}>
        <label className="min-w-0 flex-1 text-sm font-medium">{w.new}<input value={name} maxLength={80} placeholder={w.sample} onChange={(e) => setName(e.target.value)} className="field mt-1.5 w-full font-normal" /></label>
        <button className="btn" disabled={!name.trim()}>Create and add</button>
      </form>
      <div className="mt-5 flex justify-end gap-2"><button className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={done}>Done</button></div>
    </Dialog>
  );
}

/** Names a folder and picks what goes in it, for a new one or one that exists. */
export function CollectionDialog({ kind, collection, choices, onClose, onSaved }: { kind: CollectionKind; collection?: Collection; choices: { id: string; title: string }[]; onClose: () => void; onSaved?: (id: string) => void }) {
  const { create, patch } = useCollections(kind);
  const [name, setName] = useState(collection?.name ?? "");
  const [items, setItems] = useState<string[]>(collection?.items ?? []);
  const [query, setQuery] = useState("");
  const w = WORDS[kind];
  const shown = choices.filter((c) => matches(c.title, query));
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const id = collection?.id ?? create(name, items);
    if (collection) patch(id, { name: name.trim(), items });
    onClose();
    onSaved?.(id);
  }
  return (
    <Dialog title={collection ? `Edit ${w.one}` : w.new} onClose={onClose}>
      <form onSubmit={save}>
        <label className="block text-sm font-medium">Name<input autoFocus value={name} maxLength={80} placeholder={w.sample} onChange={(e) => setName(e.target.value)} className="field mt-1.5 w-full font-normal" /></label>
        {choices.length > 0 && (
          <fieldset className="mt-5">
            <legend className="text-sm font-medium">{items.length} {items.length === 1 ? w.thing : `${w.thing}s`} chosen</legend>
            {choices.length > 6 && <label className="relative mt-2 block"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input type="search" aria-label={`Search ${w.thing}s`} placeholder={`Search ${w.thing}s`} value={query} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} onChange={(e) => setQuery(e.target.value)} className="field w-full !pl-9" /></label>}
            <ul className="-mx-2 mt-1 max-h-[36vh] overflow-y-auto">
              {shown.map((c) => <li key={c.id}><label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-raised"><input type="checkbox" className={tick} checked={items.includes(c.id)} onChange={() => setItems((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]))} /><span className="min-w-0 flex-1 truncate">{c.title}</span></label></li>)}
              {!shown.length && <li className="px-2 py-3 text-sm text-muted">Nothing matches “{query.trim()}”.</li>}
            </ul>
          </fieldset>
        )}
        <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!name.trim()}>{collection ? "Save" : `Create ${w.one}`}</button></div>
      </form>
    </Dialog>
  );
}

export function DeleteCollectionDialog({ kind, collection, onClose, onDeleted }: { kind: CollectionKind; collection: Collection; onClose: () => void; onDeleted?: () => void }) {
  const { remove } = useCollections(kind);
  const w = WORDS[kind];
  return (
    <Dialog title={`Delete this ${w.one}?`} description={`“${collection.name}” goes. The ${w.thing}s in it stay in your ${kind === "books" ? "library" : "notes"}.`} onClose={onClose}>
      <div className="flex justify-end gap-2"><button className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn border-transparent bg-danger text-canvas hover:bg-danger/85" onClick={() => (remove(collection.id), onClose(), onDeleted?.())}>Delete {w.one}</button></div>
    </Dialog>
  );
}
