"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock } from "lucide-react";
import { useWorkspace } from "@/components/shell/Workspace";
import { useCoverVersions } from "@/hooks/useCovers";
import { useNotices } from "@/hooks/useNotices";
import { BookDocument } from "@/lib/document/book";
import { FORMAT_LABELS, type ExtractionMethod } from "@/lib/document/model";
import { kokoro } from "@/lib/narration/kokoro";
import { readPrefs } from "@/lib/narration/prefs";
import { pageUtterances } from "@/lib/narration/text";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types/database.types";
import { cn } from "@/lib/utils";
import { fileSize } from "@/lib/when";
import { COVER_VERSION, uploadBook, type Checked } from "./uploadBook";

const STEPS = ["Uploading document", "Reading document structure", "Extracting text", "Preparing the voice"] as const;
/** How much of the bar each step fills. */
const SHARE = [45, 10, 30, 15];
/** The longest this screen waits for Gemini. */
const HEAD_START_MS = 20_000;

type Props = { checked: Checked; method: ExtractionMethod; onDone: () => void };

/** Every step here is real work, and its progress is measured. Later pages are read as you reach them. */
export default function Processing({ checked, method, onDone }: Props) {
  const router = useRouter();
  const { refresh } = useWorkspace();
  const { notify } = useNotices();
  const [, setCovers] = useCoverVersions();
  const [step, setStep] = useState(0);
  const [part, setPart] = useState(0);
  const [detail, setDetail] = useState<Record<number, string>>({});
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    const live = () => !controller.signal.aborted;
    const startedAt = Date.now();
    const at = (s: number, p: number) => {
      if (!live()) return;
      setStep(s);
      setPart(p);
      const overall = (SHARE.slice(0, s).reduce((a, b) => a + b, 0) + SHARE[s] * p) / 100;
      const elapsed = (Date.now() - startedAt) / 1000;
      // Too early a guess is just noise.
      setLeft(overall > 0.12 && elapsed > 2 ? Math.round((elapsed / overall) * (1 - overall)) : null);
    };
    const say = (s: number, text: string) => live() && setDetail((d) => ({ ...d, [s]: text }));

    (async () => {
      setError(null);
      setDetail({});
      at(0, 0);
      const saved = await uploadBook(checked, (f) => at(0, f), controller.signal);
      if (!live()) return;
      setBook(saved);
      setCovers((prev) => ({ ...prev, [saved.id]: COVER_VERSION }));
      localStorage.setItem(`extraction-mode:${saved.id}`, method);

      at(1, 0);
      const doc = await BookDocument.open(saved, createClient(), checked.file);
      const outline = await doc.loadOutline();
      say(1, outline.length ? `${outline.length} chapters and sections found` : `${doc.pageCount} ${doc.pageCount === 1 ? "page" : "pages"}`);

      const gemini = method === "gemini" && !!doc.pdf;
      const scan = gemini && (await doc.isScan(1));
      const first = Math.min(doc.pageCount, 10);
      let read = 0;
      // A scan in Gemini mode has no text of its own to read here.
      for (let n = 1; !scan && n <= first && live(); n++) {
        at(2, ((n - 1) / first) * (gemini ? 0.4 : 1));
        say(2, `Page ${n} of the first ${first}`);
        const page = await doc.page(n, "standard", (p) => p.stage === "ocr" && at(2, (n - 1 + p.fraction) / first)).catch(() => null);
        if (page) read++;
        // Scans take a while each, and two is enough to start reading.
        if (page?.source === "ocr" && n >= 2) break;
      }
      say(2, `First ${read} ${read === 1 ? "page" : "pages"} ready. The rest are read as you reach them.`);
      if (gemini && live()) {
        // Give Gemini a short head start. The reader carries on with the same request, so nothing is asked twice.
        const head = Math.min(doc.pageCount, 2);
        say(2, head > 1 ? "Gemini is reading the first two pages" : "Gemini is reading the page");
        const base = scan ? 0 : 0.4;
        const began = Date.now();
        const tick = setInterval(() => at(2, base + (1 - base) * Math.min(1, (Date.now() - began) / HEAD_START_MS)), 400);
        const jobs = Array.from({ length: head }, (_, i) => doc.upgrade(i + 1).then(() => true, () => false));
        const results = await Promise.race([Promise.all(jobs), new Promise<null>((r) => setTimeout(() => r(null), HEAD_START_MS))]);
        clearInterval(tick);
        say(2, results?.every(Boolean) ? "Gemini has read the first pages. The rest are read as you go." : scan ? "Gemini is slow right now. It carries on once your book is open." : "Gemini is slow right now, so you'll start with the file's own text.");
      }

      at(3, 0);
      const prefs = readPrefs();
      kokoro().setDevice(prefs.device);
      // A scan that Gemini hasn't finished has no words to prepare yet.
      if (kokoro().isDownloaded() && !(scan && !(await Promise.race([doc.page(1, method).then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 300))])))) {
        const work = (async () => {
          const opening = pageUtterances(1, (await doc.page(1, method)).elements).slice(0, 2);
          for (const [i, u] of opening.entries()) {
            await kokoro().speak(u.spoken, prefs.voice);
            at(3, (i + 1) / opening.length);
          }
        })().catch(() => {});
        await Promise.race([work, new Promise((r) => setTimeout(r, 25_000))]);
        say(3, "Ready to play");
      } else say(3, "Downloads once, the first time you press Play");
      doc.close();
      if (!live()) return;
      setStep(4);
      await refresh();
      notify(`“${saved.title}” is ready to read.`);
      router.push(`/book/${saved.id}`);
    })().catch((err: Error) => live() && setError(err.message || "Something went wrong. Try again."));
    return () => controller.abort();
    // One run per attempt. The other values are fixed while this screen is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const total = step >= 4 ? 100 : Math.round(SHARE.slice(0, step).reduce((a, b) => a + b, 0) + SHARE[step] * part);
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[640px] flex-col justify-center px-4 py-10">
      <div className="card flex items-center gap-4 p-4">
        {checked.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={checked.cover} alt="" className="h-20 w-[60px] rounded border border-line bg-white object-cover object-top" />
        ) : <span className="flex h-20 w-[60px] items-center justify-center rounded bg-raised text-xs font-semibold">{FORMAT_LABELS[checked.format]}</span>}
        <div className="min-w-0 flex-1"><p className="truncate font-medium">{checked.file.name}</p><p className="mt-1 text-sm text-muted">{fileSize(checked.file.size)}</p></div>
        <span className="hidden rounded-full bg-raised px-3 py-1.5 text-sm font-medium sm:block">{method === "gemini" ? "Gemini AI" : "Standard"} extraction</span>
      </div>

      {error ? (
        <div role="alert" className="mt-8 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">{book ? "Your book is saved, but it wasn't fully prepared" : "That didn't upload"}</h1>
          <p className="mt-2 text-muted">{error}</p>
          <div className="mt-5 flex justify-center gap-2">
            {book ? <button className="btn btn-primary" onClick={() => router.push(`/book/${book.id}`)}>Open it anyway</button> : <button className="btn btn-primary" onClick={() => setAttempt((a) => a + 1)}>Try again</button>}
            <button className="btn" onClick={onDone}>Back to library</button>
          </div>
        </div>
      ) : (
        <>
          <h1 className="mt-9 text-center text-2xl font-semibold tracking-tight">Getting your book ready</h1>
          <p className="mx-auto mt-2 max-w-md text-center text-muted">Matching the text, the original pages and the voice so they move together.</p>
          <div className="mt-8 flex justify-between text-[15px]"><span className="font-medium">{STEPS[Math.min(3, step)]}</span><span className="tabular-nums text-muted">{total}%</span></div>
          <div role="progressbar" aria-label="Progress" aria-valuenow={total} aria-valuemin={0} aria-valuemax={100} className="mt-2.5 h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${total}%` }} /></div>
          <ol className="mx-auto mt-8 w-full max-w-xs space-y-5">
            {STEPS.map((label, i) => (
              <li key={label} className="flex gap-3.5">
                <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full", i < step ? "bg-good text-canvas" : i === step ? "border-2 border-accent" : "border border-line bg-raised")}>{i < step && <Check size={13} strokeWidth={3} />}</span>
                <div><p className={cn("text-[15px] leading-6", i > step && "text-muted")}>{label}</p><p className="text-sm text-muted">{detail[i] ?? (i < step ? "Done" : i === step ? "Working on it" : "Up next")}</p></div>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-col items-center gap-4 text-sm text-muted">
            {left !== null && left > 1 && <p className="flex items-center gap-2"><Clock size={16} />About {left < 60 ? `${left} seconds` : `${Math.ceil(left / 60)} minutes`} left</p>}
            {book ? <button className="btn" onClick={() => (abort.current?.abort(), router.push(`/book/${book.id}`))}>Open now</button> : <button className="btn btn-quiet" onClick={() => (abort.current?.abort(), onDone())}>Cancel</button>}
          </div>
        </>
      )}
    </div>
  );
}
