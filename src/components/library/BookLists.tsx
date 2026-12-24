"use client";

import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import { useState } from "react";
import { BookGrid } from "./BookCards";

export function RecentBooks() {
  const { books } = useWorkspace();
  const [query, setQuery] = useState("");
  const shown = books.filter((b) => b.title.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Page title="Recent books" intro="Everything in your library, last opened first." action={books.length > 4 && <input type="search" aria-label="Search your books" placeholder="Search your books" value={query} onChange={(e) => setQuery(e.target.value)} className="field w-full sm:w-64" />}>
      {shown.length ? <BookGrid books={shown} /> : <p className="text-muted">{books.length ? `No book matches “${query}”.` : "Books you open will be listed here."}</p>}
    </Page>
  );
}

export function FavoriteBooks() {
  const { books, isFavorite } = useWorkspace();
  const shown = books.filter((b) => isFavorite(b.id));
  return <Page title="Favorites" intro="The books you've marked with a heart.">{shown.length ? <BookGrid books={shown} /> : <p className="text-muted">Press the heart on any book to keep it here.</p>}</Page>;
}
