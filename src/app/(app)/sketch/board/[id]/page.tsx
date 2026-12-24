import BoardEditor from "@/components/sketch/BoardEditor";
import { createClient } from "@/lib/supabase/server";

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await (await createClient()).from("books").select("id, title").order("updated_at", { ascending: false });
  return <BoardEditor key={id} id={id} books={data ?? []} />;
}
