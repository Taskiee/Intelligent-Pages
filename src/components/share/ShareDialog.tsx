"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Download, LoaderCircle, MessageCircle, Send } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { toast } from "@/components/ui/Toasts";
import { useShares } from "@/hooks/useShares";
import { useWorkspace } from "@/components/shell/Workspace";
import type { ShareFile, ShareFormat, ShareItem } from "@/lib/share/files";
import { LINK_DAYS, makeLink, removeCopies, whatsappUrl, type SharedLink } from "@/lib/share/links";
import { cn } from "@/lib/utils";

type Choice = { id: string; label: string; note?: string; off?: boolean };
const FORMATS: Record<ShareItem["kind"], [ShareFormat, string][]> = { book: [], note: [["pdf", "PDF"], ["docx", "Word"]], quiz: [["pdf", "PDF"], ["docx", "Word"]], cards: [["pdf", "PDF"], ["docx", "Word"]], board: [["png", "Picture"], ["pdf", "PDF"]] };

async function choicesFor(item: ShareItem): Promise<Choice[]> {
  const files = await import("@/lib/share/files");
  if (item.kind === "book") {
    const n = item.book.format === "pdf" ? (await files.readBookmarks(item.book)).length : 0;
    return [
      { id: "all", label: "Entire book", note: `${item.book.page_count} ${item.book.page_count === 1 ? "page" : "pages"}, as you uploaded it` },
      { id: "bookmarks", label: "Bookmarked pages only", off: !n, note: item.book.format !== "pdf" ? "Only for PDF books" : n ? `${n} ${n === 1 ? "page" : "pages"} in one PDF` : "Bookmark pages while reading to use this" },
    ];
  }
  if (item.kind === "quiz") {
    const quiz = await files.readQuiz(item);
    const tried = !!quiz && Object.keys(quiz.answers).length > 0;
    return [
      ...(tried ? [{ id: "mine", label: "My attempt", note: "My answers, my score and the right answers" }] : []),
      { id: "play", label: "Quiz to play online", note: "Your friend plays it in a browser, without an account" },
      { id: "questions", label: "Questions only", note: "For a friend to try" },
      { id: "answers", label: "Questions with answers", note: "And the explanations" },
    ];
  }
  return [{ id: "all", label: "" }];
}

/** Makes the file and its link straight away, so the WhatsApp button only has to open the chat list. */
export default function ShareDialog({ item, onClose }: { item: ShareItem; onClose: () => void }) {
  const { add } = useShares();
  const { person } = useWorkspace();
  const sender = person.name.split(" ")[0];
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [what, setWhat] = useState("");
  const [format, setFormat] = useState<ShareFormat>(FORMATS[item.kind][0]?.[0] ?? "original");
  const [ready, setReady] = useState<{ file: ShareFile; link: SharedLink | null; problem?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [phone, setPhone] = useState(false);
  const made = useRef(new Map<string, { file: ShareFile; link: SharedLink | null; problem?: string }>());
  const used = useRef(new Set<string>());
  const closed = useRef(false);

  useEffect(() => {
    let live = true;
    choicesFor(item).then((c) => live && (setChoices(c), setWhat(c[0].id)), () => live && setError("This couldn't be opened. Check your connection and try again."));
    return () => void (live = false);
  }, [item, attempt]);
  useEffect(() => {
    if (!what) return;
    let live = true;
    const key = what === "play" ? what : `${what} ${format}`;
    setError(null);
    setReady(made.current.get(key) ?? null);
    if (made.current.get(key)) return;
    // A short wait, so clicking through the choices doesn't make a file for each.
    const timer = setTimeout(async () => {
      try {
        const file = await (await import("@/lib/share/files")).makeFile(item, what, format, sender);
        if (!live) return;
        // Without a link the file can still be downloaded.
        const result = await makeLink(file).then((link) => ({ file, link }), (e: Error) => ({ file, link: null, problem: e.message }));
        if (result.link) made.current.set(key, result);
        // Closed while it was on its way: nobody has this link, so its file goes.
        if (closed.current) return void removeCopies(result.link?.copy ? [result.link.copy] : []);
        if (live) setReady(result);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : "The file couldn't be made. Try again.");
      }
    }, 250);
    return () => (clearTimeout(timer), void (live = false));
  }, [item, what, format, attempt, sender]);
  useEffect(() => {
    closed.current = false;
    setPhone(matchMedia("(pointer: coarse)").matches);
    const [all, handed] = [made.current, used.current];
    return () => {
      closed.current = true;
      void removeCopies([...all.values()].flatMap((m) => (m.link?.copy && !handed.has(m.link.id) ? [m.link.copy] : [])));
    };
  }, []);

  const handOut = (link: SharedLink) => (used.current.add(link.id), add(link));
  const asFile = ready && what !== "play" && "blob" in ready.file ? new File([ready.file.blob], ready.file.name, { type: ready.file.blob.type }) : null;
  const canSendFile = phone && !!asFile && !!navigator.canShare?.({ files: [asFile] });
  async function download() {
    if (!ready) return;
    if ("blob" in ready.file) (await import("@/lib/share/files")).saveFile(ready.file.blob, ready.file.name);
    else if (ready.link) window.location.assign(ready.link.url);
  }
  const option = (on: boolean) => cn("flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3", on ? "border-ink bg-raised" : "border-line hover:bg-raised/60");
  const link = ready?.link;

  return (
    <Dialog title="Share" description={item.title} onClose={onClose}>
      {choices && choices.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">What to share</legend>
          {choices.map((c) => <label key={c.id} className={cn(option(what === c.id), c.off && "cursor-not-allowed opacity-55")}><input type="radio" name="what" className="mt-1 accent-[rgb(var(--accent))]" checked={what === c.id} disabled={c.off} onChange={() => setWhat(c.id)} /><span><span className="block font-medium">{c.label}</span>{c.note && <span className="mt-0.5 block text-sm text-muted">{c.note}</span>}</span></label>)}
        </fieldset>
      )}
      {FORMATS[item.kind].length > 0 && what !== "play" && (
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-medium">Format</legend>
          <div className="grid grid-cols-2 gap-2">{FORMATS[item.kind].map(([id, label]) => <label key={id} className={option(format === id)}><input type="radio" name="format" className="mt-1 accent-[rgb(var(--accent))]" checked={format === id} onChange={() => setFormat(id)} /><span className="font-medium">{label}</span></label>)}</div>
        </fieldset>
      )}
      <div className="mt-5">
        {link ? (
          <a href={whatsappUrl(link)} target="_blank" rel="noopener noreferrer" onClick={() => handOut(link)} className="btn min-h-12 w-full border-transparent bg-[#1fa855] text-base text-white hover:bg-[#1b944b]"><MessageCircle size={19} />Share on WhatsApp</a>
        ) : (
          <button disabled className="btn min-h-12 w-full text-base">{error || ready?.problem ? "Not ready" : <><LoaderCircle size={18} className="animate-spin" />Getting it ready</>}</button>
        )}
        {(error || ready?.problem) && <p role="alert" className="mt-3 text-sm text-danger">{error ?? ready?.problem} <button className="link" onClick={() => setAttempt((n) => n + 1)}>Try again</button></p>}
        <p className="mt-3 text-sm text-muted">Pick a chat in WhatsApp and press send. The message has a link{what === "play" ? " to the quiz" : " to the file"}, which anyone who has it can open for {LINK_DAYS} days.</p>
      </div>
      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
        {canSendFile && <button className="btn" onClick={() => void navigator.share({ files: [asFile!] }).catch(() => {})}><Send size={16} />Send the file itself</button>}
        <button className="btn" disabled={!link} onClick={async () => {
          if (!link) return;
          try {
            await navigator.clipboard.writeText(link.url);
            handOut(link);
            toast("Link copied.");
          } catch {
            toast("The link couldn't be copied. Use the WhatsApp button instead.");
          }
        }}><Copy size={16} />Copy link</button>
        {what !== "play" && <button className="btn" disabled={!ready || (!asFile && !link)} onClick={download}><Download size={16} />Download</button>}
        <button className="btn btn-quiet ml-auto" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  );
}
