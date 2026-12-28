"use client";

import { useEffect, useState } from "react";
import type { Improving } from "@/hooks/useBook";
import type { ExtractionMethod } from "@/lib/document/model";

const span = (pages: number[]) => (pages.length > 1 ? `pages ${pages[0]} to ${pages[pages.length - 1]}` : `page ${pages[0]}`);

/** One line on what AI is doing with the book. You can read and listen throughout. */
export default function ImproveStatus({ improving: { status, retry }, pageNumber, version }: { improving: Improving; pageNumber: number; /** The version of the page on show. */ version?: ExtractionMethod }) {
  const retryAt = status?.problem?.retryAt ?? null;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (retryAt === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [retryAt]);
  if (!status) return null;
  const count = `${status.ready} of ${status.total}`;
  // Gemini isn't there yet, so say what is being read instead.
  const standIn = status.method === "gemini" && version && version !== "gemini" ? ` This is the ${version === "ebook" ? "Ebook" : "Standard"} version.` : "";
  if (status.refused.includes(pageNumber) && version !== "gemini") return <p role="status">Gemini won&apos;t copy this page, because it matches a published book.{standIn}</p>;
  if (status.problem) {
    const left = Math.max(0, Math.ceil(((retryAt ?? 0) - now) / 1000));
    return (
      <p role="status">
        {status.problem.message}{standIn} {retryAt === null ? `${count} pages improved.` : now > 0 && <span aria-hidden>Trying again{left > 0 ? ` in ${left > 90 ? `${Math.round(left / 60)} minutes` : `${left} seconds`}` : ""}.</span>}{" "}
        {retryAt !== null && <button className="link" onClick={retry}>Try now</button>}
      </p>
    );
  }
  if (status.ready >= status.total) return <p role="status">{status.total > 1 ? "Pages improved by AI" : "Page improved by AI"}</p>;
  return <p role="status" title={`${status.read} of ${status.total} pages have their own text ready`}>{status.working.length ? `AI is on ${status.working.includes(pageNumber) ? "this page" : span(status.working)}. ` : ""}{count} ready{standIn && `.${standIn}`}</p>;
}
