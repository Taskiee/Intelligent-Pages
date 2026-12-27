import { Lightbulb, NotebookPen, Shapes, Trash2, Volume2 } from "lucide-react";
import { MARK_COLORS, type MarkColor, type MarkKey } from "@/lib/document/marks";
import { cn } from "@/lib/utils";

export type MenuSpot = { x: number; y: number; above: boolean };
type Props = {
  spot: MenuSpot;
  names: MarkKey;
  /** The colour it already has, if it's highlighted. */
  color: MarkColor | null;
  onColor: (c: MarkColor) => void;
  onRemove: () => void;
  onListen?: () => void;
  onNote: () => void;
  onExplain: () => void;
  onSketch?: () => void;
  /** Notes are open, so adding to them comes first. */
  noting: boolean;
};

/** What can be done with a selected or highlighted passage. */
export default function MarkMenu({ spot, names, color, onColor, onRemove, onListen, onNote, onExplain, onSketch, noting }: Props) {
  const act = "btn btn-quiet min-h-10 flex-1 gap-1.5 px-1.5 text-sm";
  return (
    <div role="group" aria-label={color ? "Highlighted passage" : "Selected passage"} data-menu onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.stopPropagation()}
      className={cn("absolute z-20 w-[336px] max-w-[calc(100%-8px)] -translate-x-1/2 rounded-xl border border-line bg-raised p-1.5 font-sans shadow-2xl", spot.above && "-translate-y-full")} style={{ left: spot.x, top: spot.y }}>
      <div className="grid grid-cols-5">
        {MARK_COLORS.map((c) => (
          <button key={c} type="button" onClick={() => onColor(c)} aria-pressed={color === c} aria-label={`Highlight as ${names[c]}`} title={names[c]} className={cn("flex min-w-0 touch-manipulation flex-col items-center gap-1.5 rounded-lg px-0.5 pb-1.5 pt-2.5 hover:bg-ink/5", color === c && "bg-ink/10")}>
            <span className={cn("size-7 rounded-full", color === c && "ring-2 ring-ink ring-offset-2 ring-offset-raised")} style={{ background: `rgb(var(--hl-${c}))` }} />
            <span className="w-full line-clamp-2 break-words text-center text-xs leading-tight">{names[c]}</span>
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex border-t border-line pt-1.5">
        {onListen && <button type="button" className={act} onClick={onListen}><Volume2 size={16} />Listen</button>}
        <button type="button" className={cn(act, noting && "btn-primary")} onClick={onNote}><NotebookPen size={16} />{noting ? "Add to notes" : "Note"}</button>
        <button type="button" className={act} onClick={onExplain}><Lightbulb size={16} />Explain</button>
        {onSketch && <button type="button" className={act} onClick={onSketch}><Shapes size={16} />Sketch</button>}
      </div>
      {color && <button type="button" className="btn btn-quiet mt-1 min-h-10 w-full text-danger" onClick={onRemove}><Trash2 size={16} />Remove highlight</button>}
    </div>
  );
}
