"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleHelp, Plus } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import { useWorkspace } from "@/components/shell/Workspace";
import type { ExtractionMethod } from "@/lib/document/model";
import { greeting } from "@/lib/when";
import { TodayStrip } from "@/components/progress/ProgressPage";
import { useCollections } from "@/hooks/useCollections";
import { NO_FILTER, findBooks, isFiltering } from "@/lib/library";
import { BookGrid, ContinueCard } from "./BookCards";
import BookFinder from "./BookFinder";
import { CollectionGrid } from "./CollectionsPage";
import Processing from "./Processing";
import type { Lang } from "@/lib/narration/language";
import UploadDialog from "./UploadDialog";
import type { Checked } from "./uploadBook";

export default function Dashboard({ upload }: { upload: boolean }) {
  const { books, failed, person, refresh } = useWorkspace();
  const router = useRouter();
  const { collections } = useCollections("books");
  const [finder, setFinder] = useState(NO_FILTER);
  const found = findBooks(books, finder);
  const [dialog, setDialog] = useState<{ file?: File } | null>(upload ? {} : null);
  const [job, setJob] = useState<{ checked: Checked; method: ExtractionMethod; lang: Lang | null } | null>(null);
  // Set after loading, because the server doesn't know the reader's clock.
  const [hello, setHello] = useState("Your library");
  useEffect(() => setHello(`${greeting(new Date().getHours())}, ${person.name.split(" ")[0]}`), [person.name]);
  const close = () => {
    setDialog(null);
    if (upload) router.replace("/library");
  };

  if (job) return <Processing checked={job.checked} method={job.method} lang={job.lang} onDone={() => (setJob(null), void refresh())} />;
  return (
    <div className="min-h-full" onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), e.dataTransfer.files[0] && !dialog && setDialog({ file: e.dataTransfer.files[0] }))}>
      <Page title={hello} intro={books.length ? "Pick up where you left off." : "Upload a book to get started."} action={<div className="flex flex-wrap gap-2"><Link href="/quiz?upload=1" className="btn min-h-11"><CircleHelp size={17} />Quiz from a PDF</Link><button className="btn btn-primary min-h-11" onClick={() => setDialog({})}><Plus size={18} />Upload book</button></div>}>
        {failed && <p role="alert" className="note mb-6">Your library couldn&apos;t be loaded. <button className="link" onClick={refresh}>Try again</button></p>}
        {books.length > 0 && <TodayStrip />}
        {books.length > 1 && <div className="mb-8"><BookFinder value={finder} onChange={setFinder} /></div>}
        {isFiltering(finder) ? (
          <section aria-label="Search results"><p role="status" className="mb-4 text-sm text-muted">{found.length ? `${found.length} ${found.length === 1 ? "book" : "books"}` : "No book matches your search."}</p><BookGrid books={found} /></section>
        ) : books.length > 0 ? (
          <>
            <Section title="Continue reading" href="/recent"><div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{books.slice(0, 2).map((b) => <ContinueCard key={b.id} book={b} />)}</div></Section>
            <div className="mt-10"><Section title="Recent documents" href="/recent"><BookGrid books={books.slice(0, 8)} /></Section></div>
            {collections.length > 0 && <div className="mt-10"><Section title="Collections" href="/collections"><CollectionGrid collections={collections.slice(0, 4)} /></Section></div>}
          </>
        ) : !failed && (
          <button onClick={() => setDialog({})} className="card flex w-full flex-col items-center px-6 py-16 text-center hover:bg-raised/40">
            <Plus size={28} strokeWidth={1.6} /><span className="mt-3 font-medium">Add your first book</span>
            <span className="mt-1 max-w-sm text-sm text-muted">Listen to a textbook, paper or report while following the original page.</span>
          </button>
        )}
      </Page>
      {dialog && <UploadDialog first={dialog.file} onClose={close} onContinue={(checked, method, lang) => (setDialog(null), setJob({ checked, method, lang }))} />}
    </div>
  );
}

export function Section({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-4 flex items-baseline justify-between gap-4"><h2 className="text-lg font-semibold">{title}</h2>{href && <Link href={href} className="rounded text-sm hover:underline" aria-label={`View all: ${title}`}>View all</Link>}</div>
      {children}
    </section>
  );
}
