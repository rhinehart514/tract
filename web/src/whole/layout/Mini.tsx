// The whole product, small: on the list of every product, and in the corner while one part is open.

import type { Piece } from "@core/picture.ts";
import { stateOf, STATES, type Facts, type StateId } from "@core/picturefacts.ts";
import { cn } from "@/lib/utils";
import { linesOf, ROOMY, tileOf, type Line } from "./places";

const DRAWN = {
  failing: "fill-destructive stroke-destructive",
  changing: "fill-background stroke-warning [stroke-dasharray:3_2]",
  out: "fill-background stroke-muted-foreground [stroke-dasharray:3_2]",
  unknown: "fill-transparent stroke-muted-foreground/70 [stroke-dasharray:1_2]",
  live: "",
} as const;
const laid = (lines: readonly Line[], facts: Readonly<Record<string, Facts>>) => {
  let y = 0;
  const rows = lines.flatMap((l) => {
    const h = l.id === "pages" ? 30 : l.id === "service" ? 6 : 12;
    const of = (s: StateId) => l.rest.some((p) => stateOf(facts[p.key]) === s);
    const all = [...l.shown.map((p) => ({ key: p.key, s: stateOf(facts[p.key]) })), ...(l.rest.length ? [{ key: `more:${l.id}`, s: STATES.find(of) ?? "unknown" }] : [])];
    const out = all.map((t, i) => ({ ...t, x: (i % l.across) * (240 / l.across), y: y + Math.floor(i / l.across) * (h + 3), w: 240 / l.across - 3, h, page: l.id === "pages", service: l.id === "service" }));
    y += Math.ceil(all.length / l.across) * (h + 3) + (l.id === "pages" ? 5 : 0);
    return out;
  });
  return { rows, tall: y };
};
export function Mini({ pieces, facts, on, className }: { pieces: readonly Piece[]; facts: Readonly<Record<string, Facts>>; on?: string; className?: string }) {
  const lines = linesOf(pieces, ROOMY);
  const lit = on ? tileOf(lines, on) : null;
  const { rows, tall } = laid(lines, facts);
  return (
    <svg viewBox={`-1 -1 241 ${Math.max(20, tall)}`} aria-hidden="true" className={cn("w-full", className)}>
      {rows.map((r) => (
        <rect key={r.key} x={r.x} y={r.y} width={r.w} height={r.h} rx="2.5" strokeWidth={lit === r.key ? 2 : 1} className={cn(r.service ? "fill-border" : DRAWN[r.s] || (r.page ? "fill-(--ink)/45" : "fill-foreground/15"), lit === r.key && "fill-(--ink) stroke-foreground [stroke-dasharray:none]")} />
      ))}
    </svg>
  );
}
