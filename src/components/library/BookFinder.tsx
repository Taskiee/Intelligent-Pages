"use client";

import { Search } from "lucide-react";
import { NO_FILTER, isFiltering, type Finder } from "@/lib/library";

/** Search box with the choices that narrow or order the books. */
export default function BookFinder({ value, onChange }: { value: Finder; onChange: (next: Finder) => void }) {
  const set = (key: keyof Finder) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...value, [key]: e.target.value });
  return (
    <div role="search" className="flex flex-wrap items-center gap-2">
      <label className="relative w-full sm:w-auto sm:min-w-64 sm:flex-1">
        <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input type="search" aria-label="Search your books" placeholder="Search books and PDFs" value={value.query} onChange={set("query")} className="field min-h-11 w-full !pl-10" />
      </label>
      <select aria-label="Type" value={value.format} onChange={set("format")} className="field min-h-11 min-w-0 flex-1 basis-0 max-sm:px-2 max-sm:text-sm sm:flex-none sm:basis-auto"><option value="">All types</option><option value="pdf">PDF</option><option value="epub">EPUB</option><option value="word">Word</option></select>
      <select aria-label="Progress" value={value.progress} onChange={set("progress")} className="field min-h-11 min-w-0 flex-1 basis-0 max-sm:px-2 max-sm:text-sm sm:flex-none sm:basis-auto"><option value="">Any progress</option><option value="new">Not started</option><option value="reading">Reading</option><option value="finished">Finished</option></select>
      <select aria-label="Sort by" value={value.sort} onChange={set("sort")} className="field min-h-11 min-w-0 flex-1 basis-0 max-sm:px-2 max-sm:text-sm sm:flex-none sm:basis-auto"><option value="opened">Last opened</option><option value="added">Newest first</option><option value="title">Name</option><option value="long">Longest first</option></select>
      {isFiltering(value) && <button className="btn btn-quiet min-h-11" onClick={() => onChange(NO_FILTER)}>Clear</button>}
    </div>
  );
}
