import { NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** The owl on a teal circle that melts into whatever is behind it, with the name beside it. */
export default function Logo({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-lg font-bold tracking-tight", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-owld-round.svg" alt="" width={size} height={size} />
      {NAME}
    </span>
  );
}
