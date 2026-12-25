"use client";

import { useRouter } from "next/navigation";
import { Page } from "@/components/shell/AppShell";
import BookPicker, { NoBooks, useChosenBook } from "@/components/shell/BookPicker";
import { useLazyDoc } from "@/hooks/useLazyDoc";
import type { Book } from "@/lib/types/database.types";
import CardsPanel from "./CardsPanel";
import ReviewPanel from "./ReviewPanel";

export default function CardsPage({ bookId }: { bookId?: string }) {
  const book = useChosenBook(bookId);
  if (!book) return <Page title="Cards"><div className="mb-6"><ReviewPanel /></div><NoBooks>Revision cards are made from your reading and quizzes, so you need a book first.</NoBooks></Page>;
  return <CardsFor key={book.id} book={book} />;
}
function CardsFor({ book }: { book: Book }) {
  const router = useRouter();
  return (
    <Page title="Cards" intro="Key ideas, and the questions you've missed." action={<BookPicker book={book} path="/cards" />}>
      <div className="mb-8"><ReviewPanel onGo={(x) => router.push(`/book/${x.bookId}?page=${x.page}`)} /></div>
      <h2 className="mb-3 text-lg font-semibold">Cards from this book</h2>
      <CardsPanel wide book={book} getDoc={useLazyDoc(book)} pageNumber={book.last_page} onGo={(p) => router.push(`/book/${book.id}?page=${p}`)} />
    </Page>
  );
}
