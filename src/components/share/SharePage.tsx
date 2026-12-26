"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BookOpen, CircleHelp, Copy, Layers, NotebookPen, PenLine, Search, Share2, type LucideIcon } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import { toast } from "@/components/ui/Toasts";
import { useBoards } from "@/hooks/useBoards";
import { useNoteList } from "@/hooks/useNoteList";
import type { SavedQuiz } from "@/hooks/useQuiz";
import { useSessions } from "@/hooks/useSessions";
import { useShares } from "@/hooks/useShares";
import { matches } from "@/lib/library";
import { words } from "@/lib/notes";
import type { ShareItem } from "@/lib/share/files";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/when";
import ShareDialog from "./ShareDialog";

const KINDS: Record<ShareItem["kind"], { name: string; icon: LucideIcon; empty: string; href: string }> = {
  book: { name: "Books", icon: BookOpen, empty: "Upload a book to share it, or only its bookmarked pages.", href: "/library?upload=1" },
  note: { name: "Notes", icon: NotebookPen, empty: "Notes you write are listed here.", href: "/notes" },
  quiz: { name: "Quizzes", icon: CircleHelp, empty: "Make a quiz, then share it before or after you try it.", href: "/quiz" },
  cards: { name: "Cards", icon: Layers, empty: "Revision cards you save are listed here, by book.", href: "/cards" },
  board: { name: "Whiteboards", icon: PenLine, empty: "Whiteboards you draw are listed here.", href: "/sketch" },
};
const ORDER = Object.keys(KINDS) as ShareItem["kind"][];
type Row = { key: string; item: ShareItem; detail: string };
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export default function SharePage() {
  const { books } = useWorkspace();
  const titles = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);
  const { notes, loading: notesLoading } = useNoteList(titles);
  const { sessions } = useSessions();
  const { boards } = useBoards();
  const [kept, setKept] = useState<{ scope: string; key: string; value: unknown }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState<ShareItem["kind"]>("book");
  const [query, setQuery] = useState("");
  const [sharing, setSharing] = useState<ShareItem | null>(null);
  useEffect(() => {
    void createClient().from("study_state").select("scope, key, value").in("key", ["cards", "quiz"]).neq("scope", "global").then(({ data, error }) => {
      setFailed(!!error);
      setKept(data ?? []);
    });
  }, []);

  const rows: Record<ShareItem["kind"], Row[]> = {
    book: books.map((book) => ({ key: book.id, item: { kind: "book", title: book.title, book }, detail: plural(book.page_count, "page") })),
    note: notes.filter((n) => n.words > 0).map((n) => ({ key: n.id, item: { kind: "note", title: n.title, bookId: n.bookId, noteId: n.noteId }, detail: `${words(n.words)}, edited ${ago(n.updatedAt)}` })),
    quiz: [
      // A quiz joins the list of previous ones once finished. Until then it's kept with its book.
      ...(kept ?? []).flatMap((k): Row[] => {
        const quiz = k.value as SavedQuiz | null;
        const title = titles.get(k.scope);
        if (k.key !== "quiz" || !quiz?.questions?.length || !title || (quiz.submitted && quiz.sessionId)) return [];
        const answered = Object.keys(quiz.answers).length;
        return [{ key: `quiz:${k.scope}`, item: { kind: "quiz", title, bookId: k.scope }, detail: `${plural(quiz.questions.length, "question")}, ${answered ? `${answered} answered` : "not tried yet"}` }];
      }),
      ...sessions.map((s): Row => ({ key: s.id, item: { kind: "quiz", title: s.title, sessionId: s.id }, detail: s.done ? `${s.score} of ${s.total} right${s.at ? `, ${ago(s.at)}` : ""}` : `${plural(s.total, "question")}, ${s.answered ? `${s.answered} answered` : "not tried yet"}` })),
    ],
    cards: (kept ?? []).flatMap((k): Row[] => (k.key === "cards" && Array.isArray(k.value) && k.value.length && titles.has(k.scope) ? [{ key: `cards:${k.scope}`, item: { kind: "cards", title: titles.get(k.scope)!, bookId: k.scope }, detail: plural(k.value.length, "card") }] : [])),
    board: boards.filter((b) => b.thumb).map((b) => ({ key: b.id, item: { kind: "board", title: b.title, id: b.id }, detail: `Edited ${ago(b.updatedAt)}` })),
  };
  const all = rows[kind];
  const shown = all.filter((r) => matches(r.item.title, query));
  const loading = (kind === "note" && notesLoading) || ((kind === "quiz" || kind === "cards") && kept === null);
  const { icon: Icon, empty, href } = KINDS[kind];
  return (
    <Page wide title="Share" intro="Send anything you've made to a WhatsApp chat, as a link to a PDF, Word file or picture.">
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <div role="group" aria-label="What to share" className="flex flex-wrap gap-2">
            {ORDER.map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-[15px]", kind === k ? "border-transparent bg-accent text-on-accent" : "border-line text-muted hover:text-ink")}>{KINDS[k].name}<span className="text-sm tabular-nums opacity-75">{rows[k].length || ""}</span></button>)}
          </div>
          {all.length > 6 && <label className="relative mt-4 block max-w-xl"><Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search this list" placeholder={`Search ${KINDS[kind].name.toLowerCase()}`} value={query} onChange={(e) => setQuery(e.target.value)} className="field min-h-11 w-full !pl-10" /></label>}
          {failed && (kind === "quiz" || kind === "cards") && <p role="alert" className="note mt-4">Some of these couldn&apos;t be loaded. Check your connection and open this page again.</p>}
          {shown.length ? (
            <ul aria-label={KINDS[kind].name} className="card mt-5 divide-y divide-line">
              {shown.map((r) => (
                <li key={r.key} className="flex items-center gap-4 px-4 py-3 sm:px-5">
                  <Icon size={19} className="shrink-0 text-muted" />
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.item.title}</p><p className="mt-0.5 truncate text-sm text-muted">{r.detail}</p></div>
                  <button className="btn" aria-label={`Share ${r.item.title}`} onClick={() => setSharing(r.item)}><Share2 size={16} />Share</button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-6 text-muted">{loading ? "Loading" : query.trim() && all.length ? `Nothing matches “${query.trim()}”.` : <>{empty} <Link href={href} className="link">{kind === "book" ? "Upload one" : `Open ${KINDS[kind].name.toLowerCase()}`}</Link></>}</p>}
        </div>
        <SharedLinks />
      </div>
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
    </Page>
  );
}

function SharedLinks() {
  const { links, stop } = useShares();
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <section className="card p-5" aria-label="Links you've shared">
      <h2 className="text-lg font-semibold">Links you&apos;ve shared</h2>
      {!links.length ? <p className="mt-1 text-sm text-muted">Working links are listed here. Each stops by itself after a week.</p> : (
        <ul className="mt-2 divide-y divide-line">
          {links.map((l) => (
            <li key={l.id} className="py-3 text-sm">
              <p className="break-words font-medium leading-snug">{l.title}</p>
              <p className="mt-0.5 text-muted">Works until {new Date(l.until).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</p>
              <div className="mt-2 flex gap-1.5">
                <button className="btn min-h-8 px-2.5" onClick={() => void navigator.clipboard.writeText(l.url).then(() => toast("Link copied."), () => toast("The link couldn't be copied."))}><Copy size={14} />Copy</button>
                {l.copy && <button className="btn btn-quiet min-h-8 px-2.5" disabled={busy === l.id} onClick={async () => {
                  setBusy(l.id);
                  toast((await stop(l)) ? "That link no longer works." : "The link couldn't be stopped. Try again.");
                  setBusy(null);
                }}>Stop sharing</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
