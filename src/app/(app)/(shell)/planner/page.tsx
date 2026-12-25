import PlannerPage from "@/components/planner/PlannerPage";

const TABS = ["todo", "calendar", "timeline", "timers"] as const;
export default async function PlannerRoute({ searchParams }: { searchParams: Promise<{ tab?: string; day?: string; plan?: string }> }) {
  const { tab, day, plan } = await searchParams;
  return <PlannerPage tab={TABS.find((t) => t === tab) ?? "todo"} day={day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined} planBook={plan} />;
}
