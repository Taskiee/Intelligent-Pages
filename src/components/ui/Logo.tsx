"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Owl from "@/components/welcome/Owl";
import { NAME } from "@/lib/brand";
import { shuffled, type Act } from "@/lib/welcome";

/** How long one act lasts before the owl settles down again. */
const LASTS = 4200;

/** The owl on a teal circle that melts into whatever is behind it, with the name beside it.
 *  Press the owl and it does one of its four acts. It keeps still otherwise. */
export default function Logo({ href }: { href?: string }) {
  const [act, setAct] = useState<Act | null>(null);
  const queue = useRef<Act[]>([]);
  const last = useRef<Act>();
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function perform() {
    if (!queue.current.length) queue.current = shuffled(last.current);
    last.current = queue.current.shift()!;
    setAct(last.current);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAct(null), LASTS);
  }
  return (
    <span className="relative inline-flex items-center gap-2 text-lg font-bold tracking-tight">
      <button type="button" onClick={perform} aria-label="Play with the owl" className="owl-logo relative z-10 size-10 shrink-0 rounded-full" data-busy={act ? "" : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-owl-round.svg" alt="" width={40} height={40} className={act ? "invisible" : undefined} />
        {act && <span key={act} className="owl-logo-big"><Owl act={act} viewBox="-59.7 -31 330 330" className="size-full overflow-visible" /></span>}
      </button>
      {href ? <Link href={href} className="rounded">{NAME}</Link> : NAME}
    </span>
  );
}
