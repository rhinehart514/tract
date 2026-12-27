// A number through time, the same everywhere it's drawn: two pixels of ink, a dot on it for each change
// that got an answer, a dashed rule where it broke. Point at it for a day; drag along it to pick a
// stretch; arrows do both from the keyboard.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { addDays, daysFrom } from "@core/dates.ts";
import type { Answer, OnDay } from "@core/record.ts";
import { cn, monthDay } from "@/lib/utils";
import { ANSWER, many } from "./words";

export type Span = { from: string; to: string };
export type Mark = { id: string; day: string; says: string; answer: Answer };

const top5 = [1, 2, 2.5, 5, 10];
const niceTop = (n: number): number => {
  const p = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  return (top5.find((k) => k * p >= n) ?? 10) * p;
};

export function Line({ days, from, to, marks = [], breaks = [], span, onSpan, height = 160, axis = true, label, className }: { days: OnDay[]; from?: string; to?: string; marks?: Mark[]; breaks?: string[]; span?: Span | null; onSpan?: (s: Span | null) => void; height?: number; axis?: boolean; label: string; className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(720);
  const [at, setAt] = useState<string | null>(null);
  const drag = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const fit = () => setW(Math.max(120, el.clientWidth));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const first = from ?? days[0]?.day ?? "";
  const last = to ?? days[days.length - 1]?.day ?? "";
  const pad = { t: 10, r: 8, b: axis ? 22 : 6, l: axis ? 40 : 0 };
  const total = Math.max(1, daysFrom(first, last));
  // With numbers beside it the top is a round one; a small line uses all the height it has.
  const peak = Math.max(1, ...days.map((d) => d.value ?? 0));
  const max = axis ? niceTop(peak) : peak;
  const x = (day: string) => pad.l + (daysFrom(first, day) / total) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const byDay = useMemo(() => new Map(days.flatMap((d) => (d.value === null ? [] : [[d.day, d.value] as const]))), [days]);
  // A day nobody read is a gap, not a fall to nothing.
  const path = days.map((d, i) => (d.value === null ? "" : `${(days[i - 1]?.value ?? null) === null ? "M" : "L"}${x(d.day).toFixed(1)},${y(d.value).toFixed(1)}`)).join("");
  const dayAt = (clientX: number): string => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return first;
    const share = (clientX - box.left - pad.l) / Math.max(1, box.width - pad.l - pad.r);
    return addDays(first, Math.round(Math.min(1, Math.max(0, share)) * total));
  };
  const order = (a: string, b: string): Span => (a < b ? { from: a, to: b } : { from: b, to: a });
  const ticks = axis ? Array.from({ length: W < 480 ? 3 : 5 }, (_, i, n = W < 480 ? 3 : 5) => addDays(first, Math.round((i / (n - 1)) * total))) : [];
  const here = at ? marks.filter((m) => m.day === at) : [];
  const right = at ? x(at) > W * 0.6 : false;
  if (!first) return null;
  return (
    <div className={cn("relative", className)}>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${height}`}
        style={{ height }}
        role={onSpan ? "slider" : "img"}
        aria-label={onSpan ? `${label}. Arrow keys move by a day; hold Shift to pick a stretch.` : `${label}, ${monthDay(first)} to ${monthDay(last)}`}
        {...(onSpan ? { tabIndex: 0, "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": daysFrom(first, at ?? last), "aria-valuetext": `${monthDay(at ?? last)}: ${byDay.has(at ?? last) ? many(byDay.get(at ?? last) ?? 0) : "not read"}` } : {})}
        className={cn("block w-full touch-pan-y rounded-item outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/60", onSpan && "cursor-crosshair")}
        onPointerDown={(e) => {
          if (!onSpan || e.button) return;
          drag.current = dayAt(e.clientX);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = dayAt(e.clientX);
          setAt(d);
          if (drag.current && d !== drag.current) onSpan?.(order(drag.current, d));
        }}
        onPointerUp={(e) => {
          if (drag.current === dayAt(e.clientX) && span) onSpan?.(null);
          drag.current = null;
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => !drag.current && setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          if (!onSpan) return;
          if (e.key === "Escape" && span) return e.stopPropagation(), onSpan(null);
          const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (!step) return;
          e.preventDefault();
          e.stopPropagation();
          const was = at ?? last;
          const now = addDays(was, step);
          if (now < first || now > last) return;
          setAt(now);
          if (e.shiftKey) onSpan(order(span ? (was === span.from ? span.to : span.from) : was, now));
        }}
      >
        {axis &&
          [0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="stroke-border" />
              <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">
                {v >= 1000 ? `${v / 1000}k` : v}
              </text>
            </g>
          ))}
        {ticks.map((d, i) => (
          <text key={d} x={x(d)} y={height - 4} textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-xs">
            {monthDay(d)}
          </text>
        ))}
        {span && <rect x={x(span.from)} width={Math.max(2, x(span.to) - x(span.from))} y={pad.t} height={height - pad.t - pad.b} className="fill-selection/12" />}
        {breaks
          .filter((d) => d >= first && d <= last)
          .map((d) => (
            <line key={d} x1={x(d)} x2={x(d)} y1={pad.t} y2={height - pad.b} className="stroke-foreground/40" strokeDasharray="3 3" />
          ))}
        <path d={path} fill="none" className="stroke-foreground" strokeWidth={axis ? 2 : 1.5} strokeLinejoin="round" strokeLinecap="round" />
        {marks
          .filter((m) => m.day >= first && m.day <= last && m.answer !== "none")
          .map((m) => (
            <circle key={m.id} cx={x(m.day)} cy={y(byDay.get(m.day) ?? 0)} r={axis ? 5 : 4} strokeWidth={2} className={cn("stroke-background", ANSWER[m.answer].fill)} />
          ))}
        {at && byDay.has(at) && (
          <g>
            <line x1={x(at)} x2={x(at)} y1={pad.t} y2={height - pad.b} className="stroke-foreground/25" />
            <circle cx={x(at)} cy={y(byDay.get(at) ?? 0)} r={4} strokeWidth={2} className="fill-foreground stroke-background" />
          </g>
        )}
      </svg>
      {at && (
        <div aria-hidden="true" className="pointer-events-none absolute top-0 z-raised max-w-64 rounded-tile bg-background px-2.5 py-1.5 text-xs shadow-float ring-1 ring-border" style={right ? { right: W - x(at) + 8 } : { left: x(at) + 8 }}>
          <p className="text-foreground tabular-nums">
            {byDay.has(at) ? many(byDay.get(at) ?? 0) : "Not read"} <span className="text-muted-foreground">{monthDay(at)}</span>
          </p>
          {here.slice(0, 3).map((m) => (
            <p key={m.id} className="mt-0.5 line-clamp-2 text-muted-foreground">
              {m.says}
            </p>
          ))}
          {here.length > 3 && <p className="text-muted-foreground">and {here.length - 3} more</p>}
        </div>
      )}
    </div>
  );
}
