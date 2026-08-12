import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReaderShell from "@/components/reader/ReaderShell";

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: book } = await supabase.from("books").select("*").eq("id", id).maybeSingle();
  if (!book) notFound();

  const { data: signedUrl } = await supabase.storage.from("books").createSignedUrl(book.storage_path, 60 * 60);

  return <ReaderShell book={book} fileUrl={signedUrl?.signedUrl ?? null} />;
}
