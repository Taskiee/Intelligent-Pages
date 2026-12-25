import { redirect } from "next/navigation";

/** Focus mode became the planner. Saved links still work. */
export default async function FocusRoute({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  redirect((await searchParams).tab === "timers" ? "/planner?tab=timers" : "/planner");
}
