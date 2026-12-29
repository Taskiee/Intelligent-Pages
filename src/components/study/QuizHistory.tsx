"use client";

import { useState } from "react";
import { ChevronRight, Ellipsis, Share2, Trash2 } from "lucide-react";
import ShareDialog from "@/components/share/ShareDialog";
import Dialog from "@/components/ui/Dialog";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { useSessions, type Session } from "@/hooks/useSessions";
import type { ShareItem } from "@/lib/share/files";
import { ago, pageSpan } from "@/lib/when";
import { MODES, RemoveQuiz } from "./QuizParts";

const FIRST = 8;

/** Finished quizzes from every book and uploaded paper, and papers still in progress. */
export default function QuizHistory({ onOpen }: { onOpen: (id: string) => void }) {
  const { sessions, ready, remove } = useSessions();
  const [all, setAll] = useState(false);
  const [removing, setRemoving] = useState<Session | null>(null);
  const [sharing, setSharing] = useState<ShareItem | null>(null);
  const shown = all ? sessions : sessions.slice(0, FIRST);
  return (
    <section aria-label="Previous quizzes" className="mt-10">
      <h2 className="text-lg font-semibold">Previous quizzes</h2>
      {!sessions.length ? <p className="mt-2 text-muted">{ready ? "Quizzes you finish are kept here, with your answers and the right ones." : "Loading your quizzes"}</p> : (
        <ul className="card mt-4 divide-y divide-line">
          {shown.map((s) => (
            <li key={s.id} className="flex items-center gap-1 pr-2">
              <button onClick={() => onOpen(s.id)} className="flex min-w-0 flex-1 items-center gap-4 rounded-lg px-4 py-3.5 text-left hover:bg-raised/50 sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{s.title}</span>
                  <span className="mt-0.5 block text-sm text-muted">{s.bookId ? (s.range ? `${pageSpan(s.range)[0].toUpperCase()}${pageSpan(s.range).slice(1)}` : "Book quiz") : "Your PDF"}, {MODES[s.mode].name}, {s.at ? ago(s.at) : "earlier"}</span>
                </span>
                <span className="shrink-0 text-right text-[15px] tabular-nums">{s.done ? <><span className="font-semibold">{s.score} of {s.total}</span> right</> : <span className="text-muted">{s.answered} of {s.total} answered</span>}</span>
                <ChevronRight size={17} className="shrink-0 text-muted max-sm:hidden" />
              </button>
              {!s.done && <span className="max-sm:hidden"><RemoveQuiz answered={s.answered} label={s.title} onRemove={() => remove(s.id)} /></span>}
              <Menu label={`More for ${s.title}`} icon={<Ellipsis size={18} />}>
                {(close) => <><MenuItem onClick={() => (close(), setSharing({ kind: "quiz", title: s.title, sessionId: s.id }))}><Share2 size={16} />Share</MenuItem><MenuItem danger onClick={() => (close(), setRemoving(s))}><Trash2 size={16} />{s.done ? "Delete" : "Remove"}</MenuItem></>}
              </Menu>
            </li>
          ))}
        </ul>
      )}
      {sessions.length > FIRST && <button className="btn mt-4" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${sessions.length}`}</button>}
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
      {removing && (
        <Dialog title="Delete this quiz?" description={`${removing.title}. Its questions and your answers will be gone for good.`} onClose={() => setRemoving(null)}>
          <div className="flex justify-end gap-2"><button className="btn btn-quiet" onClick={() => setRemoving(null)}>Cancel</button><button className="btn text-danger" onClick={() => (remove(removing.id), setRemoving(null))}>Delete</button></div>
        </Dialog>
      )}
    </section>
  );
}
