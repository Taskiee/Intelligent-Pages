"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Ban, Bell as BellIcon, CalendarCheck, Check, ChevronLeft, EyeOff, Undo2, X } from "lucide-react";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { useNotices, type Notice } from "@/hooks/useNotices";
import { useTaskActions, useToday } from "@/hooks/usePlanner";
import { useTasks } from "@/hooks/useStudyClock";
import { alertState, type AlertState } from "@/lib/alerts";
import { dayLabel, timeLabel } from "@/lib/study/plan";
import type { StudyTask } from "@/lib/study/rules";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/when";

/** Reminders and news. The cross hides one without deleting it, and planned things can be settled from here. */
export default function Bell() {
  const { notices, unread, markRead, setHidden, hideAll, dropHidden } = useNotices();
  const [tasks] = useTasks();
  const [hiddenOnes, setHiddenOnes] = useState(false);
  const [alerts, setAlerts] = useState<AlertState>("unsupported");
  useEffect(() => setAlerts(alertState()), []);
  const hidden = notices.filter((n) => n.hidden);
  const shown = hiddenOnes ? hidden : notices.filter((n) => !n.hidden);
  return (
    <Menu
      label={unread ? `Notifications, ${unread} new` : "Notifications"}
      onOpen={() => (markRead(), setHiddenOnes(false))}
      panelClass="top-11 w-[min(400px,calc(100vw-1.5rem))] max-sm:fixed max-sm:left-3 max-sm:right-3 max-sm:top-14 max-sm:w-auto"
      icon={<span className="relative"><BellIcon size={19} />{unread > 0 && <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-mark px-1 text-[11px] font-semibold tabular-nums leading-none text-[#16212b]">{Math.min(unread, 99)}</span>}</span>}
    >
      {(close) => (
        <>
          <div className="flex min-h-9 items-center gap-1 px-2.5 text-sm">
            {hiddenOnes && <button className="btn btn-quiet h-8 min-h-8 w-8 px-0" aria-label="Back to notifications" onClick={() => setHiddenOnes(false)}><ChevronLeft size={17} /></button>}
            <p className="flex-1 font-semibold">{hiddenOnes ? "Hidden" : "Notifications"}</p>
            {!hiddenOnes && shown.length > 1 && <button className="btn btn-quiet min-h-8 px-2 text-muted" onClick={hideAll}>Hide all</button>}
            {hiddenOnes && hidden.length > 0 && <button className="btn btn-quiet min-h-8 px-2 text-muted" onClick={dropHidden}>Delete these</button>}
          </div>
          {shown.length ? <ul className="max-h-[min(420px,60vh)] space-y-0.5 overflow-auto">{shown.map((n) => <Row key={n.id} notice={n} task={tasks.find((t) => t.id === n.taskId)} setHidden={setHidden} close={close} />)}</ul>
            : <p className="px-2.5 py-3 text-sm text-muted">{hiddenOnes ? "Nothing hidden." : "You're up to date. Reminders from your planner, finished timers and uploads show up here."}</p>}
          <div className="mt-1 border-t border-line pt-1">
            {!hiddenOnes && hidden.length > 0 && <MenuItem onClick={() => setHiddenOnes(true)}><EyeOff size={16} />Hidden ({hidden.length})</MenuItem>}
            {!hiddenOnes && alerts === "default" && <MenuItem onClick={async () => setAlerts((await Notification.requestPermission()) as AlertState)}><BellIcon size={16} />Also alert me when I&apos;m in another tab or app</MenuItem>}
            <Link href="/planner" onClick={close} className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm hover:bg-raised"><CalendarCheck size={16} />Open planner</Link>
          </div>
        </>
      )}
    </Menu>
  );
}

function Row({ notice: n, task, setHidden, close }: { notice: Notice; task?: StudyTask; setHidden: (id: string, hidden: boolean) => void; close: () => void }) {
  const { finish, cancel, reopen, moveTo } = useTaskActions();
  const today = useToday();
  const settled = task && (task.done ? "Done" : task.cancelled ? "Cancelled" : null);
  // Said from the plan itself, so it stays right hours later or after a change of time.
  const when = task && `Planned for ${dayLabel(task.day, today).replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase())}${task.start ? `, ${timeLabel(task.start)}` : ""}`;
  const action = "btn min-h-8 px-2.5 text-[13px]";
  const words = <><span className={cn("block break-words pr-8 font-medium leading-snug", settled && "text-muted")}>{n.text}</span><span className="mt-0.5 block text-muted">{when ?? `${n.detail ? `${n.detail}, ` : ""}${ago(n.at)}`}</span></>;
  return (
    <li className="group relative rounded-md px-2.5 py-2 text-sm hover:bg-raised/60 focus-within:bg-raised/60">
      {task ? <Link href={`/planner?tab=timeline&day=${task.day}`} onClick={close} className="block rounded">{words}</Link> : words}
      {n.hidden ? <button className={cn(action, "mt-2")} onClick={() => setHidden(n.id, false)}>Show again</button>
        : <button aria-label={`Hide: ${n.text}`} title="Hide" onClick={() => setHidden(n.id, true)} className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-line hover:text-ink"><X size={16} /></button>}
      {task && !n.hidden && (settled ? (
        <p className="mt-1.5 flex items-center gap-2"><span className={cn("inline-flex items-center gap-1.5", task.done ? "text-good" : "text-muted")}>{task.done ? <Check size={15} /> : <Ban size={14} />}{settled}</span><button className="btn btn-quiet min-h-7 px-2 text-[13px] text-muted" onClick={() => reopen(task.id)}><Undo2 size={14} />Undo</button></p>
      ) : (
        // With a mouse these wait for the pointer. Touch and keyboards always have them.
        <div className="grid grid-rows-[1fr] transition-[grid-template-rows] duration-150 motion-reduce:transition-none [@media(hover:hover)]:grid-rows-[0fr] [@media(hover:hover)]:group-focus-within:grid-rows-[1fr] [@media(hover:hover)]:group-hover:grid-rows-[1fr]">
          <div className="overflow-hidden"><div className="flex flex-wrap gap-1.5 pt-2">
            <button className={action} onClick={() => finish(task.id)}><Check size={15} />Mark done</button>
            {task.day < today && <button className={action} onClick={() => moveTo(task.id, today)}>Do today</button>}
            <button className={action} onClick={() => cancel(task.id)}><Ban size={14} />Cancel</button>
          </div></div>
        </div>
      ))}
    </li>
  );
}
