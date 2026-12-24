import { redirect } from "next/navigation";
import AppShell from "@/components/shell/AppShell";
import WorkspaceProvider from "@/components/shell/Workspace";
import { createClient } from "@/lib/supabase/server";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const [{ data: { user } }, books, progress] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("books").select("*").order("updated_at", { ascending: false }),
    supabase.from("reading_progress").select("*"),
  ]);
  if (!user) redirect("/login");
  const email = user.email ?? "";
  const name = String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? "").trim() || email.split("@")[0].replace(/^./, (c) => c.toUpperCase()) || "Reader";
  const words = name.split(/[\s._-]+/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? "R") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
  return (
    <WorkspaceProvider person={{ id: user.id, name, email, initials }} initialBooks={books.data ?? []} initialProgress={progress.data ?? []} initialFailed={!!books.error}>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
