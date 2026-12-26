"use client";

import Link from "next/link";
import { useState } from "react";
import { Ban, Check, RotateCcw, Trash2 } from "lucide-react";
import { useWorkspace } from "@/components/shell/Workspace";
import Dialog from "@/components/ui/Dialog";
import type { PlanDraft, Planner } from "@/hooks/usePlanner";
import type { Repeat } from "@/lib/study/plan";
import type { StudyTask } from "@/lib/study/rules";

export type PlanStart = Partial<PlanDraft>;
const REMIND = [["", "No reminder"], ["0", "When it starts"], ["5", "5 minutes before"], ["10", "10 minutes before"], ["30", "30 minutes before"], ["60", "1 hour before"]];

/** Plans something new, or changes what's planned. */
export default function PlanDialog({ planner, task, start, onClose }: { planner: Planner; task?: StudyTask; start: PlanStart; onClose: () => void }) {
  const { books } = useWorkspace();
  const from = task ? { ...task, minutes: task.duration / 60 } : start;
  const [title, setTitle] = useState(from.title ?? "");
  const [day, setDay] = useState(from.day ?? planner.today);
  const [time, setTime] = useState(from.start ?? "");
  const [minutes, setMinutes] = useState(String(from.minutes ?? 30));
  const [remind, setRemind] = useState(task ? String(task.remind ?? "") : "10");
  const [bookId, setBookId] = useState(from.bookId ?? "");
  const [repeat, setRepeat] = useState<Repeat>("none");
  const [weeks, setWeeks] = useState("4");
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const label = "block text-sm font-medium";
  const field = "field mt-1.5 w-full font-normal";
  const act = (fn: () => void) => () => (fn(), onClose());
  const later = task?.series ? planner.all.filter((t) => t.series === task.series && t.day > task.day).length : 0;

  function save(e: React.FormEvent) {
    e.preventDefault();
    const problem = planner.save({ title, day, start: time, minutes: Number(minutes), remind: remind === "" ? undefined : Number(remind), bookId, repeat, weeks: Number(weeks) }, task?.id);
    setError(problem);
    if (!problem) onClose();
  }

  if (task && deleting)
    return (
      <Dialog title="Delete this from your plan?" description={`“${task.title}”. To keep a record that you dropped it, cancel it instead.`} onClose={onClose}>
        <div className="flex flex-wrap justify-end gap-2">
          <button className="btn btn-quiet" onClick={() => setDeleting(false)}>Go back</button>
          {later > 0 && <button className="btn text-danger" onClick={act(() => planner.remove(task, true))}>Delete this and {later} later</button>}
          <button className="btn border-transparent bg-danger text-canvas hover:bg-danger/85" onClick={act(() => planner.remove(task))}>{later > 0 ? "Delete only this" : "Delete"}</button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title={task ? "Change your plan" : "Plan something"} onClose={onClose}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <label className={label}>What<input autoFocus={!task} value={title} maxLength={120} placeholder="Read chapter 4" onChange={(e) => setTitle(e.target.value)} className={field} /></label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className={`${label} col-span-2 sm:col-span-1`}>Date<input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={field} /></label>
          <label className={label}>Time, if any<input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={field} /></label>
          <label className={label}>Minutes<input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={field} /></label>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={label}>Remind me<select value={time ? remind : ""} disabled={!time} onChange={(e) => setRemind(e.target.value)} className={field}>{REMIND.map(([v, t]) => <option key={v} value={v}>{!time && v === "" ? "Set a time first" : t}</option>)}</select></label>
          {books.length > 0 && <label className={label}>Book<select value={bookId} onChange={(e) => setBookId(e.target.value)} className={field}><option value="">No book</option>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>}
          {!task && <label className={label}>Repeat<select value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)} className={field}><option value="none">Doesn&apos;t repeat</option><option value="daily">Every day</option><option value="weekdays">Monday to Friday</option><option value="weekly">Every week</option></select></label>}
          {!task && repeat !== "none" && <label className={label}>For<select value={weeks} onChange={(e) => setWeeks(e.target.value)} className={field}>{["1", "2", "4", "8", "12"].map((w) => <option key={w} value={w}>{w === "1" ? "1 week" : `${w} weeks`}</option>)}</select></label>}
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {task && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {task.done || task.cancelled ? <button type="button" className="btn" onClick={act(() => planner.reopen(task.id))}><RotateCcw size={16} />{task.done ? "Mark as not done" : "Bring back"}</button>
              : <><button type="button" className="btn" onClick={act(() => planner.finish(task.id))}><Check size={16} />Mark done</button><button type="button" className="btn" onClick={act(() => planner.cancel(task.id))}><Ban size={16} />Cancel it</button></>}
            <button type="button" className="btn btn-quiet text-danger" onClick={() => setDeleting(true)}><Trash2 size={16} />Delete</button>
            {task.bookId && books.some((b) => b.id === task.bookId) && <Link href={`/book/${task.bookId}?focus=1`} className="btn btn-quiet">Open book</Link>}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1"><button type="button" className="btn btn-quiet" onClick={onClose}>Close</button><button className="btn btn-primary">{task ? "Save" : "Add to plan"}</button></div>
      </form>
    </Dialog>
  );
}
