// A business's part of the day's agent money. It either shares what nobody has been given, drawn as the
// whole of that open to it, or has an amount of its own, drawn as a fill with a handle. Nothing changes
// until the person presses yes on the sentence that says what will.

import { useRef } from "react";

export const dollars = (n: number) => `$${n.toFixed(2)}`;
const STEP = 0.25;

export function Money({ name, value, was, daily, free, sharing, spent, inline, short, onChange }: { name: string; value: number; was: number; daily: number; free: number; sharing: number; spent: number; inline?: boolean; short?: boolean; onChange: (usd: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const at = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (box) onChange(Math.round((Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * daily) / STEP) * STEP);
  };
  const part = (n: number) => (daily > 0 ? Math.min(100, (n / daily) * 100) : 0);
  // Its own to start from: an even part of what's still shared.
  const even = Math.min(daily, Math.max(STEP, Math.floor(free / Math.max(1, sharing) / STEP) * STEP));
  const link = "shrink-0 rounded-item text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2";
  return (
    <div className={inline ? "flex min-w-0 items-center gap-3" : "min-w-0"}>
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={`Agent money a day for ${name}`}
        aria-valuemin={0}
        aria-valuemax={daily}
        aria-valuenow={value}
        aria-valuetext={value ? `${dollars(value)} a day of its own` : `shares ${dollars(free)} a day`}
        onPointerDown={(e) => {
          held.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          at(e.clientX);
        }}
        onPointerMove={(e) => held.current && at(e.clientX)}
        onPointerUp={() => (held.current = false)}
        onPointerCancel={() => (held.current = false)}
        onKeyDown={(e) => {
          const by = e.key === "ArrowRight" || e.key === "ArrowUp" ? STEP : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -STEP : 0;
          if (!by) return;
          e.preventDefault();
          onChange(Math.min(daily, Math.max(0, (value || (by > 0 ? even - STEP : STEP)) + by)));
        }}
        className={`${short ? "w-24 shrink-0 " : inline ? "w-36 shrink-0 " : ""}group relative flex h-7 cursor-ew-resize touch-none items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:h-11`}
      >
        {value ? (
          <span className="relative h-1.5 w-full rounded-full bg-foreground/10">
            <span className="absolute inset-y-0 left-0 rounded-full bg-foreground" style={{ width: `${part(value)}%` }} />
            <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-background shadow-card ring-1 ring-foreground/40 group-hover:ring-foreground" style={{ left: `${part(value)}%` }} />
          </span>
        ) : (
          // Open to it, not set aside for it: an outline as long as what's shared, never an empty bar.
          <span className="h-2 rounded-full border border-dashed border-foreground/40 bg-foreground/10" style={{ width: `${part(free)}%`, minWidth: free ? 8 : 0 }} />
        )}
      </div>
      <div className="min-w-0 text-xs tabular-nums">
        <p className={`truncate ${value !== was ? "font-medium" : ""}`}>{value ? `${dollars(value)} a day, its own` : short ? "shared" : sharing > 1 ? `Shares ${dollars(free)} with ${sharing - 1} ${sharing === 2 ? "other" : "others"}` : `Has ${dollars(free)} to itself`}</p>
        <p className="flex items-baseline gap-2">
          <button type="button" aria-label={value ? `Put ${name} back in the shared money` : `Set its own amount for ${name}`} disabled={!value && free < STEP} onClick={() => onChange(value ? 0 : even)} className={`${link} disabled:hidden`}>
            {value ? "Share again" : "Set its own"}
          </button>
          {!short && <span className="truncate text-muted-foreground">{dollars(spent)} in 30 days</span>}
        </p>
      </div>
    </div>
  );
}
