"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import type { Improving } from "@/hooks/useBook";
import type { BookDocument } from "@/lib/document/book";
import type { ExtractionMethod } from "@/lib/document/model";

/** Saves the book as an EPUB, saying first how much of it AI has improved. */
export default function EbookDialog({ doc, method, improving: { status }, onClose }: { doc: BookDocument; method: ExtractionMethod; improving: Improving; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const total = doc.pageCount;
  const [improved, setImproved] = useState<number | null>(null);
  const ready = status?.ready;
  useEffect(() => {
    if (method === "standard" || !doc.pdf) return;
    let live = true;
    void doc.finished(method).then((s) => live && setImproved(s.size), () => {});
    return () => {
      live = false;
    };
  }, [doc, method, ready]);

  async function save() {
    const { signal } = (job.current = new AbortController());
    setError(null);
    setPage(1);
    try {
      const { saveEbook } = await import("@/lib/export/ebook");
      await saveEbook(doc, method, setPage, signal);
      onClose();
    } catch (err) {
      if (signal.aborted) return;
      console.error("[ebook]", err);
      setError("The ebook couldn't be made. Try again.");
      setPage(0);
    }
  }

  return (
    <Dialog title="Save as an ebook" description="An EPUB file for Apple Books, Google Play Books, Kindle and other reading apps." onClose={onClose}>
      {page > 0 ? (
        <div role="status">
          <p>Adding page {page} of {total}</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.round((page / total) * 100)}%` }} /></div>
        </div>
      ) : (
        <p>
          {!doc.pdf ? "It keeps the text, tables and headings. Pictures aren't included." : method === "standard" ? "It uses the Standard text. Switch to Ebook first for cleaner paragraphs and headings."
            : improved === null ? "Checking which pages are ready"
            : improved >= total ? "Every page has been improved by AI."
            : `${improved} of ${total} pages have been improved by AI so far. The others use Standard text. For the best result, keep the book open until more are ready.`}
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      <div className="mt-6 flex justify-end gap-2 border-t border-line pt-5">
        <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={page > 0} onClick={save}><Download size={17} />Download EPUB</button>
      </div>
    </Dialog>
  );
}
