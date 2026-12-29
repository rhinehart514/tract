// How sure: where ten thousand versions land, and two numbers against each other. One ink, light to
// dark; a green dot marks what reaches the goal.

import { useState } from "react";
import { amount, meets, type Goal, type Input, type Spread } from "@core/model.ts";
import { cn } from "@/lib/utils";

export function ModelSpread({ spread, goal, unit, name }: { spread: Spread; goal: Goal | null; unit: string; name: string }) {
  const [at, setAt] = useState<number | null>(null);
  const b = spread.bars;
  const most = b ? Math.max(1, ...b.counts) : 1;
  const step = b ? (b.to - b.from) / b.counts.length : 0;
  const mid = spread.outs[b?.out ?? ""];
  const share = (n: number) => `${Math.round((n / spread.runs) * 100)} in 100`;
  return (
    <div>
      {goal && spread.reach !== null && (
        <p className="text-sm">
          <span className="font-medium tabular-nums">{spread.reach} in 100</span> reach it
        </p>
      )}
      {b && b.to > b.from && mid && (
        <>
          <div role="img" aria-label={`${name} across ${spread.runs.toLocaleString("en-US")} versions: four in five land between ${amount(mid.low, unit)} and ${amount(mid.high, unit)}, ${amount(mid.mid, unit)} in the middle.`} className="mt-2 flex h-14 items-end gap-0.5" onPointerLeave={() => setAt(null)}>
            {b.counts.map((c, i) => (
              <div key={i} className="flex h-full min-w-0 flex-1 items-end" onPointerEnter={() => setAt(i)}>
                <div className={cn("w-full rounded-t-sm", goal && meets(goal, b.from + step * (i + 0.5)) ? "bg-foreground/80" : goal ? "bg-foreground/20" : "bg-foreground/45", at === i && "bg-foreground")} style={{ height: `${c ? Math.max(3, (c / most) * 100) : 0}%` }} />
              </div>
            ))}
          </div>
          <div className="flex justify-between gap-2 border-t border-border pt-1 text-xs text-muted-foreground tabular-nums">
            {at === null ? (
              <>
                <span>{amount(mid.low, unit)}</span>
                <span className="text-foreground">{amount(mid.mid, unit)}</span>
                <span>{amount(mid.high, unit)}</span>
              </>
            ) : (
              <span className="w-full text-center text-foreground">
                {amount(b.from + step * at, unit)} to {amount(b.from + step * (at + 1), unit)} · {share(b.counts[at] ?? 0)}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function ModelHeat({ sheet, a, b, goal, unit, here, onSet }: { sheet: { a: number[]; b: number[]; at: number[][] }; a: Input; b: Input; goal: Goal | null; unit: string; here: { a: number; b: number }; onSet: (a: number, b: number) => void }) {
  const [at, setAt] = useState<[number, number] | null>(null);
  const flat = sheet.at.flat();
  const [lo, hi] = [Math.min(...flat), Math.max(...flat)];
  const nearest = (xs: number[], v: number) => xs.reduce((best, x, i) => (Math.abs(x - v) < Math.abs((xs[best] ?? 0) - v) ? i : best), 0);
  const now: [number, number] = [nearest(sheet.a, here.a), nearest(sheet.b, here.b)];
  const [fx, fy] = at ?? now;
  const n = sheet.a.length;
  // Kept on the step each input moves in, so a cell never sets a price of $23.875.
  const snap = (x: Input, v: number) => (x.step ? Math.round(v / x.step) * x.step : Number(v.toPrecision(3)));
  const say = (i: number, j: number) => `${a.name} ${amount(sheet.a[i] ?? 0, a.unit)}, ${b.name} ${amount(sheet.b[j] ?? 0, b.unit)}: ${amount(sheet.at[j]?.[i] ?? 0, unit)}`;
  return (
    <div>
      <div role="grid" aria-label={`${a.name} against ${b.name}`} className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} onPointerLeave={() => setAt(null)}>
        {[...sheet.b.keys()].reverse().map((j) => (
          <div role="row" key={j} className="contents">
            {[...sheet.a.keys()].map((i) => {
              const v = sheet.at[j]?.[i] ?? 0;
              return (
                <button
                  key={i}
                  type="button"
                  role="gridcell"
                  tabIndex={fx === i && fy === j ? 0 : -1}
                  aria-label={say(i, j)}
                  data-cell={`${i}-${j}`}
                  onPointerEnter={() => setAt([i, j])}
                  onFocus={() => setAt([i, j])}
                  onClick={() => onSet(snap(a, sheet.a[i] ?? 0), snap(b, sheet.b[j] ?? 0))}
                  onKeyDown={(e) => {
                    const by: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
                    const d = by[e.key];
                    if (!d) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const next = `${Math.max(0, Math.min(n - 1, i + d[0]))}-${Math.max(0, Math.min(n - 1, j + d[1]))}`;
                    e.currentTarget.closest("[role=grid]")?.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus();
                  }}
                  className={cn("grid h-6 min-w-0 place-items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-9", now[0] === i && now[1] === j && "ring-2 ring-foreground")}
                  style={{ background: `color-mix(in srgb, var(--foreground) ${Math.round(5 + ((v - lo) / (hi - lo || 1)) * 55)}%, var(--background))` }}
                >
                  {goal && meets(goal, v) && <span aria-hidden="true" className="size-1.5 rounded-full bg-success ring-1 ring-background" />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-1.5 flex justify-between gap-3 text-xs text-muted-foreground tabular-nums">
        {at ? (
          <span className="text-foreground">{say(at[0], at[1])}</span>
        ) : (
          <span>
            Right: {a.name}, {amount(sheet.a[0] ?? 0, a.unit)} to {amount(sheet.a.at(-1) ?? 0, a.unit)}
            <br />
            Up: {b.name}, {amount(sheet.b[0] ?? 0, b.unit)} to {amount(sheet.b.at(-1) ?? 0, b.unit)}
          </span>
        )}
      </p>
    </div>
  );
}
