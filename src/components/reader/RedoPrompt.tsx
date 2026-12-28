import type { useRedo } from "@/hooks/useBook";

/** Shown on switching to Gemini when the page was read before. */
export default function RedoPrompt({ page, onNo, onYes }: { page: number; onNo: () => void; onYes: () => void }) {
  return (
    <div role="dialog" aria-label="Redo extraction" className="absolute left-3 top-14 z-30 w-[280px] max-w-[calc(100%-24px)] animate-[rise_.22s_ease-out] rounded-xl border border-line bg-raised p-3.5 shadow-2xl">
      <h3 className="font-semibold">Redo extraction?</h3>
      <p className="mt-1 text-sm text-muted">Page {page} is already saved. Gemini can read it again.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn flex-1 px-2 text-sm" onClick={onNo}>No, I&apos;m fine</button>
        <button type="button" className="btn btn-primary flex-1 px-2 text-sm" onClick={onYes}>Retry now</button>
      </div>
    </div>
  );
}

/** How a redo is going. Otherwise the usual status, with a way to redo this page. */
export function RedoStatus({ redoing: { redo, start, clear }, pageNumber, ready, children }: { redoing: ReturnType<typeof useRedo>; pageNumber: number; ready: boolean; children: React.ReactNode }) {
  if (redo?.page === pageNumber) {
    if (redo.state === "failed") return <p role="status">{redo.message} Your saved version is unchanged. <button type="button" className="link" onClick={clear}>OK</button></p>;
    return <p role="status">{redo.state === "working" ? "Gemini is reading this page again" : "Gemini is busy. Trying again in a moment"}</p>;
  }
  return <div className="flex items-center justify-end gap-3">{children}{ready && <button type="button" className="link shrink-0" onClick={() => void start(pageNumber)}>Redo page</button>}</div>;
}
