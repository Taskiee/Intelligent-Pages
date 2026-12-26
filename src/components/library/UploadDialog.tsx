"use client";

import { useRef, useState } from "react";
import { CircleCheck, CloudUpload, LoaderCircle, X } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { FORMAT_LABELS, METHODS, type ExtractionMethod } from "@/lib/document/model";
import { LANGS, type Lang } from "@/lib/narration/language";
import { readPrefs } from "@/lib/narration/prefs";
import { cn } from "@/lib/utils";
import { fileSize } from "@/lib/when";
import { ACCEPT, MAX_MB, checkFile, type Checked } from "./uploadBook";

type Props = { first?: File; onClose: () => void; onContinue: (file: Checked, method: ExtractionMethod, lang: Lang | null) => void };

export default function UploadDialog({ first, onClose, onContinue }: Props) {
  const [picked, setPicked] = useState<File | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [method, setMethod] = useState<ExtractionMethod>(() => readPrefs().method);
  const [lang, setLang] = useState<Lang | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef<File | null>(null);
  const started = useRef(false);
  if (first && !started.current && typeof window !== "undefined") {
    started.current = true;
    queueMicrotask(() => void choose(first));
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    latest.current = file;
    setPicked(file);
    setChecked(null);
    setError(null);
    try {
      const result = await checkFile(file);
      if (latest.current === file) setChecked(result);
    } catch (err) {
      if (latest.current !== file) return;
      setPicked(null);
      setError(err instanceof Error ? err.message : "This file couldn't be opened.");
    }
  }

  return (
    <Dialog title="Upload a document" description="Add a PDF, DOC, DOCX or EPUB to start listening." onClose={onClose}>
      <input ref={input} type="file" accept={ACCEPT} className="hidden" aria-label="Choose a book file" onChange={(e) => (void choose(e.target.files?.[0]), (e.target.value = ""))} />
      <div
        onDragOver={(e) => (e.preventDefault(), setDragging(true))}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
        onDrop={(e) => (e.preventDefault(), e.stopPropagation(), setDragging(false), void choose(e.dataTransfer.files[0]))}
        className={cn("flex flex-col items-center rounded-xl border px-4 py-9 text-center transition-colors", dragging ? "border-accent bg-raised" : "border-line bg-canvas/40")}
      >
        <CloudUpload size={32} strokeWidth={1.6} />
        <p className="mt-4 font-medium">Drag and drop your file here</p>
        <p className="mt-1.5 text-muted">or <button type="button" className="link" onClick={() => input.current?.click()}>browse files</button></p>
        <p className="mt-4 text-sm text-muted">PDF, DOC, DOCX or EPUB, up to {MAX_MB} MB</p>
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {picked && (
        <div className="mt-4 flex items-center gap-3.5 rounded-lg border border-line bg-raised p-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-panel text-xs font-semibold">{FORMAT_LABELS[checked?.format ?? "pdf"] && (picked.name.split(".").pop() ?? "").slice(0, 4).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{picked.name}</p>
            <p className="text-sm text-muted" role="status">{fileSize(picked.size)}{checked ? (checked.pageCount ? `, ${checked.pageCount} ${checked.pageCount === 1 ? "page" : "pages"}` : "") : ", checking the file"}</p>
          </div>
          {checked ? <CircleCheck size={21} className="shrink-0 text-good" aria-label="Ready to upload" /> : <LoaderCircle size={20} className="shrink-0 animate-spin text-muted" />}
          <button type="button" className="btn btn-quiet btn-icon" aria-label="Remove file" onClick={() => ((latest.current = null), setPicked(null), setChecked(null))}><X size={18} /></button>
        </div>
      )}
      {checked?.format === "pdf" && (
        <fieldset className="mt-5">
          <legend className="text-sm font-medium">How to read the text</legend>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(["ebook", "standard", "gemini"] as const).map((id) => {
              const { name: label, hint } = METHODS[id];
              return (
              <label key={id} className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg border p-3", method === id ? "border-accent bg-raised" : "border-line hover:bg-raised/50")}>
                <input type="radio" name="method" className="mt-1 shrink-0 self-start accent-current" checked={method === id} onChange={() => setMethod(id)} />
                <span className="text-sm"><span className="font-medium">{label}</span><span className="mt-0.5 block text-muted">{hint}</span></span>
              </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {checked && (
        <label className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <span><span className="font-medium">Language</span><span className="mt-0.5 block text-muted">For a scanned book that isn&apos;t in English, choose it here.</span></span>
          <select aria-label="Book language" className="field w-44" value={lang ?? ""} onChange={(e) => setLang((e.target.value || null) as Lang | null)}>
            <option value="">Automatic</option>
            {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l].name}</option>)}
          </select>
        </label>
      )}
      <div className="mt-6 flex justify-end gap-2 border-t border-line pt-5">
        <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={!checked} onClick={() => checked && onContinue(checked, method, lang)}>Continue</button>
      </div>
    </Dialog>
  );
}
