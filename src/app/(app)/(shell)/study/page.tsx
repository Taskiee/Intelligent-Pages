import StudyPage from "@/components/videos/StudyPage";

export default async function StudyRoute({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  return <StudyPage id={(await searchParams).v} />;
}
