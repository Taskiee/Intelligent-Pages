import type { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { TemplateId } from "@/hooks/useBoards";

export type Skeleton = NonNullable<Parameters<typeof convertToExcalidrawElements>[0]>;

export const TEMPLATES: { id: TemplateId; title: string; hint: string }[] = [
  { id: "blank", title: "Blank", hint: "An empty board" },
  { id: "flowchart", title: "Flowchart", hint: "Steps and decisions in order" },
  { id: "mindmap", title: "Mind map", hint: "Ideas around one topic" },
  { id: "table", title: "Table", hint: "Rows and columns to fill in" },
  { id: "compare", title: "Comparison", hint: "Two ideas side by side" },
  { id: "timeline", title: "Timeline", hint: "Events in sequence" },
];

const text = (t: string, size = 18) => ({ text: t, fontSize: size, fontFamily: 2 });
const flat = { roughness: 0, strokeWidth: 1, fillStyle: "solid" };
const BLUE = "#dbe7f1";
const GREEN = "#d3efdf";
const AMBER = "#fff3c4";
const ROSE = "#f8dbe2";
const line = (from: string, to: string, x: number, y: number, dx: number, dy: number, label?: string) => ({
  type: "arrow", x, y, points: [[0, 0], [dx, dy]], roughness: 0, strokeWidth: 1, start: { id: from }, end: { id: to }, ...(label ? { label: text(label, 14) } : {}),
});

export function tableShapes(rows: number, cols: number): Skeleton {
  const w = 140;
  const h = 46;
  const groupIds = [crypto.randomUUID()];
  return Array.from({ length: rows * cols }, (_, i) => ({
    type: "rectangle", x: (i % cols) * w, y: Math.floor(i / cols) * h, width: w, height: h, groupIds, ...flat,
    ...(i < cols ? { backgroundColor: BLUE } : {}), label: text(i < cols ? `Column ${i + 1}` : " ", 16),
  })) as Skeleton;
}

export function templateShapes(id: TemplateId): Skeleton {
  const key = crypto.randomUUID().slice(0, 8);
  const n = (s: string) => `${key}-${s}`;
  switch (id) {
    case "flowchart":
      return [
        { type: "ellipse", id: n("a"), x: 0, y: 0, width: 180, height: 68, ...flat, backgroundColor: GREEN, label: text("Start") },
        { type: "rectangle", id: n("b"), x: 0, y: 130, width: 180, height: 68, ...flat, backgroundColor: BLUE, label: text("Step") },
        { type: "diamond", id: n("c"), x: -15, y: 260, width: 210, height: 120, ...flat, backgroundColor: AMBER, label: text("Decision?") },
        { type: "rectangle", id: n("d"), x: 0, y: 450, width: 180, height: 68, ...flat, backgroundColor: BLUE, label: text("Result") },
        { type: "rectangle", id: n("e"), x: 300, y: 286, width: 180, height: 68, ...flat, backgroundColor: ROSE, label: text("Go back") },
        line(n("a"), n("b"), 90, 70, 0, 58), line(n("b"), n("c"), 90, 200, 0, 58), line(n("c"), n("d"), 90, 382, 0, 66, "Yes"), line(n("c"), n("e"), 197, 320, 100, 0, "No"),
      ] as Skeleton;
    case "mindmap": {
      const around = [[-300, -130, GREEN], [300, -130, BLUE], [-300, 130, AMBER], [300, 130, ROSE]] as const;
      return [
        { type: "ellipse", id: n("m"), x: -110, y: -50, width: 220, height: 100, ...flat, backgroundColor: "#ececec", label: text("Main idea", 20) },
        ...around.map(([x, y, backgroundColor], i) => ({ type: "rectangle", id: n(`${i}`), x: x - 85, y: y - 32, width: 170, height: 64, roundness: { type: 3 }, ...flat, backgroundColor, label: text(`Idea ${i + 1}`) })),
        ...around.map(([x, y], i) => line(n("m"), n(`${i}`), Math.sign(x) * 95, Math.sign(y) * 32, Math.sign(x) * 115, Math.sign(y) * 80)),
      ] as Skeleton;
    }
    case "compare":
      return ["First idea", "Second idea"].flatMap((title, i) => [
        { type: "rectangle", x: i * 320, y: 0, width: 300, height: 56, ...flat, backgroundColor: i ? AMBER : BLUE, label: text(title, 20) },
        { type: "rectangle", x: i * 320, y: 66, width: 300, height: 260, ...flat, label: { ...text("Points", 16), textAlign: "left", verticalAlign: "top" } },
      ]) as Skeleton;
    case "timeline":
      return [
        { type: "arrow", x: 0, y: 0, points: [[0, 0], [760, 0]], roughness: 0, strokeWidth: 2 },
        ...[0, 1, 2, 3].flatMap((i) => [
          { type: "ellipse", x: 70 + i * 180 - 8, y: -8, width: 16, height: 16, ...flat, backgroundColor: "#1e1e1e" },
          { type: "rectangle", x: 70 + i * 180 - 75, y: i % 2 ? 36 : -106, width: 150, height: 70, roundness: { type: 3 }, ...flat, backgroundColor: [BLUE, GREEN, AMBER, ROSE][i], label: text(`Event ${i + 1}`, 16) },
        ]),
      ] as Skeleton;
    case "table": return tableShapes(4, 3);
    default: return [];
  }
}
