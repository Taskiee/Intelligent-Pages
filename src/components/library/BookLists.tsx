"use client";

import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import { useState } from "react";
import { NO_FILTER, findBooks } from "@/lib/library";
import { BookGrid } from "./BookCards";
import BookFinder from "./BookFinder";

export function RecentBooks() {
  const { books } = useWorkspace();
  const [finder, setFinder] = useState(NO_FILTER);
  const shown = findBooks(books, finder);
  return (
    <Page title="Recent books" intro="Everything in your library, last opened first.">
      {books.length > 1 && <div className="mb-6"><BookFinder value={finder} onChange={setFinder} /></div>}
      {shown.length ? <BookGrid books={shown} /> : <p className="text-muted">{books.length ? "No book matches your search." : "Books you open will be listed here."}</p>}
    </Page>
  );
}

export function FavoriteBooks() {
  const { books, isFavorite } = useWorkspace();
  const shown = books.filter((b) => isFavorite(b.id));
  return <Page title="Favorites" intro="The books you've marked with a heart.">{shown.length ? <BookGrid books={shown} /> : <p className="text-muted">Press the heart on any book to keep it here.</p>}</Page>;
}
