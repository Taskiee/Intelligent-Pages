"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CircleCheck, Ellipsis, Heart, PenLine, Pencil, Plus, RotateCcw, Share2, Trash2, Workflow } from "lucide-react";
import { Section } from "@/components/library/Dashboard";
import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import ShareDialog from "@/components/share/ShareDialog";
import Dialog from "@/components/ui/Dialog";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { useBoards, type BoardMeta, type TemplateId } from "@/hooks/useBoards";
import type { ShareItem } from "@/lib/share/files";
import { cn } from "@/lib/utils";
import { ago, greeting } from "@/lib/when";
import { TEMPLATES } from "./templates";

type View = "home" | "recent" | "favorites" | "templates";

export default function BoardsHome({ view }: { view: View }) {
  const { boards, ready } = useBoards();
  const { person } = useWorkspace();
  const [creating, setCreating] = useState<TemplateId | null>(null);
  const [hello, setHello] = useState("Whiteboards");
  useEffect(() => setHello(`${greeting(new Date().getHours())}, ${person.name.split(" ")[0]}`), [person.name]);
  const open = boards.filter((b) => !b.done);
  const shown = view === "favorites" ? boards.filter((b) => b.favorite) : boards;
  const heading = { home: hello, recent: "Recent whiteboards", favorites: "Favorite whiteboards", templates: "Templates" }[view];
  const intro = { home: "Work ideas out by drawing them.", recent: "Every board, last edited first.", favorites: "The boards you've marked with a heart.", templates: "Start with something already on the board." }[view];

  return (
    <Page title={heading} intro={intro} action={<button className="btn btn-primary min-h-11" onClick={() => setCreating("blank")}><Plus size={18} />New whiteboard</button>}>
      {view === "templates" ? (
        <ul className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 lg:grid-cols-3">
          {TEMPLATES.map((t) => <li key={t.id}><button onClick={() => setCreating(t.id)} className="card flex w-full items-center gap-4 p-5 text-left hover:bg-raised/60"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-raised">{t.id === "blank" ? <PenLine size={20} /> : <Workflow size={20} />}</span><span><span className="block font-semibold">{t.title}</span><span className="mt-0.5 block text-sm text-muted">{t.hint}</span></span></button></li>)}
        </ul>
      ) : !ready ? <p className="text-muted">Opening your whiteboards</p> : view !== "home" ? (
        shown.length ? <BoardGrid boards={shown} /> : <p className="text-muted">{view === "favorites" ? "Press the heart on any whiteboard to keep it here." : "Whiteboards you make will be listed here."}</p>
      ) : boards.length ? (
        <>
          {open.length > 0 && <Section title="Continue"><div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{open.slice(0, 2).map((b) => <OpenBoard key={b.id} board={b} />)}</div></Section>}
          <div className={open.length ? "mt-10" : ""}><Section title="Saved whiteboards" href="/sketch/recent"><BoardGrid boards={boards.slice(0, 8)} /></Section></div>
        </>
      ) : (
        <button onClick={() => setCreating("blank")} className="card flex w-full flex-col items-center px-6 py-16 text-center hover:bg-raised/40"><PenLine size={28} strokeWidth={1.6} /><span className="mt-3 font-medium">Make your first whiteboard</span><span className="mt-1 max-w-sm text-sm text-muted">Draw, write, paste screenshots, or build a flowchart. Works with Apple Pencil and touch.</span></button>
      )}
      {creating && <NewBoard start={creating} onClose={() => setCreating(null)} />}
    </Page>
  );
}

function NewBoard({ start, onClose }: { start: TemplateId; onClose: () => void }) {
  const { create } = useBoards();
  const { books } = useWorkspace();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [template, setTemplate] = useState(start);
  const [bookId, setBookId] = useState("");
  return (
    <Dialog title="New whiteboard" onClose={onClose}>
      <form onSubmit={(e) => (e.preventDefault(), router.push(`/sketch/board/${create(title, template, bookId || null)}`))} className="space-y-4">
        <label className="block text-sm font-medium">Name<input autoFocus value={title} maxLength={120} placeholder="Untitled board" onChange={(e) => setTitle(e.target.value)} className="field mt-1.5 w-full font-normal" /></label>
        <label className="block text-sm font-medium">Start with<select value={template} onChange={(e) => setTemplate(e.target.value as TemplateId)} className="field mt-1.5 w-full font-normal">{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
        {books.length > 0 && <label className="block text-sm font-medium">Show a book beside it<select value={bookId} onChange={(e) => setBookId(e.target.value)} className="field mt-1.5 w-full font-normal"><option value="">No book</option>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>}
        <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary">Create</button></div>
      </form>
    </Dialog>
  );
}

const status = (b: BoardMeta) => (b.done ? "Finished" : b.thumb ? "In progress" : "Not started");
function Status({ board }: { board: BoardMeta }) {
  return <span className={cn("inline-flex items-center gap-1.5 text-sm", board.done ? "text-good" : board.thumb ? "text-run" : "text-muted")}>{board.done ? <CircleCheck size={16} /> : <span className="h-2 w-2 rounded-full bg-current" />}{status(board)}</span>;
}
function Picture({ board, className }: { board: BoardMeta; className: string }) {
  return board.thumb ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={board.thumb} alt="" className={cn("bg-white object-contain", className)} />
  ) : <span className={cn("flex items-center justify-center bg-raised text-muted", className)}><PenLine size={26} strokeWidth={1.5} /></span>;
}

function OpenBoard({ board }: { board: BoardMeta }) {
  return (
    <article className="card flex items-start gap-5 p-4">
      <Picture board={board} className="h-[116px] w-[150px] shrink-0 rounded-md" />
      <div className="flex min-w-0 flex-1 flex-col"><h3 className="line-clamp-2 break-words text-[17px] font-semibold leading-snug">{board.title}</h3><p className="mt-1 text-sm text-muted">Edited {ago(board.updatedAt)}</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><Status board={board} /><Link href={`/sketch/board/${board.id}`} aria-label={`Continue ${board.title}`} className="btn border-transparent bg-raised hover:bg-line">{board.thumb ? "Continue" : "Open"}</Link></div>
      </div>
    </article>
  );
}

function BoardGrid({ boards }: { boards: BoardMeta[] }) {
  return <ul className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{boards.map((b) => <BoardCard key={b.id} board={b} />)}</ul>;
}

function BoardCard({ board }: { board: BoardMeta }) {
  const { put, remove } = useBoards();
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const [title, setTitle] = useState(board.title);
  const [sharing, setSharing] = useState<ShareItem | null>(null);
  return (
    <li className="card lift relative focus-within:z-10 p-3.5">
      <Link href={`/sketch/board/${board.id}`} className="block rounded-md">
        <Picture board={board} className="aspect-[16/9] w-full rounded-md" />
        <h3 className="mt-3.5 truncate font-semibold">{board.title}</h3>
        <p className="mb-1.5 mt-1 text-sm text-muted">Edited {ago(board.updatedAt)}</p>
        <Status board={board} />
      </Link>
      <button onClick={() => put(board.id, { favorite: !board.favorite })} aria-pressed={!!board.favorite} aria-label={board.favorite ? `Remove ${board.title} from favorites` : `Add ${board.title} to favorites`} className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-900/85 text-white hover:bg-neutral-900"><Heart size={18} fill={board.favorite ? "currentColor" : "none"} /></button>
      <div className="absolute bottom-3 right-3">
        <Menu label={`More for ${board.title}`} icon={<Ellipsis size={18} />} panelClass="bottom-11">
          {(close) => (
            <>
              <MenuItem onClick={() => (put(board.id, { done: !board.done }), close())}>{board.done ? <RotateCcw size={16} /> : <CircleCheck size={16} />}{board.done ? "Reopen" : "Mark as finished"}</MenuItem>
              {board.thumb && <MenuItem onClick={() => (close(), setSharing({ kind: "board", title: board.title, id: board.id }))}><Share2 size={16} />Share</MenuItem>}
              <MenuItem onClick={() => (close(), setTitle(board.title), setDialog("rename"))}><Pencil size={16} />Rename</MenuItem>
              <MenuItem danger onClick={() => (close(), setDialog("delete"))}><Trash2 size={16} />Delete</MenuItem>
            </>
          )}
        </Menu>
      </div>
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
      {dialog === "rename" && (
        <Dialog title="Rename whiteboard" onClose={() => setDialog(null)}>
          <form onSubmit={(e) => (e.preventDefault(), title.trim() && put(board.id, { title: title.trim() }), setDialog(null))}>
            <input autoFocus aria-label="Whiteboard name" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className="field w-full" />
            <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn btn-quiet" onClick={() => setDialog(null)}>Cancel</button><button className="btn btn-primary" disabled={!title.trim()}>Rename</button></div>
          </form>
        </Dialog>
      )}
      {dialog === "delete" && (
        <Dialog title="Delete this whiteboard?" description={`“${board.title}” and everything on it. This can't be undone.`} onClose={() => setDialog(null)}>
          <div className="flex justify-end gap-2"><button className="btn btn-quiet" onClick={() => setDialog(null)}>Cancel</button><button className="btn border-transparent bg-danger text-canvas hover:bg-danger/85" onClick={() => void remove(board.id)}>Delete whiteboard</button></div>
        </Dialog>
      )}
    </li>
  );
}
