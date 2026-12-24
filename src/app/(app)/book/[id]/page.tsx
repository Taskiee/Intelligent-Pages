import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReaderShell from "@/components/reader/ReaderShell";

export default async function BookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string; focus?: string }> }) {
  const { id } = await params;
  const { page, focus } = await searchParams;
  const supabase = await createClient();
  const { data: book } = await supabase.from("books").select("*").eq("id", id).maybeSingle();
  if (!book) notFound();
  return <ReaderShell book={book} startPage={Number(page) || undefined} startFocus={!!focus} />;
}
