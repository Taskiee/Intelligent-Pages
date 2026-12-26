"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const VIDEOS = "/study";
/** The page this tab was last fully loaded on. Its security headers stay in force until the next full load. */
const loadedOn = typeof window === "undefined" ? "" : window.location.pathname;

/**
 * Fast narration needs the browser to shut out other sites' frames, and
 * YouTube's player is one. So the two live on pages with different headers,
 * and moving between them takes a full load.
 */
export default function Isolation() {
  const pathname = usePathname();
  useEffect(() => {
    const toVideos = pathname === VIDEOS && loadedOn !== VIDEOS && window.crossOriginIsolated;
    const toBook = pathname.startsWith("/book/") && loadedOn === VIDEOS && !window.crossOriginIsolated;
    if (toVideos || toBook) window.location.reload();
  }, [pathname]);
  return null;
}
