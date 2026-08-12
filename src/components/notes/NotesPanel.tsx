"use client";

import { useCallback, useRef, useState } from "react";
import RichTextEditor from "./RichTextEditor";
import { exportNotesToDocx, exportNotesToTxt } from "@/lib/notes/docxExport";
import { cn } from "@/lib/utils";

type Props = {
  title: string;
  html: string;
  status: string;
  onChange: (html: string) => void;
  editorRef: React.RefObject<HTMLDivElement>;
  /** When true, renders docked (Focus Mode) instead of floating/draggable/resizable. */
  docked?: boolean;
  /** Floating mode only: closes the panel (and, in the reader, turns Notes Mode off). */
  onClose?: () => void;
};

const DEFAULT_SIZE = { width: 380, height: 480 };
const DEFAULT_POS = { x: 40, y: 100 };

export default function NotesPanel({ title, html, status, onChange, editorRef, docked, onClose }: Props) {
  const [pos, setPos] = useState(DEFAULT_POS);
  const [size, setSize] = useState(DEFAULT_SIZE);
  const [collapsed, setCollapsed] = useState(false);
  const dragState = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeState = useRef<{ startX: number; startY: number; origW: number; origH: number; edge: string } | null>(
    null
  );

  const onDragStart = useCallback(
    (e: React.MouseEvent) => {
      dragState.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
      function onMove(ev: MouseEvent) {
        if (!dragState.current) return;
        setPos({
          x: dragState.current.origX + (ev.clientX - dragState.current.startX),
          y: dragState.current.origY + (ev.clientY - dragState.current.startY),
        });
      }
      function onUp() {
        dragState.current = null;
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      }
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [pos]
  );

  const onResizeStart = useCallback(
    (edge: string) => (e: React.MouseEvent) => {
      e.stopPropagation();
      resizeState.current = { startX: e.clientX, startY: e.clientY, origW: size.width, origH: size.height, edge };
      function onMove(ev: MouseEvent) {
        if (!resizeState.current) return;
        const dx = ev.clientX - resizeState.current.startX;
        const dy = ev.clientY - resizeState.current.startY;
        setSize({
          width: Math.max(280, resizeState.current.origW + (resizeState.current.edge.includes("e") ? dx : 0)),
          height: Math.max(200, resizeState.current.origH + (resizeState.current.edge.includes("s") ? dy : 0)),
        });
      }
      function onUp() {
        resizeState.current = null;
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      }
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [size]
  );

  const body = (
    <>
      <div
        onMouseDown={docked ? undefined : onDragStart}
        className={cn(
          "flex items-center justify-between border-b border-line bg-paper px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800",
          !docked && "cursor-move"
        )}
      >
        <span className="text-sm font-medium text-ink dark:text-neutral-100">{title}</span>
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink/40 dark:text-neutral-500">
            {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : ""}
          </span>
          <button
            onClick={() => exportNotesToDocx(html, title)}
            className="focus-ring rounded px-1.5 py-0.5 text-xs text-ink/60 hover:bg-white dark:text-neutral-400 dark:hover:bg-neutral-700"
          >
            .docx
          </button>
          <button
            onClick={() => exportNotesToTxt(html, title)}
            className="focus-ring rounded px-1.5 py-0.5 text-xs text-ink/60 hover:bg-white dark:text-neutral-400 dark:hover:bg-neutral-700"
          >
            .txt
          </button>
          {!docked && (
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="focus-ring rounded px-1.5 py-0.5 text-xs text-ink/60 hover:bg-white dark:text-neutral-400 dark:hover:bg-neutral-700"
              title={collapsed ? "Expand" : "Minimize"}
            >
              {collapsed ? "▢" : "—"}
            </button>
          )}
          {!docked && onClose && (
            <button
              onClick={onClose}
              className="focus-ring rounded px-1.5 py-0.5 text-xs text-ink/60 hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950 dark:hover:text-red-400"
              title="Close notes"
            >
              ✕
            </button>
          )}
        </div>
      </div>
      {!collapsed && (
        <RichTextEditor ref={editorRef} html={html} onChange={onChange} className="min-h-0 flex-1" />
      )}
    </>
  );

  if (docked) {
    return (
      <div className="flex h-full flex-col overflow-hidden rounded-lg border border-line bg-white dark:border-neutral-700 dark:bg-neutral-900">
        {body}
      </div>
    );
  }

  return (
    <div
      className="fixed z-40 flex flex-col overflow-hidden rounded-lg border border-line bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
      style={{ left: pos.x, top: pos.y, width: size.width, height: collapsed ? "auto" : size.height }}
    >
      {body}
      {!collapsed && (
        <>
          <div onMouseDown={onResizeStart("e")} className="absolute right-0 top-0 h-full w-1.5 cursor-ew-resize" />
          <div onMouseDown={onResizeStart("s")} className="absolute bottom-0 left-0 h-1.5 w-full cursor-ns-resize" />
          <div onMouseDown={onResizeStart("se")} className="absolute bottom-0 right-0 h-3 w-3 cursor-nwse-resize" />
        </>
      )}
    </div>
  );
}
