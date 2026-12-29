// The number that matters, month by month: the try in ink, what's saved as a grey dashed line under it,
// and the goal as a rule across. Point at it, or use the arrows, to read one month.

import { useState } from "react";
import { amount } from "@core/model.ts";

const top = (n: number): number => {
  const p = 10 ** Math.floor(Math.log10(Math.max(n, 1e-9)));
  return ([1, 2, 2.5, 5, 10].find((k) => k * p >= n) ?? 10) * p;
};

export function ModelChart({ name, unit, values, was, goal, width, height }: { name: string; unit: string; values: number[]; was: number[] | null; goal: number | null; width: number; height: number }) {
  const [at, setAt] = useState<number | null>(null);
  const n = values.length;
  const all = [...values, ...(was ?? []), ...(goal === null ? [] : [goal])];
  const peak = Math.max(0, ...all);
  const low = Math.min(0, ...all);
  const max = peak > 0 ? top(peak) : low < 0 ? 0 : 1;
  const min = low < 0 ? -top(-low) : 0;
  const pad = { l: 2, r: 8, t: 14, b: 18 };
  const x = (i: number) => (n === 1 ? width - pad.r : pad.l + (i / (n - 1)) * (width - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min || 1)) * (height - pad.t - pad.b);
  const line = (v: number[]) => (v.length === 1 ? `M${pad.l} ${y(v[0] ?? 0)}H${width - pad.r}` : v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p).toFixed(1)}`).join(""));
  const i = at === null ? null : Math.max(0, Math.min(n - 1, at));
  const pointed = (clientX: number, el: Element) => setAt(Math.round(((clientX - el.getBoundingClientRect().left - pad.l) / Math.max(1, width - pad.l - pad.r)) * (n - 1)));
  const said = i === null ? "" : `Month ${i + 1}: ${amount(values[i] ?? 0, unit)}${was ? `, saved ${amount(was[i] ?? 0, unit)}` : ""}`;
  return (
    <div className="relative">
      <svg
        width={width}
        height={height}
        role="slider"
        tabIndex={0}
        aria-label={`${name} by month`}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={(i ?? n - 1) + 1}
        aria-valuetext={said || `Month ${n}: ${amount(values[n - 1] ?? 0, unit)}`}
        className="block touch-pan-y overflow-visible rounded-item outline-none focus-visible:ring-2 focus-visible:ring-selection"
        onPointerMove={(e) => pointed(e.clientX, e.currentTarget)}
        onPointerDown={(e) => pointed(e.clientX, e.currentTarget)}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          e.stopPropagation();
          setAt((was) => Math.max(0, Math.min(n - 1, (was ?? n - 1) + (e.key === "ArrowRight" ? 1 : -1))));
        }}
      >
        <line x1={0} x2={width} y1={y(0)} y2={y(0)} className="stroke-border" />
        {goal !== null && (
          <>
            <line x1={0} x2={width} y1={y(goal)} y2={y(goal)} strokeDasharray="2 4" className="stroke-(--frame-line)" />
            <text x={0} y={y(goal) - 4} className="fill-muted-foreground text-xs">
              Goal {amount(goal, unit)}
            </text>
          </>
        )}
        {was && <path d={line(was)} fill="none" strokeWidth={2} strokeDasharray="5 4" className="stroke-(--frame-line)" />}
        <path d={line(values)} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-foreground" />
        <circle cx={x(i ?? n - 1)} cy={y(values[i ?? n - 1] ?? 0)} r={4} strokeWidth={2} className="fill-foreground stroke-background" />
        {i !== null && <line x1={x(i)} x2={x(i)} y1={pad.t} y2={height - pad.b} className="stroke-border" />}
        <text x={0} y={height - 4} className="fill-muted-foreground text-xs">
          Month 1
        </text>
        <text x={width - pad.r} y={height - 4} textAnchor="end" className="fill-muted-foreground text-xs">
          Month {n}
        </text>
      </svg>
      {i !== null && (
        <p className="pointer-events-none absolute top-0 rounded-item bg-foreground px-2 py-1 text-xs whitespace-nowrap text-background tabular-nums" style={x(i) > width / 2 ? { right: width - x(i) + 8 } : { left: x(i) + 8 }}>
          {said}
        </p>
      )}
    </div>
  );
}
