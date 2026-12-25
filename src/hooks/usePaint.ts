"use client";

import { useEffect } from "react";
import { findQuote } from "@/lib/document/marks";

type Quote = { text: string; before?: string };
type Registry = Map<string, unknown>;

/**
 * Colours passages with the browser's own highlighter, which leaves the text
 * itself alone, so it never clashes with the sentence being read.
 */
export function usePaint(box: React.RefObject<HTMLElement | null>, name: string, quotes: Quote[], redraw: unknown) {
  useEffect(() => {
    const registry = (CSS as unknown as { highlights?: Registry }).highlights;
    const Paint = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    const root = box.current;
    if (!registry || !Paint || !root) return;
    registry.delete(name);
    if (!quotes.length) return;
    const draw = () => {
      const { text, nodes } = textOf(root);
      const ranges = quotes.flatMap((q) => {
        const at = findQuote(text, q.text, q.before);
        return at ? [rangeAt(nodes, at.start, at.end)] : [];
      });
      if (ranges.length) registry.set(name, new Paint(...ranges));
    };
    draw();
    return () => void registry.delete(name);
  }, [box, name, quotes, redraw]);
}

type Piece = { node: Text; from: number };
export function textOf(root: HTMLElement): { text: string; nodes: Piece[] } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Piece[] = [];
  let text = "";
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if ((n.parentElement as HTMLElement).closest("[data-ui]")) continue;
    nodes.push({ node: n as Text, from: text.length });
    text += n.nodeValue;
  }
  return { text, nodes };
}
function rangeAt(nodes: Piece[], start: number, end: number): Range {
  const range = document.createRange();
  const find = (at: number, edge: boolean) => {
    let i = nodes.length - 1;
    while (i > 0 && (edge ? nodes[i].from >= at : nodes[i].from > at)) i--;
    return { node: nodes[i].node, offset: Math.min(nodes[i].node.length, at - nodes[i].from) };
  };
  const a = find(start, false);
  const b = find(end, true);
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  return range;
}
/** The words just before a selection, to tell repeated phrases apart. */
export function wordsBefore(root: HTMLElement, selection: Range): string {
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(selection.startContainer, selection.startOffset);
  return r.toString().slice(-40);
}
