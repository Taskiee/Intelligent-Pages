"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Clock, Cloud, CloudOff, Ellipsis, FileText, FolderPlus, Maximize2, Share2 } from "lucide-react";
import { AddToDialog } from "@/components/library/CollectionDialogs";
import ShareDialog from "@/components/share/ShareDialog";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { toast } from "@/components/ui/Toasts";
import { useFreeNote } from "@/hooks/useNoteList";
import type { ShareItem } from "@/lib/share/files";
import { TAG_COLOR, oldMoments, stampLine, videoNote, type Stamp } from "@/lib/stamps";
import { useStudyReady, useStudyState } from "@/lib/study/store";
import { TAGS, clock, type Moment, type StudyVideo, type Tag } from "@/lib/videos";
import type { useYouTube } from "./useYouTube";

const NotesEditor = dynamic(() => import("@/components/notes/NotesEditor"), { ssr: false, loading: () => <p className="p-5 text-muted">Opening your notes</p> });
const NO_MOMENTS: Moment[] = [];
export type PadHandle = { keep(t: number, text: string): void };

/** The Notes page's editor beside the video. What's written is a normal note, with times that jump back to the video. */
export default function NotePad({ video, yt, handle, height }: { video: StudyVideo; yt: ReturnType<typeof useYouTube>; handle: React.Ref<PadHandle>; /** On wide screens, as tall as the player. */ height: number }) {
  const id = videoNote(video.id);
  const { notes } = useFreeNote(id, video.title);
  const [old, setOld] = useStudyState<Moment[]>("global", `video:${video.id}`, NO_MOMENTS);
  const oldReady = useStudyReady("global", `video:${video.id}`);
  const editor = useRef<Editor | null>(null);
  const touched = useRef(false);
  const [dialog, setDialog] = useState<"group" | "share" | null>(null);
  const [share, setShare] = useState<ShareItem | null>(null);
  const loading = notes.status === "loading";
  const many = video.kind === "playlist";
  const here = useCallback((t: number): Stamp => ({ video: video.id, t: Math.floor(t), ...(many && yt.spot.index ? { index: yt.spot.index } : {}) }), [video.id, many, yt.spot.index]);

  useEffect(() => {
    if (loading || !oldReady || !old.length) return;
    notes.update(notes.html + oldMoments(video.id, old));
    setOld([]);
  }, [loading, oldReady, old, notes, video.id, setOld]);
  useImperativeHandle(handle, () => ({ keep: (t, text) => notes.update(notes.html + stampLine(here(t), text)) }), [notes, here]);

  /** Puts the time where the cursor is, on a line of its own, ready to type after. */
  function stamp(tag?: Tag) {
    const e = editor.current;
    if (!e) return;
    if (!touched.current) e.commands.focus("end");
    touched.current = true;
    // Straight away, so words typed right after the press aren't lost.
    e.view.focus();
    const s = here(yt.now());
    const line = [{ type: "stamp", attrs: { video: s.video, t: s.t, index: s.index ?? 0 } }, { type: "text", text: " " }, ...(tag ? [{ type: "text", text: tag, marks: [{ type: "highlight", attrs: { color: TAG_COLOR[tag] } }] }, { type: "text", text: " " }] : [])];
    const { $from } = e.state.selection;
    if ($from.depth === 1 && $from.parent.type.name === "paragraph" && !$from.parent.content.size) e.chain().focus().insertContent(line).unsetHighlight().run();
    else e.chain().focus().insertContentAt($from.depth ? $from.after(1) : e.state.doc.content.size, { type: "paragraph", content: line }).unsetHighlight().run();
  }
  async function save(kind: "docx" | "txt") {
    if (!notes.html) return toast("There's nothing in your notes to download yet.");
    try {
      const { exportNotesToDocx, exportNotesToTxt } = await import("@/lib/export/notes");
      await (kind === "docx" ? exportNotesToDocx : exportNotesToTxt)(notes.html, video.title);
    } catch {
      toast("The download couldn't be made. Try again.");
    }
  }
  const failed = notes.status === "error";
  return (
    <section className="card flex h-[460px] flex-col overflow-hidden xl:h-[var(--pad)]" style={{ "--pad": `${height}px` } as React.CSSProperties} aria-label="Notes on this video">
      <div className="flex items-center gap-2 border-b border-line py-1.5 pl-4 pr-1.5">
        <h2 className="text-[17px] font-semibold">Notes</h2>
        <p role="status" className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted">{failed ? <CloudOff size={14} className="shrink-0" /> : <Cloud size={14} className="shrink-0" />}<span className="truncate">{loading ? "Opening" : notes.status === "saving" ? "Saving" : failed ? "Not saved" : "Saved"}</span>{failed && <button className="link" onClick={notes.retrySave}>Save again</button>}</p>
        <Menu label="More for these notes" icon={<Ellipsis size={18} />} panelClass="top-10">
          {(close) => (
            <>
              <Link href={`/notes?note=${id}`} className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm hover:bg-raised"><Maximize2 size={16} />Open in Notes</Link>
              <MenuItem onClick={() => (close(), setDialog("group"))}><FolderPlus size={16} />Add to group</MenuItem>
              <MenuItem onClick={async () => {
                close();
                // What was just typed goes in too.
                if (notes.status === "saving" || failed) await notes.retrySave();
                setShare({ kind: "note", title: video.title, noteId: id });
                setDialog("share");
              }}><Share2 size={16} />Share</MenuItem>
              <MenuItem onClick={() => (close(), void save("docx"))}><FileText size={16} />Download as Word</MenuItem>
              <MenuItem onClick={() => (close(), void save("txt"))}><FileText size={16} />Download as text</MenuItem>
            </>
          )}
        </Menu>
      </div>
      <div className="min-h-0 flex-1 bg-canvas" onFocus={() => (touched.current = true)}>
        {loading ? <p className="p-5 text-muted">Opening your notes</p> : <NotesEditor html={notes.html} onChange={notes.update} placeholder="Write while you watch" onEditor={(e) => (editor.current = e)} onStamp={(s) => (s.video === video.id ? (yt.seek(s.t, many ? s.index ?? 0 : undefined), true) : false)} />}
      </div>
      <div role="group" aria-label="Mark this moment" className="flex flex-wrap items-center gap-1 border-t border-line p-2">
        <button type="button" disabled={loading} onMouseDown={(e) => e.preventDefault()} onClick={() => stamp()} title="Put this time in your notes" className="btn min-h-9 px-2 text-sm tabular-nums"><Clock size={15} className="max-sm:hidden" />Add {clock(yt.spot.t)}</button>
        {TAGS.map((t) => <button key={t} type="button" disabled={loading} onMouseDown={(e) => e.preventDefault()} onClick={() => stamp(t)} className="btn min-h-9 rounded-full px-2 text-sm">{t}</button>)}
      </div>
      {dialog === "group" && <AddToDialog kind="notes" item={`note:${id}`} title={video.title} onClose={() => setDialog(null)} />}
      {dialog === "share" && share && <ShareDialog item={share} onClose={() => setDialog(null)} />}
    </section>
  );
}
