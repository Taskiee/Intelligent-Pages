import { createClient } from "@/lib/supabase/server";
import Offline from "@/components/shell/Offline";
import { Accent } from "@/components/shell/Backdrop";
import Celebration from "@/components/progress/Celebration";
import Isolation from "@/components/shell/Isolation";
import StudyClock from "@/components/study/StudyClock";
import StudyOwner from "@/components/study/StudyOwner";
import Toasts from "@/components/ui/Toasts";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return (
    <StudyOwner userId={user?.id ?? null}>
      {children}
      <StudyClock />
      <Toasts />
      <Accent />
      <Isolation />
      <Celebration />
      <Offline />
    </StudyOwner>
  );
}
