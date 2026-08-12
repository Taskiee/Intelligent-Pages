import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import SignOutButton from "@/components/library/SignOutButton";
import ThemeToggle from "@/components/ui/ThemeToggle";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="min-h-screen bg-paper dark:bg-neutral-950">
      <header className="border-b border-line bg-paper/90 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/library" className="font-serif text-lg text-ink dark:text-neutral-100">
            AI Book Reader
          </Link>
          <div className="flex items-center gap-3 text-sm text-ink/60 dark:text-neutral-400">
            {user?.email && <span>{user.email}</span>}
            <ThemeToggle />
            <SignOutButton />
          </div>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
