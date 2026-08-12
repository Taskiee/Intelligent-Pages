import { createClient } from "@/lib/supabase/server";
import LibraryGrid from "@/components/library/LibraryGrid";
import UploadButton from "@/components/library/UploadButton";

export default async function LibraryPage() {
  const supabase = await createClient();
  const { data: books } = await supabase.from("books").select("*").order("updated_at", { ascending: false });
  const { data: progressRows } = await supabase.from("reading_progress").select("*");

  const progressByBook = Object.fromEntries((progressRows ?? []).map((p) => [p.book_id, p]));

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="font-serif text-2xl text-ink dark:text-neutral-100">Your library</h1>
          <p className="mt-1 text-sm text-ink/60 dark:text-neutral-400">Pick up where you left off, or add a new PDF.</p>
        </div>
        <UploadButton />
      </div>

      <LibraryGrid initialBooks={books ?? []} progressByBook={progressByBook} />
    </div>
  );
}
