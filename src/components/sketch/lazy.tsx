"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { boardPlace } from "@/hooks/useBoards";
import { useStudyReady, useStudyState } from "@/lib/study/store";
import type SketchBoard from "./SketchBoard";

const opening = () => <p className="p-4 text-sm text-muted" role="status">Opening the sketch board</p>;

/** The board is large, so it loads only when opened. */
const LazySketchBoard = dynamic(() => {
  // Read by the board as it loads, so its fonts come from this site.
  (window as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = "/excalidraw/";
  return import("./SketchBoard");
}, { ssr: false, loading: opening });

/** Waits for the saved drawing, so a board never opens blank and then jumps. */
export default function Board(props: ComponentProps<typeof SketchBoard>) {
  const { scope, key } = boardPlace(props.boardId);
  useStudyState<unknown>(scope, key, null);
  return useStudyReady(scope, key) ? <LazySketchBoard {...props} /> : opening();
}
