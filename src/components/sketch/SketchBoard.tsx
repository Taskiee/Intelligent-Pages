"use client";

import "@excalidraw/excalidraw/index.css";
import { useEffect, useRef, useState } from "react";
import { CaptureUpdateAction, Excalidraw, convertToExcalidrawElements, exportToCanvas, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";
import { ArrowUpRight, Circle, Diamond, Eraser, Hand, Image as ImageIcon, Maximize, Minus, MousePointer2, PenLine, Plus, Redo2, SlidersHorizontal, Square, Table2, Trash2, Type, Undo2, Workflow, X } from "lucide-react";
import Menu, { MenuItem } from "@/components/ui/Menu";
import { boardPlace, type TemplateId } from "@/hooks/useBoards";
import { useStudyState } from "@/lib/study/store";
import { cn } from "@/lib/utils";
import { useTheme } from "@/providers/ThemeProvider";
import { tableShapes, templateShapes, type Skeleton } from "./templates";

export type SketchInsert = { text: string; id: number };
type Props = {
  boardId: string;
  insert: SketchInsert | null;
  seed?: TemplateId;
  pen?: boolean;
  onClose?: () => void;
  /** Called after each save with a small picture of the board. */
  onSaved: (thumb: string | null) => void;
};
type Tool = "selection" | "hand" | "freedraw" | "text" | "image" | "rectangle" | "ellipse" | "diamond" | "arrow" | "line" | "eraser";

const COLORS = [["Black", "#1e1e1e"], ["Grey", "#868e96"], ["Red", "#e03131"], ["Orange", "#e8590c"], ["Yellow", "#f08c00"], ["Green", "#2f9e44"], ["Blue", "#1971c2"], ["Purple", "#6741d9"]];
const FILLS = [["No fill", "transparent"], ["Grey", "#ececec"], ["Rose", "#f8dbe2"], ["Orange", "#ffe3cc"], ["Yellow", "#fff3c4"], ["Green", "#d3efdf"], ["Blue", "#dbe7f1"], ["Purple", "#e5dbff"]];

/** Pen thicknesses: what the board draws with, and the size of the circle that stands for it. */
const PENS = [["Extra thin", 0.5, 5], ["Thin", 1, 9], ["Medium", 2, 14], ["Thick", 4, 20], ["Extra thick", 8, 28]] as const;
const PEN_KEY = "vbr:pen-width";
const isPen = (width: number) => PENS.some((p) => p[1] === width);

/** Excalidraw does the drawing, pen and touch input. The toolbar around it is ours. */
export default function SketchBoard({ boardId, insert, seed, pen, onClose, onSaved }: Props) {
  const { theme } = useTheme();
  const { scope, key } = boardPlace(boardId);
  const [saved, setSaved] = useStudyState<ExcalidrawInitialDataState | null>(scope, key, null);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [tool, setTool] = useState<Tool>("selection");
  const [selected, setSelected] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [penWidth, setPenWidth] = useState(2);
  /** Thickness of the handwriting that's selected. Null when none is, 0 when it's mixed. */
  const [inkWidth, setInkWidth] = useState<number | null>(null);
  /** The width for shapes, kept while the pen has its own. Null when the pen isn't in use. */
  const shapeWidth = useRef<number | null>(null);
  const given = useRef(0);
  const [state, setState] = useState<"saved" | "saving">("saved");
  const [stylePanel, setStylePanel] = useState(false);
  const root = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const lastSaved = useRef<string | null>(null);
  const handled = useRef(0);
  const gone = useRef(false);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (timer.current) clearTimeout(timer.current);
      pending.current?.();
    };
  }, []);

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

  // A newer copy from another device can arrive after the board has opened.
  useEffect(() => {
    if (!api || !saved || JSON.stringify(saved) === lastSaved.current) return;
    lastSaved.current = JSON.stringify(saved);
    api.addFiles(Object.values(saved.files ?? {}));
    api.updateScene({ elements: saved.elements ?? [], captureUpdate: CaptureUpdateAction.NEVER });
  }, [api, saved]);

  useEffect(() => {
    if (api) api.updateScene({ appState: { penMode: !!pen, penDetected: !!pen } });
  }, [api, pen]);

  useEffect(() => {
    try {
      const kept = Number(localStorage.getItem(PEN_KEY));
      if (isPen(kept)) setPenWidth(kept);
    } catch {
      // Storage is off, so the pen starts at medium.
    }
  }, []);
  // The library has one width for everything. The pen borrows it, so a thick pen doesn't mean thick boxes.
  useEffect(() => {
    if (!api) return;
    if (tool === "freedraw") {
      shapeWidth.current ??= api.getAppState().currentItemStrokeWidth;
      given.current = penWidth;
      api.updateScene({ appState: { currentItemStrokeWidth: penWidth } });
    } else if (shapeWidth.current !== null) {
      api.updateScene({ appState: { currentItemStrokeWidth: shapeWidth.current } });
      shapeWidth.current = null;
    }
  }, [api, tool, penWidth]);
  /** Sets the pen, or changes the handwriting that's selected. */
  function choosePen(width: number) {
    if (tool === "freedraw") {
      setPenWidth(width);
      try {
        localStorage.setItem(PEN_KEY, String(width));
      } catch {}
      return;
    }
    if (!api) return;
    const { selectedElementIds } = api.getAppState();
    api.updateScene({
      elements: api.getSceneElements().map((e) => (selectedElementIds[e.id] && e.type === "freedraw" ? { ...e, strokeWidth: width, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) } : e)),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }

  function add(skeleton: Skeleton) {
    if (!api || !skeleton.length) return;
    const { scrollX, scrollY, zoom: z, width, height } = api.getAppState();
    const fresh = convertToExcalidrawElements(skeleton);
    const xs = fresh.flatMap((e) => [e.x, e.x + e.width]);
    const ys = fresh.flatMap((e) => [e.y, e.y + e.height]);
    const dx = width / 2 / z.value - scrollX - (Math.min(...xs) + Math.max(...xs)) / 2;
    let dy = height / 2 / z.value - scrollY - (Math.min(...ys) + Math.max(...ys)) / 2;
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
    const tooTall = Math.max(...ys) - Math.min(...ys) > (height / z.value) * 0.9 || Math.max(...xs) - Math.min(...xs) > (width / z.value) * 0.9;
    if (inTheWay || tooTall) api.scrollToContent(placed, { fitToViewport: tooTall, viewportZoomFactor: 0.8, animate: true });
  }

  useEffect(() => {
    if (!api || !insert || handled.current === insert.id) return;
    handled.current = insert.id;
    const lines = wrap(insert.text, 36);
    add([{ type: "rectangle", x: 0, y: 0, width: 320, height: lines.length * 22 + 28, roundness: { type: 3 }, backgroundColor: "#fff3c4", fillStyle: "solid", strokeWidth: 1, roughness: 0, label: { text: lines.join("\n"), fontSize: 16, fontFamily: 2, textAlign: "left" } }] as Skeleton);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, insert]);
  useEffect(() => {
    if (api && seed && !api.getSceneElements().length) add(templateShapes(seed));
    // Only when the board first opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const pick = (type: Tool) => {
    api?.setActiveTool({ type });
    setTool(type);
  };
  /** Colours what is selected, and whatever is drawn next. */
  function paint(what: "fill" | "line" | "text", color: string) {
    if (!api) return;
    const { selectedElementIds } = api.getAppState();
    const all = api.getSceneElements();
    const inside = new Set(all.filter((e) => selectedElementIds[e.id]).flatMap((e) => [e.id, ...(e.boundElements ?? []).filter((b) => b.type === "text").map((b) => b.id)]));
    api.updateScene({
      elements: all.map((e) => {
        if (!inside.has(e.id) || (what === "text") !== (e.type === "text")) return e;
        const change = what === "fill" ? { backgroundColor: color, fillStyle: "solid" as const } : { strokeColor: color };
        return { ...e, ...change, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) };
      }),
      appState: {
        currentItemStrokeColor: what === "fill" ? api.getAppState().currentItemStrokeColor : color,
        currentItemBackgroundColor: what === "fill" ? color : api.getAppState().currentItemBackgroundColor,
        currentItemFillStyle: "solid",
      },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }
  function removeSelected() {
    if (!api) return;
    const { selectedElementIds } = api.getAppState();
    api.updateScene({
      elements: api.getSceneElements().filter((e) => !selectedElementIds[e.id] && !("containerId" in e && e.containerId && selectedElementIds[e.containerId])),
      appState: { selectedElementIds: {} },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }
  /** Undo lives in the library's own hidden footer, which has no other way in. */
  const press = (id: string) => root.current?.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.click();
  function zoomBy(step: number) {
    if (!api) return;
    const { zoom: z, scrollX, scrollY, width, height } = api.getAppState();
    const value = Math.min(4, Math.max(0.2, Math.round((z.value + step) * 10) / 10));
    // Keep the middle of the view still.
    api.updateScene({ appState: { zoom: { value: value as typeof z.value }, scrollX: scrollX + (width / 2) * (1 / value - 1 / z.value), scrollY: scrollY + (height / 2) * (1 / value - 1 / z.value) } });
  }

  const button = (type: Tool, label: string, icon: React.ReactNode) => (
    <button key={type} type="button" onClick={() => pick(type)} aria-pressed={tool === type} title={label} aria-label={label} className={cn("btn btn-quiet h-9 min-h-9 shrink-0 px-2.5", tool === type && "btn-on")}>{icon}<span className="hidden 2xl:inline">{label}</span></button>
  );
  const swatches = (label: string, options: string[][], what: "fill" | "line" | "text") => (
    <Menu label={label} buttonClass="btn btn-quiet h-9 min-h-9 shrink-0 px-2.5" panelClass="top-10 !min-w-0" icon={<>{label}</>}>
      {(close) => <div className="grid w-36 grid-cols-4 gap-1.5 p-1">{options.map(([name, color]) => <button key={color} type="button" aria-label={name} title={name} onClick={() => (paint(what, color), close())} className="h-7 w-7 rounded-md border border-line" style={{ background: color === "transparent" ? "linear-gradient(135deg,transparent 46%,#e03131 46%,#e03131 54%,transparent 54%)" : color }} />)}</div>}
    </Menu>
  );
  const shape = ["rectangle", "ellipse", "diamond", "arrow", "line"].includes(tool);

  return (
    <section ref={root} aria-label="Sketch board" data-style={stylePanel ? "open" : "closed"} className="sketch flex h-full min-h-0 flex-col bg-panel">
      <div role="toolbar" aria-label="Drawing tools" className="flex flex-wrap items-center gap-0.5 border-b border-line px-2 py-1.5">
        {button("selection", "Select", <MousePointer2 size={17} />)}
        {button("hand", "Move around", <Hand size={17} />)}
        {button("freedraw", "Pen", <PenLine size={17} />)}
        {button("eraser", "Eraser", <Eraser size={17} />)}
        {button("text", "Text", <Type size={17} />)}
        {button("image", "Image", <ImageIcon size={17} />)}
        <Menu label="Shapes" panelClass="top-10 !left-0 !right-auto" buttonClass={cn("btn btn-quiet h-9 min-h-9 shrink-0 px-2.5", shape && "btn-on")} icon={<><Square size={17} /><span className="hidden 2xl:inline">Shape</span></>}>
          {(close) => ([["rectangle", "Rectangle", Square], ["ellipse", "Circle", Circle], ["diamond", "Diamond", Diamond], ["arrow", "Arrow", ArrowUpRight], ["line", "Line", Minus]] as const).map(([type, label, Icon]) => <MenuItem key={type} onClick={() => (pick(type), close())}><Icon size={16} />{label}</MenuItem>)}
        </Menu>
        <Menu label="Table" panelClass="top-10 !left-0 !right-auto" buttonClass="btn btn-quiet h-9 min-h-9 shrink-0 px-2.5" icon={<><Table2 size={17} /><span className="hidden 2xl:inline">Table</span></>}>
          {(close) => <TableSize onPick={(r, c) => (add(tableShapes(r, c)), close())} />}
        </Menu>
        <button type="button" className="btn btn-quiet h-9 min-h-9 shrink-0 px-2.5" title="Flowchart" aria-label="Flowchart" onClick={() => add(templateShapes("flowchart"))}><Workflow size={17} /><span className="hidden 2xl:inline">Flowchart</span></button>
        <span className="mx-1 h-5 w-px bg-line" />
        <button type="button" className="btn btn-quiet h-9 min-h-9 w-9 px-0" aria-label="Undo" title="Undo" onClick={() => press("button-undo")}><Undo2 size={17} /></button>
        <button type="button" className="btn btn-quiet h-9 min-h-9 w-9 px-0" aria-label="Redo" title="Redo" onClick={() => press("button-redo")}><Redo2 size={17} /></button>
        <button type="button" className="btn btn-quiet h-9 min-h-9 w-9 px-0" aria-label="Delete selected" title="Delete selected" disabled={!selected} onClick={removeSelected}><Trash2 size={17} /></button>
        <span className="mx-1 h-5 w-px bg-line" />
        {swatches("Fill", FILLS, "fill")}{swatches("Border", COLORS, "line")}{swatches("Text colour", COLORS, "text")}
        <button type="button" className={cn("btn btn-quiet h-9 min-h-9 w-9 px-0", stylePanel && "btn-on")} aria-pressed={stylePanel} aria-label="More styles" title="More styles: line width, font size, layers" onClick={() => setStylePanel(!stylePanel)}><SlidersHorizontal size={17} /></button>
        {onClose && <button type="button" className="btn btn-quiet ml-auto h-9 min-h-9 w-9 px-0" onClick={onClose} aria-label="Close sketch board"><X size={17} /></button>}
      </div>
      <div className="relative min-h-0 flex-1 touch-none">
        <Excalidraw
          excalidrawAPI={onApi}
          theme={theme}
          gridModeEnabled
          initialData={{ ...(saved ? { elements: saved.elements, files: saved.files, scrollToContent: true } : {}), appState: { currentItemFontFamily: 2, currentItemRoughness: 0 } }}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false } }}
          onChange={(elements, appState, files) => {
            setTool(appState.activeTool.type as Tool);
            setSelected(Object.keys(appState.selectedElementIds).length);
            setZoom(appState.zoom.value);
            // Changed under More styles instead, so the circles follow.
            const width = appState.currentItemStrokeWidth;
            if (shapeWidth.current !== null && appState.activeTool.type === "freedraw" && width !== given.current && isPen(width)) setPenWidth(width);
            const ink = elements.filter((e) => e.type === "freedraw" && !e.isDeleted && appState.selectedElementIds[e.id]).map((e) => e.strokeWidth);
            setInkWidth(!ink.length ? null : ink.every((w) => w === ink[0]) ? ink[0] : 0);
            if (timer.current) clearTimeout(timer.current);
            const save = () => {
              pending.current = null;
              const scene = JSON.parse(serializeAsJSON(elements, appState, files, "local")) as ExcalidrawInitialDataState;
              const slim = { elements: scene.elements, files: scene.files };
              const text = JSON.stringify(slim);
              if (text !== lastSaved.current && (lastSaved.current || elements.length)) {
                lastSaved.current = text;
                setSaved(slim);
                void picture(elements, files).then((thumb) => onSavedRef.current(thumb));
              }
              if (!gone.current) setState("saved");
            };
            pending.current = save;
            timer.current = setTimeout(save, 700);
          }}
          onPointerUpdate={({ button: b }) => b === "down" && setState("saving")}
        />
        {(tool === "freedraw" || inkWidth !== null) && (
          <div role="group" aria-label="Pen thickness" className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-line bg-panel p-1 shadow-lg">
            {PENS.map(([name, width, dot]) => {
              const on = (tool === "freedraw" ? penWidth : inkWidth) === width;
              return <button key={name} type="button" aria-label={name} title={name} aria-pressed={on} onClick={() => choosePen(width)} className={cn("flex size-11 touch-manipulation items-center justify-center rounded-full", on ? "bg-accent" : "hover:bg-raised")}><span className={cn("rounded-full", on ? "bg-on-accent" : "bg-ink")} style={{ width: dot, height: dot }} /></button>;
            })}
          </div>
        )}
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center rounded-lg border border-line bg-panel shadow-lg">
          <button type="button" className="btn btn-quiet btn-icon" aria-label="Zoom out" onClick={() => zoomBy(-0.1)}><Minus size={16} /></button>
          <span className="w-12 text-center text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" className="btn btn-quiet btn-icon" aria-label="Zoom in" onClick={() => zoomBy(0.1)}><Plus size={16} /></button>
          <button type="button" className="btn btn-quiet border-l-line" onClick={() => api?.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.8, animate: true })}><Maximize size={15} />Fit</button>
        </div>
      </div>
      <div className="flex justify-between border-t border-line px-4 py-1.5 text-xs text-muted"><span>{selected ? `${selected} selected` : "Nothing selected"}</span><span role="status">{state === "saving" ? "Saving" : "Saved"}</span></div>
    </section>
  );
}

function TableSize({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const select = (label: string, value: number, set: (n: number) => void) => <label className="flex items-center justify-between gap-3 text-sm">{label}<select className="field min-h-8" value={value} onChange={(e) => set(Number(e.target.value))}>{[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}</select></label>;
  return <div className="space-y-2 p-2">{select("Rows", rows, setRows)}{select("Columns", cols, setCols)}<button type="button" className="btn btn-primary w-full" onClick={() => onPick(rows, cols)}>Add table</button></div>;
}

type ExportArgs = Parameters<typeof exportToCanvas>[0];
async function picture(elements: ExportArgs["elements"], files: ExportArgs["files"]): Promise<string | null> {
  const shown = (elements as readonly ExcalidrawElement[]).filter((e) => !e.isDeleted);
  if (!shown.length) return null;
  try {
    const canvas = await exportToCanvas({ elements: shown, files, exportPadding: 24, maxWidthOrHeight: 440, appState: { exportBackground: true, viewBackgroundColor: "#ffffff" } });
    return canvas.toDataURL("image/jpeg", 0.7);
  } catch {
    return null;
  }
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
