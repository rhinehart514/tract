// What happened: the search line, the changes on it, and what each one did (src/core/record.ts works
// all of it out). A person looks for one thing: did it work. So the newest break is a sentence at the
// top, the line shows where, and each change under it carries its answer. Also the home's rows for
// products that broke lately, which open it.

import { useQueries, useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { daysFrom } from "@core/dates.ts";
import { askOn, best, plainChange, saysOf, type Happened, type Judged, type ShiftSeen } from "@core/record.ts";
import type { ProductSummary } from "@core/types.ts";
import { CopyLine } from "@/components/patterns/CopyLine";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn, monthDay, plural } from "@/lib/utils";

const RECENT = 21;
const fell = (s: ShiftSeen) => s.after < s.before;
const many = (n: number) => n.toLocaleString();
const moveWords = (s: ShiftSeen): string => `${s.source === "Google search" ? `Google search ${s.metric}` : `${s.metric.charAt(0).toUpperCase()}${s.metric.slice(1)} in ${s.source}`} ${fell(s) ? `fell ${Math.round((1 - s.after / Math.max(s.before, 1)) * 100)}%` : s.before ? `rose ${Math.round((s.after / s.before) * 10) / 10}×` : "started"} on ${monthDay(s.day)}`;
const placesOf = (s: ShiftSeen): string => s.where.slice(0, 3).map((w) => w.about.replace(/\/\*$/, "")).join(", ");
const aboutShift = (s: ShiftSeen): string => {
  const same = s.elsewhere.filter((e) => (fell(s) ? e.times <= 0.6 : e.times >= 1.6)).map((e) => e.site);
  const calm = s.elsewhere.filter((e) => e.times > 0.6 && e.times < 1.6).map((e) => e.site);
  return [`${many(s.before)} a day before, ${many(s.after)} since.`, placesOf(s) && `Mostly ${placesOf(s)}.`, same.length ? `${same.join(" and ")} did the same, so it may not be about this product.` : calm.length ? `${calm.join(" and ")} didn't move.` : ""].filter(Boolean).join(" ");
};

// ------------------------------------------------------------------ the line

type Mark = { day: string; tone: "up" | "down"; says: string };
const H = 200;
const PAD = { top: 16, right: 12, bottom: 24, left: 44 };

const niceTop = (n: number): number => {
  const p = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  return ([1, 2, 2.5, 5, 10].find((k) => k * p >= n) ?? 10) * p;
};

function Line({ days, marks, breaks, label }: { days: { day: string; value: number }[]; marks: Mark[]; breaks: string[]; label: string }) {
  const [at, setAt] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  // Drawn at the width it has, so its words stay readable on a phone.
  const [W, setW] = useState(720);
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const fit = () => setW(Math.max(260, el.clientWidth));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const first = days[0]?.day ?? "";
  const last = days[days.length - 1]?.day ?? "";
  const span = Math.max(1, daysFrom(first, last));
  const top = niceTop(Math.max(...days.map((d) => d.value)));
  const x = (day: string) => PAD.left + (daysFrom(first, day) / span) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - v / top) * (H - PAD.top - PAD.bottom);
  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d.value])), [days]);
  const point = at === null ? undefined : days[at];
  const there = point ? marks.filter((m) => m.day === point.day) : [];
  const ticks = days.filter((_, i) => i % Math.max(1, Math.ceil(days.length / (W < 480 ? 4 : 6))) === 0);
  const pick = (clientX: number) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return;
    const px = ((clientX - box.left) / box.width) * W;
    setAt(days.reduce((b, d, i) => (Math.abs(x(d.day) - px) < Math.abs(x(days[b]?.day ?? first) - px) ? i : b), 0));
  };
  return (
    <div className="relative">
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${label} by day, ${monthDay(first)} to ${monthDay(last)}. The numbers are in the table below.`}
        className="block h-50 w-full touch-pan-y"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setAt(null)}
      >
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">
              {many(v)}
            </text>
          </g>
        ))}
        {ticks.map((d) => (
          <text key={d.day} x={x(d.day)} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-xs">
            {monthDay(d.day)}
          </text>
        ))}
        {breaks.filter((d) => d >= first && d <= last).map((d) => (
          <line key={d} x1={x(d)} x2={x(d)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-foreground/40" strokeWidth={1} strokeDasharray="3 3" />
        ))}
        <path d={days.map((d, i) => `${i ? "L" : "M"}${x(d.day).toFixed(1)},${y(d.value).toFixed(1)}`).join("")} fill="none" className="stroke-foreground" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {marks.map((m, i) => (
          <circle key={`${m.day}${i}`} cx={x(m.day)} cy={y(byDay.get(m.day) ?? 0)} r={5} strokeWidth={2} className={cn("stroke-background", m.tone === "up" ? "fill-success" : "fill-destructive")} />
        ))}
        {point && (
          <g>
            <line x1={x(point.day)} x2={x(point.day)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-foreground/30" strokeWidth={1} />
            <circle cx={x(point.day)} cy={y(point.value)} r={4} strokeWidth={2} className="fill-foreground stroke-background" />
          </g>
        )}
      </svg>
      {point && (
        <div
          aria-hidden="true"
          className={cn("pointer-events-none absolute top-0 z-raised max-w-64 rounded-tile bg-background px-3 py-2 text-xs shadow-float ring-1 ring-border", x(point.day) > W / 2 ? "-translate-x-full" : "")}
          style={{ left: `calc(${(x(point.day) / W) * 100}% ${x(point.day) > W / 2 ? "- 8px" : "+ 8px"})` }}
        >
          <p className="text-foreground tabular-nums">
            {many(point.value)} {label.toLowerCase()} · {monthDay(point.day)}
          </p>
          {there.map((m) => (
            <p key={m.says} className="mt-1 text-muted-foreground">
              {m.says}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the changes

function Changes({ title, tone, items, says }: { title: string; tone: "up" | "down" | "wait"; items: Judged[]; says: (j: Judged) => string }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 5);
  return (
    <section aria-label={title}>
      <h3 className="mb-1 text-sm text-muted-foreground">{title}</h3>
      <ul className="divide-y divide-border">
        {shown.map((j) => (
          <li key={j.id} className="flex gap-3 py-3">
            <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", tone === "up" ? "bg-success" : tone === "down" ? "bg-destructive" : "bg-foreground/25")} />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-foreground">{plainChange(j.says)}</p>
              <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                {says(j)}
                {j.with.length > 0 && ` Shared with ${plural(j.with.length, "other change")} to the same pages.`}
              </p>
            </div>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{monthDay(j.day)}</span>
          </li>
        ))}
      </ul>
      {items.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="py-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
          Show {items.length - shown.length} more
        </button>
      )}
    </section>
  );
}

const waitWords = (j: Judged): string => {
  const ask = best(j)?.ask;
  return ask ? `Can be told from ${monthDay(ask)}.` : "Not enough days yet.";
};

export function HappenedView({ product }: { product: string }) {
  const query = useQuery({ queryKey: keys.happened(product), queryFn: () => api.happened(product), staleTime: 60_000 });
  const [metric, setMetric] = useState<string | null>(null);
  if (query.error && !query.data) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!query.data)
    return (
      <div className="space-y-4 p-5" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-48 w-full rounded-panel" />
      </div>
    );
  return <Told h={query.data} metric={metric} onMetric={setMetric} />;
}

function Told({ h, metric, onMetric }: { h: Happened; metric: string | null; onMetric: (m: string) => void }) {
  const lines = h.lines.filter((l) => l.days.length > 1).sort((a, b) => a.source.localeCompare(b.source) * -1 || b.metric.localeCompare(a.metric));
  const nameOf = (l: Happened["lines"][number]) => (l.source === "Google search" ? `Search ${l.metric}` : `${l.source.replace(/^Google /, "")} ${l.metric}`);
  const line = lines.find((l) => nameOf(l) === metric) ?? lines[0];
  const shift = h.shifts[0];
  const repair = shift && fell(shift) ? shift.since[0] : undefined;
  const marks: Mark[] = [...h.worked.slice(0, 5).map((j) => ({ day: j.day, tone: "up" as const, says: plainChange(j.says) })), ...h.hurt.slice(0, 5).map((j) => ({ day: j.day, tone: "down" as const, says: plainChange(j.says) }))].filter((m) => line && m.day >= (line.days[0]?.day ?? "") && m.day <= (line.days[line.days.length - 1]?.day ?? ""));
  return (
    <div className="min-h-0 flex-1 space-y-8 overflow-y-auto px-5 py-6">
      {!line && (
        <div className="space-y-3">
          <p className="text-base text-foreground">No numbers yet.</p>
          <p className="text-sm text-muted-foreground">Your agents have probably looked some up already. This reads them out of the Claude Code sessions on this computer. Nothing leaves it.</p>
          <CopyLine text="tract overhear --past" />
        </div>
      )}
      {shift && (
        <div className="space-y-1">
          <p className="text-base font-medium text-foreground">{moveWords(shift)}</p>
          <p className="text-sm text-muted-foreground tabular-nums">{aboutShift(shift)}</p>
          {repair && (
            <p className="text-sm text-muted-foreground">
              Done about it on {monthDay(repair.day)}: {plainChange(repair.says)}.{askOn(repair.day) > h.today && ` Whether it helped can be told from ${monthDay(askOn(repair.day))}.`}
            </p>
          )}
        </div>
      )}
      {line && (
        <div className="space-y-3">
          {lines.length > 1 && <div className="-mx-5 overflow-x-auto px-5"><SegmentedControl label="Which number" value={nameOf(line)} onValueChange={onMetric} options={lines.map((l) => ({ value: nameOf(l), label: nameOf(l) }))} /></div>}
          <Line days={line.days} marks={marks} breaks={h.shifts.filter((s) => s.source === line.source).map((s) => s.day)} label={nameOf(line)} />
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground outline-none hover:text-foreground focus-visible:underline">Numbers by day</summary>
            <table className="mt-2 w-full max-w-xs text-left tabular-nums">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 font-normal">Day</th>
                  <th className="py-1 text-right font-normal">{nameOf(line)}</th>
                </tr>
              </thead>
              <tbody>
                {[...line.days].reverse().map((d) => (
                  <tr key={d.day} className="border-t border-border">
                    <td className="py-1">{monthDay(d.day)}</td>
                    <td className="py-1 text-right">{many(d.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}
      <Changes title="Worked" tone="up" items={h.worked} says={saysOf} />
      <Changes title="Seen more, hardly anyone came" tone="wait" items={h.seen} says={saysOf} />
      <Changes title="Went down after" tone="down" items={h.hurt} says={saysOf} />
      <Changes title="Too early to say" tone="wait" items={h.waiting} says={waitWords} />
      <div className="space-y-1 text-xs text-muted-foreground tabular-nums">
        {line && (
          <p>
            {plural(h.changes, "change")} in 60 days. {h.judged} had enough numbers to judge; {h.unclear} of those made no clear difference.
          </p>
        )}
        {(line ? h.blind : []).map((b) => (
          <p key={b}>{b}</p>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ on the home

// Products whose numbers broke in the last three weeks, falls first. Nothing broke, nothing shows.
export function BrokeLately({ products, onOpen }: { products: ProductSummary[]; onOpen: (product: string) => void }) {
  const live = products.filter((p) => !p.problem && !p.missing);
  const all = useQueries({ queries: live.map((p) => ({ queryKey: keys.happened(p.id), queryFn: () => api.happened(p.id), staleTime: 60_000 })) });
  const broke = all
    .flatMap((q, i) => {
      const p = live[i];
      const s = q.data?.shifts.find((x) => daysFrom(x.day, q.data.today) <= RECENT);
      return p && s ? [{ p, s }] : [];
    })
    .sort((a, b) => Number(fell(b.s)) - Number(fell(a.s)) || (a.s.day < b.s.day ? 1 : -1));
  if (!broke.length) return null;
  return (
    <section aria-label="What happened lately" className="divide-y divide-border overflow-hidden rounded-panel bg-background ring-1 ring-border">
      {broke.map(({ p, s }) => (
        <button key={p.id} type="button" onClick={() => onOpen(p.id)} className="flex w-full items-start gap-3 px-5 py-3.5 text-left outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:bg-muted">
          <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", fell(s) ? "bg-destructive" : "bg-success")} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-foreground">
              {p.name}: {moveWords(s)}
            </span>
            <span className="block text-sm text-muted-foreground tabular-nums">{aboutShift(s)}</span>
          </span>
        </button>
      ))}
    </section>
  );
}
