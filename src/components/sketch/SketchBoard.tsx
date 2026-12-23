"use client";

import "@excalidraw/excalidraw/index.css";
import { useEffect, useRef, useState } from "react";
import { CaptureUpdateAction, Excalidraw, MainMenu, convertToExcalidrawElements, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";
import { Table2, Workflow, X } from "lucide-react";
import { useTheme } from "@/providers/ThemeProvider";
import { useStudyState } from "@/lib/study/store";

export type SketchInsert = { text: string; id: number };
type Skeleton = NonNullable<Parameters<typeof convertToExcalidrawElements>[0]>;

/** Excalidraw handles pen, touch, shapes, text, images and pasted screenshots. */
export default function SketchBoard({ bookId, insert, onClose }: { bookId: string; insert: SketchInsert | null; onClose: () => void }) {
  const { theme } = useTheme();
  const [saved, setSaved] = useStudyState<ExcalidrawInitialDataState | null>(bookId, "sketch", null);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  // The board hands over its controls before it has finished opening, and
  // anything added in between is wiped.
  function onApi(ready: ExcalidrawImperativeAPI) {
    const check = () => {
      if (gone.current) return;
      if (ready.getAppState().isLoading) setTimeout(check, 50);
      else setApi(ready);
    };
    setTimeout(check, 50);
  }
  const [table, setTable] = useState({ rows: 3, cols: 3 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const lastSaved = useRef<string | null>(null);
  const handled = useRef(0);
  const gone = useRef(false);

  // A newer copy from another device can arrive after the board has opened.
  useEffect(() => {
    if (!api || !saved || JSON.stringify(saved) === lastSaved.current) return;
    lastSaved.current = JSON.stringify(saved);
    api.addFiles(Object.values(saved.files ?? {}));
    api.updateScene({ elements: saved.elements ?? [], captureUpdate: CaptureUpdateAction.NEVER });
  }, [api, saved]);

  useEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    pending.current?.();
  }, []);

  function add(skeleton: Skeleton) {
    if (!api) return;
    const { scrollX, scrollY, zoom, width, height } = api.getAppState();
    const fresh = convertToExcalidrawElements(skeleton);
    const xs = fresh.flatMap((e) => [e.x, e.x + e.width]);
    const ys = fresh.flatMap((e) => [e.y, e.y + e.height]);
    const dx = width / 2 / zoom.value - scrollX - (Math.min(...xs) + Math.max(...xs)) / 2;
    let dy = height / 2 / zoom.value - scrollY - (Math.min(...ys) + Math.max(...ys)) / 2;
    // Never land on top of existing work: go below it instead.
    const existing = api.getSceneElements();
    const inTheWay = existing.some((e) => e.x < Math.max(...xs) + dx && e.x + e.width > Math.min(...xs) + dx && e.y < Math.max(...ys) + dy && e.y + e.height > Math.min(...ys) + dy);
    if (inTheWay) dy = Math.max(...existing.map((e) => e.y + e.height)) + 48 - Math.min(...ys);
    const placed = fresh.map((e) => ({ ...e, x: e.x + dx, y: e.y + dy }));
    api.updateScene({
      elements: [...existing, ...placed],
      appState: { selectedElementIds: Object.fromEntries(placed.map((e) => [e.id, true as const])) },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    if (inTheWay) api.scrollToContent(placed, { fitToContent: false, animate: true });
  }

  useEffect(() => {
    if (!api || !insert || handled.current === insert.id) return;
    handled.current = insert.id;
    const width = 320;
    const lines = wrap(insert.text, 36);
    add([{ type: "rectangle", x: 0, y: 0, width, height: lines.length * 22 + 28, roundness: { type: 3 }, backgroundColor: "#fff3c4", fillStyle: "solid", strokeWidth: 1, roughness: 0, label: { text: lines.join("\n"), fontSize: 16, fontFamily: 2, textAlign: "left" } }] as Skeleton);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, insert]);

  function addTable() {
    const w = 130;
    const h = 44;
    const groupIds = [crypto.randomUUID()];
    add(Array.from({ length: table.rows * table.cols }, (_, i) => ({
      type: "rectangle", x: (i % table.cols) * w, y: Math.floor(i / table.cols) * h, width: w, height: h, groupIds, roughness: 0, strokeWidth: 1,
      ...(i < table.cols ? { backgroundColor: "#dbe7f1", fillStyle: "solid" } : {}),
      label: { text: i < table.cols ? `Column ${i + 1}` : " ", fontSize: 16, fontFamily: 2 },
    })) as Skeleton);
  }
  function addFlowchart() {
    const id = () => crypto.randomUUID();
    const [a, b, c, d] = [id(), id(), id(), id()];
    const box = { width: 170, height: 64, roughness: 0, strokeWidth: 1, fillStyle: "solid" };
    const arrow = (from: string, to: string, x: number, y: number, points: number[][], text?: string) => ({ type: "arrow", x, y, points, roughness: 0, strokeWidth: 1, start: { id: from }, end: { id: to }, ...(text ? { label: { text, fontSize: 14, fontFamily: 2 } } : {}) });
    add([
      { type: "ellipse", id: a, x: 0, y: 0, ...box, backgroundColor: "#d3efdf", label: { text: "Start", fontSize: 16, fontFamily: 2 } },
      { type: "rectangle", id: b, x: 0, y: 124, ...box, backgroundColor: "#dbe7f1", label: { text: "Step", fontSize: 16, fontFamily: 2 } },
      { type: "diamond", id: c, x: -10, y: 248, ...box, width: 190, height: 110, backgroundColor: "#fff3c4", label: { text: "Decision?", fontSize: 16, fontFamily: 2 } },
      { type: "rectangle", id: d, x: 0, y: 428, ...box, backgroundColor: "#dbe7f1", label: { text: "Result", fontSize: 16, fontFamily: 2 } },
      arrow(a, b, 85, 66, [[0, 0], [0, 56]]), arrow(b, c, 85, 190, [[0, 0], [0, 56]]), arrow(c, d, 85, 360, [[0, 0], [0, 66]], "Yes"),
    ] as Skeleton);
  }

  return (
    <section aria-label="Sketch board" className="sketch flex h-full min-h-0 flex-col bg-panel">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-raised px-3 py-1 text-sm">
        <span className="mr-auto font-semibold">Sketch board</span>
        <button className="btn btn-quiet min-h-8 px-2" onClick={addFlowchart}><Workflow size={16} />Flowchart</button>
        <button className="btn btn-quiet min-h-8 px-2" onClick={addTable}><Table2 size={16} />Table</button>
        {(["rows", "cols"] as const).map((k) => (
          <select key={k} aria-label={k === "rows" ? "Table rows" : "Table columns"} className="field min-h-8 px-1" value={table[k]} onChange={(e) => setTable({ ...table, [k]: Number(e.target.value) })}>
            {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} {k === "rows" ? "rows" : "columns"}</option>)}
          </select>
        ))}
        <button className="btn btn-quiet h-8 min-h-8 w-8 px-0" onClick={onClose} aria-label="Close sketch board"><X size={17} /></button>
      </div>
      <div className="min-h-0 flex-1 touch-none">
        <Excalidraw
          excalidrawAPI={onApi}
          theme={theme}
          initialData={saved ? { elements: saved.elements, files: saved.files, scrollToContent: true } : { appState: { currentItemFontFamily: 2, currentItemRoughness: 0 } }}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false } }}
          onChange={(elements, appState, files) => {
            if (timer.current) clearTimeout(timer.current);
            const save = () => {
              pending.current = null;
              const scene = JSON.parse(serializeAsJSON(elements, appState, files, "local")) as ExcalidrawInitialDataState;
              const slim = { elements: scene.elements, files: scene.files };
              const text = JSON.stringify(slim);
              if (text === lastSaved.current || (!saved && !elements.length)) return;
              lastSaved.current = text;
              setSaved(slim);
            };
            pending.current = save;
            timer.current = setTimeout(save, 700);
          }}
        >
          <MainMenu><MainMenu.DefaultItems.SaveAsImage /><MainMenu.DefaultItems.ClearCanvas /><MainMenu.DefaultItems.ChangeCanvasBackground /><MainMenu.DefaultItems.Help /></MainMenu>
        </Excalidraw>
      </div>
    </section>
  );
}

function wrap(text: string, width: number): string[] {
  const lines = [""];
  text.replace(/\s+/g, " ").slice(0, 1200).split(" ").forEach((w) => {
    const last = lines[lines.length - 1];
    if (last && last.length + w.length + 1 > width) lines.push(w);
    else lines[lines.length - 1] = last ? `${last} ${w}` : w;
  });
  return lines;
}
