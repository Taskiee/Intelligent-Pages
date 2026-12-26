import { FORMAT_LABELS } from "@/lib/document/model";
import type { Book } from "@/lib/types/database.types";
import { cn } from "@/lib/utils";

// Quiet binding colours for books without a picture, chosen by title so a book always looks the same.
const CLOTH = ["#33424f", "#4a3b46", "#3a4a3d", "#53422f", "#3a3f58", "#533a3c"];

/** The first page as printed, or a plain title cover for formats without fixed pages. */
export default function Cover({ book, className, wide }: { book: Book; className?: string; wide?: boolean }) {
  if (book.thumbnail_url?.startsWith("data:image/"))
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={book.thumbnail_url} alt="" className={cn("border border-line bg-white object-cover object-top", className)} />;
  const cloth = CLOTH[[...book.title].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % CLOTH.length];
  return (
    <div aria-hidden className={cn("flex flex-col justify-between overflow-hidden text-white", wide ? "p-3 sm:p-4" : "p-3", className)} style={{ background: cloth }}>
      <span className={cn("break-words font-serif font-semibold leading-snug", wide ? "line-clamp-2 pr-9 text-sm sm:line-clamp-3 sm:pr-10 sm:text-lg" : "line-clamp-5 text-sm")}>{book.title}</span>
      <span className="text-xs text-white/75">{FORMAT_LABELS[book.format] ?? "PDF"}</span>
    </div>
  );
}
