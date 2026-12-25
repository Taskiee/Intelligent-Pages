/** How much of the daily goal is done. */
export default function Ring({ value, of, size, width, children }: { value: number; of: number; size: number; width: number; children?: React.ReactNode }) {
  const r = (size - width) / 2;
  const length = 2 * Math.PI * r;
  const part = Math.min(1, value / of);
  return (
    <span role="img" aria-label={`${value} of ${of} points today`} className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={width} className="stroke-raised" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={width} strokeLinecap="round" strokeDasharray={length} strokeDashoffset={length * (1 - part)} className={`transition-[stroke-dashoffset] duration-700 ease-out ${part >= 1 ? "stroke-good" : "stroke-mark"} ${part ? "" : "opacity-0"}`} />
      </svg>
      {children}
    </span>
  );
}
