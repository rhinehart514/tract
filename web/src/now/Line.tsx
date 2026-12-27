// A number through time, the same everywhere it's drawn: two pixels of ink, a mark on it for each
// thing done that got an answer, a dashed rule where it broke, a gap where nobody read. Every line on
// screen shares one time and one day being pointed at, so pointing at any of them asks all of them.
// What it shows is also said in words (its label) and listed as a table (Chart.tsx).

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { addDays, daysFrom } from "@core/dates.ts";
import type { Day, Series, Tone } from "@protocol/types.ts";
import { dayWords, numberWords, seriesWords } from "@protocol/words.ts";
import { cn } from "@/lib/utils";
import { Mark } from "./Tone";

export type Span = { from: Day; to: Day };
export type Dated = { at: string; day: Day; name: string; tone: Tone };
// One time for every line, the day pointed at, and the days picked.
export interface Time {
  from: Day;
  to: Day;
  point: Day | null;
  span: Span | null;
  onPoint: (d: Day | null) => void;
  onSpan: (s: Span | null) => void;
}

const niceTop = (n: number): number => {
  const p = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  return ([1, 2, 2.5, 5, 10].find((k) => k * p >= n) ?? 10) * p;
};
const order = (a: Day, b: Day): Span => (a < b ? { from: a, to: b } : { from: b, to: a });

export function Line({ s, time, marks = [], height = 160, big = false, className }: { s: Series; time: Time; marks?: Dated[]; height?: number; big?: boolean; className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(720);
  const drag = useRef<Day | null>(null);
  const { from, to, point, span, onPoint, onSpan } = time;
  const drawn = from !== "";
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const fit = () => setW(Math.max(120, el.clientWidth));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
    // Nothing is drawn, so there's nothing to measure, until the days on screen are known.
  }, [drawn]);
  const pad = { t: 10, r: 8, b: big ? 22 : 6, l: big ? 40 : 0 };
  const total = Math.max(1, daysFrom(from, to));
  // With numbers beside it the top is a round one; a small line uses all the height it has.
  const peak = Math.max(...s.days.map((d) => d[1] ?? 0));
  // Money can go below nothing: then the line has a floor of its own, and nothing is a rule across it.
  const low = Math.min(0, ...s.days.map((d) => d[1] ?? 0));
  const min = low < 0 ? (big ? -niceTop(-low) : low) : 0;
  const max = peak <= 0 && min < 0 ? 0 : big ? niceTop(Math.max(1, peak)) : Math.max(1, peak);
  const x = (day: Day) => pad.l + (daysFrom(from, day) / total) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const byDay = useMemo(() => new Map(s.days.flatMap(([d, v]) => (v === null ? [] : [[d, v] as const]))), [s]);
  // A day nobody read is a gap, not a fall to nothing; one read on its own is still a dot.
  const path = s.days.map(([d, v], i) => (v === null ? "" : `${(s.days[i - 1]?.[1] ?? null) === null ? "M" : "L"}${x(d).toFixed(1)},${y(v).toFixed(1)}${(s.days[i - 1]?.[1] ?? null) === null && (s.days[i + 1]?.[1] ?? null) === null ? "h0" : ""}`)).join("");
  const dayAt = (clientX: number): Day => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return from;
    const share = (clientX - box.left - pad.l) / Math.max(1, box.width - pad.l - pad.r);
    return addDays(from, Math.round(Math.min(1, Math.max(0, share)) * total));
  };
  const n = W < 480 ? 3 : 5;
  const ticks = big ? Array.from({ length: n }, (_, i) => addDays(from, Math.round((i / (n - 1)) * total))) : [];
  const told = (d: Day) => (byDay.has(d) ? numberWords(byDay.get(d) ?? 0) : "not read");
  const now = point && point >= from && point <= to ? point : null;
  const words = seriesWords(s);
  if (!drawn) return null;
  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${W} ${height}`}
      style={{ height }}
      role={big ? "slider" : "img"}
      aria-label={big ? `${s.label}, day by day` : words}
      {...(big ? { tabIndex: 0, "aria-roledescription": "line", "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": daysFrom(from, now ?? s.through), "aria-valuetext": [`${dayWords(now ?? s.through)}: ${told(now ?? s.through)}`, ...marks.filter((m) => m.day === now).map((m) => m.name)].join(". ") } : {})}
      className={cn("block w-full cursor-crosshair touch-pan-y rounded-item outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/60", className)}
      onPointerDown={(e) => {
        if (e.button) return;
        drag.current = dayAt(e.clientX);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = dayAt(e.clientX);
        if (d !== point) onPoint(d);
        if (drag.current && d !== drag.current) onSpan(order(drag.current, d));
      }}
      onPointerUp={(e) => {
        if (drag.current === dayAt(e.clientX) && span) onSpan(null);
        drag.current = null;
      }}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (!big) return;
        const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -7, PageUp: 7, Home: -total, End: total }[e.key] ?? 0;
        if (!step || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        const was = now ?? s.through;
        const next = [from, addDays(was, step), to].sort()[1] ?? was;
        onPoint(next);
        if (e.shiftKey && next !== was) onSpan(order(span ? (was === span.from ? span.to : span.from) : was, next));
      }}
    >
      {big &&
        (min < 0 ? [...new Set([min, 0, max])] : [0, max / 2, max]).map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="stroke-border" />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">
              {Math.abs(v) >= 1000 ? `${v / 1000}k` : v}
            </text>
          </g>
        ))}
      {ticks.map((d, i) => (
        <text key={d} x={x(d)} y={height - 4} textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-xs">
          {dayWords(d)}
        </text>
      ))}
      {span && <rect x={x(span.from)} width={Math.max(2, x(span.to) - x(span.from))} y={pad.t} height={height - pad.t - pad.b} className="fill-selection/12 forced-colors:fill-[Highlight] forced-colors:opacity-40" />}
      {s.breaks
        .filter((b) => b.day >= from && b.day <= to)
        .map((b) => (
          <line key={b.day} x1={x(b.day)} x2={x(b.day)} y1={pad.t} y2={height - pad.b} className="stroke-foreground/40 forced-colors:stroke-[CanvasText]" strokeDasharray="3 3" />
        ))}
      <path d={path} fill="none" className={cn("forced-colors:stroke-[CanvasText]", s.judged ? "stroke-foreground" : "stroke-foreground/45")} strokeWidth={big ? 2 : 1.5} strokeLinejoin="round" strokeLinecap="round" />
      {marks
        .filter((m) => m.day >= from && m.day <= to)
        .map((m) => (
          <g key={m.at} transform={`translate(${x(m.day)},${y(byDay.get(m.day) ?? 0)})`}>
            <Mark tone={m.tone} r={big ? 5 : 4} />
          </g>
        ))}
      {now && (
        <g>
          <line x1={x(now)} x2={x(now)} y1={pad.t} y2={height - pad.b} className="stroke-foreground/25 forced-colors:stroke-[CanvasText]" />
          {byDay.has(now) && <circle cx={x(now)} cy={y(byDay.get(now) ?? 0)} r={big ? 4 : 3} strokeWidth={2} className="fill-foreground stroke-background" />}
          {!big && (
            <text x={x(now) + (x(now) > W - 72 ? -7 : 7)} y={pad.t + 6} textAnchor={x(now) > W - 72 ? "end" : "start"} strokeWidth={4} paintOrder="stroke" strokeLinejoin="round" className="fill-foreground stroke-background text-xs tabular-nums">
              {told(now)}
            </text>
          )}
        </g>
      )}
    </svg>
  );
}
