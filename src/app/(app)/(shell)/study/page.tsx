import StudyPage from "@/components/videos/StudyPage";

export default async function StudyRoute({ searchParams }: { searchParams: Promise<{ v?: string; q?: string; more?: string }> }) {
  const { v, q, more } = await searchParams;
  return <StudyPage id={v} query={typeof q === "string" ? q.trim().slice(0, 120) || undefined : undefined} more={more} />;
}
