"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "@/components/ui/Toasts";
import { useCovers } from "@/hooks/useCovers";
import { useOpened } from "@/hooks/useOpened";
import { forgetBook } from "@/lib/offline";
import { bookBoardId, type BoardMeta } from "@/hooks/useBoards";
import { createClient } from "@/lib/supabase/client";
import { useStudyState } from "@/lib/study/store";
import type { Book } from "@/lib/types/database.types";

export type Person = { id: string; name: string; email: string; initials: string };
type Workspace = {
  person: Person;
  /** Most recently opened first. */
  books: Book[];
  failed: boolean;
  /** When a book was last opened. Renaming it doesn't count. */
  openedAt: (book: Book) => string;
  isFavorite: (bookId: string) => boolean;
  toggleFavorite: (bookId: string) => void;
  rename: (book: Book, title: string) => Promise<void>;
  remove: (book: Book) => Promise<void>;
  refresh: () => Promise<void>;
};
const Context = createContext<Workspace | null>(null);
const NONE: string[] = [];
const NO_BOARDS: BoardMeta[] = [];

export function useWorkspace(): Workspace {
  const value = useContext(Context);
  if (!value) throw new Error("useWorkspace is only available inside the app shell");
  return value;
}

type Props = { person: Person; initialBooks: Book[]; initialFailed: boolean; children: React.ReactNode };

export default function WorkspaceProvider({ person, initialBooks, initialFailed, children }: Props) {
  const [rows, setRows] = useState(initialBooks);
  const [opened] = useOpened();
  const [failed, setFailed] = useState(initialFailed);
  const [favorites, setFavorites] = useStudyState<string[]>("global", "favorites", NONE);
  const [, setBoards] = useStudyState<BoardMeta[]>("global", "boards", NO_BOARDS);
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase.from("books").select("*").order("updated_at", { ascending: false });
    setFailed(!!error);
    if (data) setRows(data);
  }, []);
  // The shell stays mounted between pages, so it re-reads after a visit to the reader.
  useEffect(() => void refresh(), [pathname, refresh]);

  const books = useMemo(() => {
    const at = (b: Book) => Date.parse(opened[b.id] ?? b.updated_at);
    return [...rows].sort((a, b) => at(b) - at(a));
  }, [rows, opened]);
  useCovers(rows, refresh);

  const value = useMemo<Workspace>(() => ({
    person, books, failed, refresh,
    openedAt: (book) => opened[book.id] ?? book.updated_at,
    isFavorite: (id) => favorites.includes(id),
    toggleFavorite: (id) => setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
    rename: async (book, title) => {
      const next = title.trim();
      if (!next || next === book.title) return;
      const { error } = await createClient().from("books").update({ title: next }).eq("id", book.id);
      if (error) return toast("The new name couldn't be saved. Try again.");
      await refresh();
    },
    remove: async (book) => {
      const supabase = createClient();
      // Row first: if this fails nothing is lost. Notes, pages and cards go with it.
      const { error } = await supabase.from("books").delete().eq("id", book.id);
      if (error) return toast(`“${book.title}” couldn't be deleted. Try again.`);
      setRows((prev) => prev.filter((b) => b.id !== book.id));
      setBoards((prev) => prev.filter((b) => b.id !== bookBoardId(book.id)));
      await supabase.storage.from("books").remove([book.storage_path]);
      void forgetBook(book.storage_path);
    },
  }), [person, books, failed, refresh, opened, favorites, setFavorites, setBoards]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
