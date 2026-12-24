import FocusPage from "@/components/study/FocusPage";

export default async function FocusRoute({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return <FocusPage tab={(await searchParams).tab === "timers" ? "timers" : "tasks"} />;
}
