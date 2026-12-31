// What happened around a day: the number itself day by day, what shipped under it, what else moved, and
// what that rules in or out. Run along the days to read each one.

import { useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import { useLookAt } from "../../lab/shell/data";
import { cn } from "@/lib/utils";
import { count, dataIn, FOCUSABLE, shortDay, type DrawProps } from "./draw";
import { along, dayAt } from "./geometry";
import { useWidth } from "./useWidth";

interface Around {
  day: string;
  shifts: { metric: string; before: number; after: number; where: string[] }[];
  moves: { metric: string; before: number | null; after: number | null }[];
  shipped: { day: string; says: string }[];
  elsewhere: { site: string; times: number }[];
  rules: { out: boolean | null; says: string }[];
}
const H = 150;

export function Timeline({ things, picked, onPick }: DrawProps) {
  const thing = things[0];
  const a = dataIn<Around>(thing);
  const address = thing ? addressOf(partsOfAddress(thing.at).space) : null;
  const business = useLookAt(address).seen?.thing;
  const [ref, width] = useWidth();
  const [cursor, setCursor] = useState<string | null>(null);
  const [which, setWhich] = useState<string | null>(null);
  if (!a || !thing) return <p className="text-sm text-muted-foreground">Reading that day</p>;
  const metrics = [...new Set([...a.shifts.map((s) => s.metric), ...a.moves.map((m) => m.metric)])].filter((m) => business?.series?.some((s) => s.metric === m));
  const metric = which && metrics.includes(which) ? which : metrics[0];
  const series = business?.series?.find((s) => s.metric === metric);
  const days = series?.days ?? [];
  const from = days[0]?.[0] ?? a.day;
  const to = days.at(-1)?.[0] ?? a.day;
  const most = Math.max(1, ...days.map(([, v]) => v ?? 0));
  const W = Math.max(280, width);
  const x = (d: string) => 4 + along(d, from, to) * (W - 8);
  const y = (v: number) => H - 6 - (v / most) * (H - 24);
  // A day nobody read leaves a hole in the line, never a zero.
  const runs: [string, number][][] = [[]];
  for (const [d, v] of days) {
    if (v === null) runs.push([]);
    else runs.at(-1)?.push([d, v]);
  }
  const at = cursor ?? a.day;
  const read = days.find(([d]) => d === at)?.[1];
  const then = a.shipped.filter((s) => s.day === at);
  const group = (out: boolean | null, title: string) => {
    const rules = a.rules.filter((r) => r.out === out);
    return (
      <div>
        <h4 className="mb-1.5 border-b-2 pb-1 text-sm font-medium" style={{ borderColor: out === true ? "var(--frame-line)" : out === false ? "var(--foreground)" : "var(--selection)" }}>{title}</h4>
        {rules.length ? <ul className="space-y-2">{rules.map((r) => <li key={r.says} className={cn("text-sm", out === true && "text-muted-foreground")}>{r.says}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nothing yet</p>}
      </div>
    );
  };
  return (
    <div ref={ref} className="space-y-5">
      {series && <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <p className="text-sm text-muted-foreground tabular-nums">{shortDay(at)}</p>
        <p className="text-2xl font-medium tracking-tight tabular-nums">{read === null || read === undefined ? <span className="text-muted-foreground">not read</span> : count(read)}</p>
        {metrics.length > 1 ? (
          <span className="flex flex-wrap gap-x-3">
            {metrics.map((m) => <button key={m} type="button" aria-pressed={m === metric} onClick={() => setWhich(m)} className={cn("rounded-item text-sm", FOCUSABLE, m === metric ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>{m}</button>)}
          </span>
        ) : <p className="text-sm">{metric}</p>}
      </div>}
      {series ? (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H + 22}`} className="block w-full" style={{ height: H + 22 }} aria-hidden>
            <line x1="0" x2={W} y1={H - 6} y2={H - 6} stroke="var(--border)" />
            <rect x={x(a.day)} y="0" width={Math.max(0, W - x(a.day))} height={H - 6} fill="var(--muted)" opacity="0.6" />
            <line x1={x(a.day)} x2={x(a.day)} y1="0" y2={H - 6} stroke="var(--foreground)" strokeDasharray="3 3" />
            {runs.filter((r) => r.length).map((r) => <polyline key={r[0]?.[0]} fill="none" stroke="var(--foreground)" strokeWidth="1.75" strokeLinejoin="round" points={r.map(([d, v]) => `${x(d)},${y(v)}`).join(" ")} />)}
            {a.shipped.map((s, i) => <rect key={`${s.day}${i}`} x={x(s.day) - 1.5} y={H - 2 + (i % 2) * 7} width="3" height="7" fill="var(--claude)" />)}
            <line x1={x(at)} x2={x(at)} y1="0" y2={H + 20} stroke="var(--selection)" />
            {read !== null && read !== undefined && <circle cx={x(at)} cy={y(read)} r="4.5" fill="var(--background)" stroke="var(--selection)" strokeWidth="2" />}
          </svg>
          <span className="pointer-events-none absolute top-0 text-xs" style={{ left: Math.min(W - 70, x(a.day) + 6) }}>{shortDay(a.day)}</span>
          <input type="range" min={0} max={1000} value={Math.round(along(at, from, to) * 1000)} aria-label="Day" aria-valuetext={shortDay(at)} onChange={(e) => setCursor(dayAt(from, to, Number(e.target.value) / 1000))} className="absolute inset-0 w-full cursor-ew-resize opacity-0" />
          <p className="flex justify-between text-xs text-muted-foreground"><span>{shortDay(from)}</span><span>{shortDay(to)}</span></p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{thing.says}</p>
      )}
      {(then.length > 0 || a.shipped.length === 0) && (
        <p className="text-sm">
          {then.length ? then.map((s) => <span key={s.says} className="block"><span className="text-claude">Shipped</span> {s.says}</span>) : <span className="text-muted-foreground">Nothing shipped in the week before, as far as the repository shows.</span>}
        </p>
      )}
      {a.shifts.some((s) => s.where.length) && (
        <ul className="space-y-1.5">
          {a.shifts.flatMap((s) => s.where).slice(0, 4).map((w) => {
            const m = /^(.*?): ([\d,.]+) to ([\d,.]+)/.exec(w);
            if (!m) return <li key={w} className="text-sm">{w}</li>;
            const [before, after] = [Number(m[2]?.replace(/,/g, "")), Number(m[3]?.replace(/,/g, ""))];
            const top = Math.max(1, before, after, ...a.shifts.flatMap((q) => q.where).flatMap((q) => [.../: ([\d,.]+) to ([\d,.]+)/.exec(q)?.slice(1) ?? []].map((n) => Number(n.replace(/,/g, "")))));
            return (
              <li key={w} className="flex items-center gap-3 text-sm">
                <span className="w-28 shrink-0 truncate">{m[1]}</span>
                <span className="relative h-3 flex-1">
                  <span className="lab-unknown absolute inset-y-0 left-0 rounded-sm" style={{ width: `${(before / top) * 100}%` }} />
                  <span className="lab-measured absolute inset-y-0 left-0 rounded-sm" style={{ width: `${Math.max(0.4, (after / top) * 100)}%` }} />
                </span>
                <span className="w-36 shrink-0 text-right text-muted-foreground tabular-nums">{count(before)} to {count(after)} a day</span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="grid gap-5 sm:grid-cols-3">
        {group(false, "Ruled in")}
        {group(null, "Still open")}
        {group(true, "Ruled out")}
      </div>
      {a.elsewhere.length > 0 && <p className="text-sm text-muted-foreground">The same days elsewhere: {a.elsewhere.map((e) => `${e.site} ${e.times > 1.2 ? `rose ${e.times.toFixed(1)} times` : e.times < 0.8 ? `fell to ${Math.round(e.times * 100)}%` : "held"}`).join(", ")}.</p>}
      <button type="button" aria-pressed={picked.has(`${thing.at}#`)} onClick={() => onPick(thing.at, thing.name)} className={cn("rounded-item text-sm underline underline-offset-4", FOCUSABLE)}>Pick this day to ask about it</button>
    </div>
  );
}
