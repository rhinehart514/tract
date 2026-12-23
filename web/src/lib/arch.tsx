// How a connected tool's numbers show: the amount, which way it moved, its recent shape.

import { ArrowDownRight, ArrowUpRight } from "@/components/ui/icons";
import type { Reading } from "@core/types.ts";
import { cn } from "@/lib/utils";

// A connected tool's number, short: 1,204 or 12.4k.
export const amount = (v: number): string => new Intl.NumberFormat("en", { notation: Math.abs(v) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);

// Which way a number moved since the reading before. Neutral: up isn't always good.
export function Trend({ r, className }: { r: Reading; className?: string }) {
  if (r.before === null || r.before === r.value) return null;
  const Icon = r.value > r.before ? ArrowUpRight : ArrowDownRight;
  const pct = r.before === 0 ? null : Math.round(((r.value - r.before) / Math.abs(r.before)) * 100);
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-muted-foreground tabular-nums", className)} title={`Was ${amount(r.before)}`}>
      <Icon className="size-3" aria-hidden="true" />
      {pct === null ? amount(r.value - r.before) : `${Math.abs(pct)}%`}
    </span>
  );
}

// A number's recent history as a small line. Shape only; the value sits beside it.
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const w = 64;
  const h = 20;
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - lo) / span) * (h - 4)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className={cn("shrink-0 overflow-visible text-primary", className)} aria-hidden="true">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

