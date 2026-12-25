"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookOpen, Plus } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import FocusBookDialog from "@/components/study/FocusBookDialog";
import TimersPanel from "@/components/study/TimersPanel";
import { usePlanner } from "@/hooks/usePlanner";
import type { StudyTask } from "@/lib/study/rules";
import { cn } from "@/lib/utils";
import CalendarView from "./CalendarView";
import PlanDialog, { type PlanStart } from "./PlanDialog";
import TimelineView from "./TimelineView";
import TodoView from "./TodoView";

export const TABS = { todo: "To-do list", calendar: "Calendar", timeline: "Timeline", timers: "Timers" } as const;
export type PlannerTab = keyof typeof TABS;
export type OpenPlan = (what: { task: StudyTask } | PlanStart) => void;

export default function PlannerPage({ tab, day, planBook }: { tab: PlannerTab; day?: string; planBook?: string }) {
  const { books } = useWorkspace();
  const planner = usePlanner();
  const router = useRouter();
  const [reading, setReading] = useState(false);
  const [dialog, setDialog] = useState<Parameters<OpenPlan>[0] | null>(null);
  const [shown, setShown] = useState(day ?? planner.today);
  useEffect(() => void (day && setShown(day)), [day]);
  const book = books.find((b) => b.id === planBook);
  useEffect(() => void (book && setDialog({ title: `Read ${book.title}`.slice(0, 120), bookId: book.id, minutes: 30 })), [book]);
  // The server doesn't know the reader's date or clock, so the views wait for the browser.
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  const close = () => {
    setDialog(null);
    planner.setError(null);
    if (planBook) router.replace(`/planner?tab=${tab}`);
  };
  return (
    <Page
      wide
      title="Planner"
      intro="Decide what you'll do and when, then tick it off."
      action={<div className="flex flex-wrap gap-2">{books.length > 0 && <button className="btn min-h-11" onClick={() => setReading(true)}><BookOpen size={17} />Start focused reading</button>}<button className="btn btn-primary min-h-11" onClick={() => setDialog({ day: tab === "todo" ? planner.today : shown })}><Plus size={18} />Plan something</button></div>}
    >
      <nav aria-label="Planner views" className="mb-6 flex w-full max-w-full overflow-x-auto rounded-lg border border-line bg-panel p-1 sm:inline-flex sm:w-auto">
        {(Object.keys(TABS) as PlannerTab[]).map((t) => <Link key={t} href={`/planner?tab=${t}`} scroll={false} aria-current={tab === t ? "page" : undefined} className={cn("flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-center text-[15px] sm:flex-none sm:px-4", tab === t ? "bg-raised font-medium" : "text-muted hover:text-ink")}>{TABS[t]}</Link>)}
      </nav>
      {here && tab === "todo" && <TodoView planner={planner} open={setDialog} />}
      {here && tab === "calendar" && <CalendarView planner={planner} day={shown} setDay={setShown} open={setDialog} />}
      {here && tab === "timeline" && <TimelineView planner={planner} day={shown} setDay={setShown} open={setDialog} />}
      {tab === "timers" && <section className="card max-w-2xl p-2"><TimersPanel /></section>}
      {reading && <FocusBookDialog onClose={() => setReading(false)} />}
      {dialog && <PlanDialog planner={planner} task={"task" in dialog ? dialog.task : undefined} start={"task" in dialog ? {} : dialog} onClose={close} />}
    </Page>
  );
}
