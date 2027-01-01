// The days a business has had, to drag back through: a ruler with what each brought in standing on it and a
// mark where something changed (after Timeline Scrubber on 21st.dev). The picture over it becomes that day's.

import { useEffect, useState } from "react";
import { addDays, shortDay } from "@core/dates.ts";
import { cash } from "@core/operating.ts";
import { cn } from "@/lib/utils";

export interface Days {
  from: string;
  to: string;
  days: { day: string; in: number; came: number; says: string[] }[];
}
const between = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const SETTLE = 120;

export function Time({ days, day, unit, onDay }: { days: Days; day: string | null; unit: string; onDay: (d: string | null) => void }) {
  const last = between(days.from, days.to);
  const [held, setHeld] = useState<number | null>(null);
  const at = held ?? (day ? between(days.from, day) : last);
  useEffect(() => {
    if (held === null) return;
    const t = window.setTimeout(() => (onDay(held >= last ? null : addDays(days.from, held)), setHeld(null)), SETTLE);
    return () => window.clearTimeout(t);
  }, [held, last, days.from, onDay]);
  if (last < 2) return null;
  const top = Math.max(1, ...days.days.map((d) => d.in));
  const here = addDays(days.from, at);
  const said = days.days.find((d) => d.day === here);
  const x = (d: number) => (d / last) * 100;
  const every = last > 90 ? 7 : 1;
  return (
    <div className="w-full rounded-tile bg-background px-3 pt-1 pb-1.5 shadow-card">
      <div className="relative h-8 pointer-coarse:h-11">
        <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 32">
          {Array.from({ length: Math.floor(last / every) + 1 }, (_, i) => <line key={i} x1={x(i * every)} x2={x(i * every)} y1={28} y2={32} className="stroke-(--frame-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
          {days.days.filter((d) => d.in > 0).map((d) => <line key={d.day} x1={x(between(days.from, d.day))} x2={x(between(days.from, d.day))} y1={28 - (d.in / top) * 22} y2={28} stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={d.day > here ? 0.25 : 1} />)}
        </svg>
        {days.days.filter((d) => d.says.length).map((d) => <span key={d.day} aria-hidden="true" className="absolute top-0 size-1.5 -translate-x-1/2 rounded-full bg-selection" style={{ left: `${x(between(days.from, d.day))}%` }} />)}
        <span aria-hidden="true" className="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-foreground" style={{ left: `${x(at)}%` }} />
        <input
          type="range"
          min={0}
          max={last}
          value={at}
          aria-label="Go back through the days"
          aria-valuetext={at === last ? "Today" : shortDay(here)}
          onChange={(e) => setHeld(Number(e.target.value))}
          className="absolute inset-0 size-full cursor-ew-resize rounded-item opacity-0 outline-none focus-visible:opacity-20"
        />
      </div>
      <p className="flex h-4 items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className={cn("shrink-0 tabular-nums", at !== last && "font-medium text-foreground")}>{at === last ? "Today" : shortDay(here)}</span>
        <span className="min-w-0 truncate">{at === last && !said ? `Back to ${shortDay(days.from)}` : [said?.in ? `${cash(said.in, unit)} came in` : "", said?.came ? `${said.came} came` : "", said?.says[0] ?? ""].filter(Boolean).join(" · ") || "A quiet day"}</span>
        {at !== last && <button type="button" onClick={() => onDay(null)} className="shrink-0 rounded-item font-medium text-foreground underline pointer-coarse:-my-3 pointer-coarse:py-3 underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-selection">Back to today</button>}
      </p>
    </div>
  );
}
