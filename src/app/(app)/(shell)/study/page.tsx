import StudyPage from "@/components/videos/StudyPage";

export default async function StudyRoute({ searchParams }: { searchParams: Promise<{ v?: string; q?: string; more?: string; t?: string; i?: string }> }) {
  const { v, q, more, t, i } = await searchParams;
  return <StudyPage id={v} query={typeof q === "string" ? q.trim().slice(0, 120) || undefined : undefined} more={more} from={t && /^\d{1,6}$/.test(t) ? { t: Number(t), index: i && /^\d{1,4}$/.test(i) ? Number(i) : 0 } : undefined} />;
}
