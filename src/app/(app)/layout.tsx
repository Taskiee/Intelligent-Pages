import { createClient } from "@/lib/supabase/server";
import StudyOwner from "@/components/study/StudyOwner";
import Toasts from "@/components/ui/Toasts";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return (
    <StudyOwner userId={user?.id ?? null}>
      {children}
      <Toasts />
    </StudyOwner>
  );
}
