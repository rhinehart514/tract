// One business's channel in the stack: the same shapes as its own screen, on columns and a scale that
// every business shares.

import { bandPath, edgePath, tearPath, thick } from "../system/geometry.ts";
import { shareWords } from "../system/model.ts";
import type { Stacked } from "./stack.ts";

export interface Grid {
  // The columns in use, and how wide each is.
  columns: number[];
  col: number;
  height: number;
  domain: number;
}

const x = (g: Grid, column: number) => g.columns.indexOf(column) * g.col + 10;

export function Row({ b, g, lit }: { b: Stacked; g: Grid; lit: number | null }) {
  const c = g.height / 2;
  const f = { c, vertical: false };
  const tight = g.col < 90;
  const spots = b.cells.map((cell) => ({ ...cell, s: x(g, cell.column), t: cell.station.size === null ? Math.min(12, g.height * 0.2) : thick(cell.station.size, g.domain, g.height) }));
  return (
    <div className="relative" style={{ height: g.height + 22 }}>
      <svg width={g.col * g.columns.length} height={g.height} className="absolute top-5 left-0 overflow-visible" aria-hidden="true">
        {lit !== null && g.columns.includes(lit) && <rect x={x(g, lit) - 10} y={-22} width={g.col} height={g.height + 26} rx={12} fill="var(--muted)" />}
        {spots.map((to, i) => {
          const from = spots[i - 1];
          if (!from) return null;
          const solid = from.station.is === "measured" && to.station.is === "measured";
          return (
            <g key={to.station.id}>
              {solid && <path d={bandPath(f, from, to)} fill="var(--foreground)" opacity={0.17} />}
              {([1, -1] as const).map((side) => (
                <path key={side} d={edgePath(f, from, to, side)} fill="none" stroke={solid ? "var(--foreground)" : "var(--muted-foreground)"} strokeWidth={solid ? 1.25 : 1} strokeDasharray={solid ? undefined : "2 5"} strokeLinecap="round" />
              ))}
            </g>
          );
        })}
        {spots.map((sp) => {
          if (sp.station.was === null) return null;
          const t = thick(sp.station.was, g.domain, g.height);
          const next = spots[spots.indexOf(sp) + 1];
          const to = next?.station.was != null ? { s: next.s, t: thick(next.station.was, g.domain, g.height) } : { s: sp.s + g.col * 0.45, t };
          return (
            <g key={sp.station.id}>
              <path d={bandPath(f, { s: sp.s, t }, to)} fill="var(--destructive)" opacity={0.08} />
              {([1, -1] as const).map((side) => (
                <path key={side} d={edgePath(f, { s: sp.s, t }, to, side)} fill="none" stroke="var(--destructive)" strokeWidth={1.25} strokeDasharray="1 4" strokeLinecap="round" />
              ))}
            </g>
          );
        })}
        {spots.map((sp) => {
          const measured = sp.station.is === "measured";
          return <rect key={sp.station.id} x={sp.s - 2.5} y={c - sp.t / 2} width={5} height={sp.t} rx={2.5} fill={measured ? "var(--foreground)" : "var(--background)"} stroke={measured ? "none" : "var(--muted-foreground)"} strokeDasharray={measured ? undefined : "2 3"} />;
        })}
        {spots.map((sp) => (b.broke && sp.column === b.held ? <path key="tear" d={tearPath(f, sp.s + g.col * 0.4, Math.max(sp.t * 0.8, 22), 6, 4)} fill="none" stroke="var(--destructive)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null))}
        {b.data.aim &&
          spots.map((sp) =>
            sp.station.id === b.data.aim?.step && sp.station.need !== null ? <rect key="aim" x={sp.s - 6} y={c - thick(sp.station.need, g.domain, g.height) / 2} width={12} height={thick(sp.station.need, g.domain, g.height)} rx={3} fill="none" stroke="var(--selection)" strokeWidth={1.5} /> : null,
          )}
      </svg>
      {spots.map((sp) => (
        <p key={sp.station.id} className={`absolute top-0 truncate tabular-nums ${tight ? "text-xs" : "text-sm"} ${sp.station.fell ? "text-destructive" : sp.station.number === null ? "text-muted-foreground" : "font-medium"}`} style={{ left: sp.s - 3, maxWidth: g.col - 6 }}>
          {sp.station.number ?? (sp.column === b.held ? "?" : "")}
        </p>
      ))}
      {/* The share between two counted steps. */}
      {!tight &&
        spots.map((to, i) => {
          const from = spots[i - 1];
          const rate = to.station.step.rate;
          if (!from || !rate?.enough || to.station.is !== "measured") return null;
          return (
            <span key={to.station.id} className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-background px-2 py-0.5 text-xs tabular-nums shadow-card" style={{ left: (from.s + to.s) / 2, top: 20 + c }}>
              {shareWords({ into: to.station.id, from: "measured", share: rate.value, says: "", drag: false })}
            </span>
          );
        })}
      <p className="sr-only">{b.cells.map((cell) => `${cell.station.label}: ${cell.station.number ?? "not measured"}.`).join(" ")}</p>
    </div>
  );
}
