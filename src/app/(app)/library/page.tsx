import { createClient } from "@/lib/supabase/server";
import Library from "@/components/library/Library";
import SignOutButton from "@/components/library/SignOutButton";
import ThemeToggle from "@/components/ui/ThemeToggle";

export default async function LibraryPage() {
  const supabase = await createClient();
  const [{ data: { user } }, { data: books, error }, { data: progressRows }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("books").select("*").order("updated_at", { ascending: false }),
    supabase.from("reading_progress").select("*"),
  ]);
  const progressByBook = Object.fromEntries((progressRows ?? []).map((p) => [p.book_id, p]));

  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <span className="font-serif text-lg font-semibold">Voice Book Reader</span>
          <div className="flex min-w-0 items-center gap-1 text-sm text-muted">
            {user?.email && <span className="mr-2 hidden truncate sm:block">{user.email}</span>}
            <ThemeToggle />
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {error && <p role="alert" className="note mb-6">Your library couldn&apos;t be loaded. Refresh the page to try again.</p>}
        <Library initialBooks={books ?? []} progressByBook={progressByBook} />
      </main>
    </div>
  );
}
