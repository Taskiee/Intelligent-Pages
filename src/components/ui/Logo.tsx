import { NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** The owl on its teal tile, which reads on both light and dark, with the name beside it. */
export default function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-lg font-bold tracking-tight", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-owld.svg" alt="" width={size} height={size} />
      {NAME}
    </span>
  );
}
