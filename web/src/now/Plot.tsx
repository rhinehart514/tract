// A plot of ground: one idea, drawn the way a surveyor would. Its edge is dashed until a page has been
// read for or against it, and solid with its corners marked after. Every line round it is one page:
// plain for one that backs it, in carmine with ticks for one that stands against it.

import { memo, useId, useMemo } from "react";
import type { Address } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { MOST_LINES, outlineOf, ringOf, ticksOf } from "./ground";

type Pages = { for: number; against: number };

// Drawn around 0,0. In hand it's filled; a guess in hand is only hatched, so it never passes for checked.
export const Ground = memo(function Ground({ at, r, gap, pages, held = false, fresh = false }: { at: Address; r: number; gap: number; pages: Pages; held?: boolean; fresh?: boolean }) {
  const id = useId();
  const o = useMemo(() => outlineOf(at), [at]);
  const known = pages.for + pages.against > 0;
  const [yes, no] = [Math.min(pages.for, MOST_LINES), Math.min(pages.against, MOST_LINES)];
  const edge = `M${o.corners.map(([x, y]) => `${(x * r).toFixed(1)},${(y * r).toFixed(1)}`).join("L")}Z`;
  return (
    <>
      {Array.from({ length: no }, (_, i) => yes + no - i).map((j) => (
        <g key={`n${j}`} className="text-destructive">
          <path d={ringOf(o, r, gap, j)} pathLength={1} fill="none" stroke="currentColor" strokeWidth={0.9} className={fresh ? "ring-drawn" : ""} style={{ animationDelay: `${j * 70}ms` }} />
          <path d={ticksOf(o, r, gap, j)} fill="none" stroke="currentColor" strokeWidth={0.8} />
        </g>
      ))}
      {Array.from({ length: yes }, (_, i) => yes - i).map((j) => (
        <path key={`y${j}`} d={ringOf(o, r, gap, j)} pathLength={1} fill="none" stroke="currentColor" strokeWidth={1.2} className={cn("text-primary", fresh && "ring-drawn")} style={{ animationDelay: `${j * 70}ms` }} />
      ))}
      <path d={edge} className={held && known ? "fill-primary" : "fill-background"} />
      {held && !known && (
        <>
          <pattern id={id} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0,0V4" strokeWidth={1.8} className="stroke-primary/45" /></pattern>
          <path d={edge} fill={`url(#${id})`} />
        </>
      )}
      <path d={edge} fill="none" strokeLinejoin="round" strokeWidth={held ? 1.6 : known ? 1.3 : 1.1} strokeDasharray={known ? undefined : "4 3"} className={held ? "stroke-primary" : known ? "stroke-foreground" : "stroke-muted-foreground"} />
      {known && r > 9 && o.corners.map(([x, y]) => <circle key={x} cx={x * r} cy={y * r} r={r > 16 ? 2 : 1.4} strokeWidth={1} className={cn("fill-background", held ? "stroke-primary" : "stroke-foreground")} />)}
    </>
  );
});

// One on its own, as big as it's asked to be: in a list, at the head of its page.
export function Figure({ at, pages, size = 56, held, className }: { at: Address; pages: Pages; size?: number; held?: boolean; className?: string }) {
  const lines = Math.min(MOST_LINES, pages.for) + Math.min(MOST_LINES, pages.against);
  const gap = lines ? Math.min(size * 0.07, (size * 0.2) / lines) : 0;
  const r = (size / 2 - lines * gap * 1.35 - 2) / 1.36;
  const half = size / 2;
  return (
    <svg viewBox={`${-half} ${-half} ${size} ${size}`} aria-hidden="true" className={cn("shrink-0", className)} style={{ width: size, height: size }}>
      <Ground at={at} r={Math.min(r, size * 0.3)} gap={gap} pages={pages} {...(held ? { held } : {})} />
    </svg>
  );
}
