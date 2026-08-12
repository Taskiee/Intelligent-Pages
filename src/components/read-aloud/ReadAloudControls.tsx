"use client";

import { READ_ALOUD_SPEEDS, type ReadAloudSpeed } from "@/hooks/useReadAloud";
import { cn } from "@/lib/utils";

const PALETTE = [
  { name: "Yellow", value: "#fde68a" },
  { name: "Blue", value: "#bfdbfe" },
  { name: "Green", value: "#bbf7d0" },
  { name: "Pink", value: "#fbcfe8" },
];

type Props = {
  isPlaying: boolean;
  isPaused: boolean;
  speed: ReadAloudSpeed;
  highlightColor: string;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onRewind: () => void;
  onSkipForward: () => void;
  onSpeedChange: (s: ReadAloudSpeed) => void;
  onColorChange: (c: string) => void;
};

export default function ReadAloudControls({
  isPlaying,
  isPaused,
  speed,
  highlightColor,
  onPlay,
  onPause,
  onResume,
  onStop,
  onRewind,
  onSkipForward,
  onSpeedChange,
  onColorChange,
}: Props) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white px-4 py-3 dark:border-neutral-700 dark:bg-neutral-900">
      <button onClick={onRewind} className="focus-ring rounded-md px-2 py-1.5 text-ink/70 hover:bg-paper dark:text-neutral-300 dark:hover:bg-neutral-800" title="Rewind 10s">
        ⟲ 10s
      </button>

      {!isPlaying && (
        <button onClick={onPlay} className="focus-ring rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90">
          ▶ Play
        </button>
      )}
      {isPlaying && !isPaused && (
        <button onClick={onPause} className="focus-ring rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90">
          ⏸ Pause
        </button>
      )}
      {isPlaying && isPaused && (
        <button onClick={onResume} className="focus-ring rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:bg-accent/90 dark:bg-accent-dark dark:hover:bg-accent-dark/90">
          ▶ Resume
        </button>
      )}
      <button onClick={onStop} className="focus-ring rounded-md px-3 py-1.5 text-sm text-ink/70 hover:bg-paper dark:text-neutral-300 dark:hover:bg-neutral-800">
        ■ Stop
      </button>
      <button onClick={onSkipForward} className="focus-ring rounded-md px-2 py-1.5 text-ink/70 hover:bg-paper dark:text-neutral-300 dark:hover:bg-neutral-800" title="Forward 10s">
        10s ⟳
      </button>

      <div className="ml-2 flex items-center gap-1 rounded-md bg-paper p-1 dark:bg-neutral-800">
        {READ_ALOUD_SPEEDS.map((s) => (
          <button
            key={s}
            onClick={() => onSpeedChange(s)}
            className={cn(
              "focus-ring rounded px-2 py-1 text-xs font-medium",
              s === speed ? "bg-white text-ink shadow-sm dark:bg-neutral-700 dark:text-neutral-100" : "text-ink/50 hover:text-ink dark:text-neutral-400 dark:hover:text-neutral-100"
            )}
          >
            {s}x
          </button>
        ))}
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {PALETTE.map((c) => (
          <button
            key={c.value}
            title={c.name}
            onClick={() => onColorChange(c.value)}
            className={cn(
              "focus-ring h-6 w-6 rounded-full border-2",
              highlightColor === c.value ? "border-ink dark:border-neutral-100" : "border-transparent"
            )}
            style={{ backgroundColor: c.value }}
          />
        ))}
      </div>
    </div>
  );
}
