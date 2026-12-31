// The same people, charged different ways, month by month: where one passes another and where the aim
// is. Run a finger along the months; drag any number under it and the lines move.

import { useMemo, useState } from "react";
import { amount, rangeOf, ready, run, type Model } from "@core/model.ts";
import { cn } from "@/lib/utils";
import { tryOf, tryPatch } from "@/work/surfaces/Model.data";
import { SMALL, money, type DrawProps } from "./draw";
import { useWidth } from "./useWidth";

const H = 150;
const DASH = ["", "6 5", "2 4", "10 3 2 3"];

export function Ways({ model, surface, change }: DrawProps & { model: Model }) {
  const kept = tryOf(model);
  const [live, setLive] = useState<Record<string, number> | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const set = live ?? kept;
  const [ref, width] = useWidth();
  const made = useMemo(() => {
    try {
      return ready(model);
    } catch {
      return null;
    }
  }, [model]);
  if (!made) return <p className="text-sm text-destructive">These numbers can't be worked out.</p>;
  const out = run(made, set);
  const lines = model.outputs.filter((o) => o.unit === "$");
  const shown = lines.length ? lines : model.outputs.slice(-1);
  const goal = model.goal && shown.some((o) => o.id === model.goal?.out) ? model.goal.at : null;
  const months = out[shown[0]?.id ?? ""]?.length ?? model.months;
  const most = Math.max(1, goal ?? 0, ...shown.flatMap((o) => out[o.id] ?? [])) * 1.1;
  const W = Math.max(280, width);
  const x = (m: number) => (months > 1 ? (m / (months - 1)) * (W - 8) + 4 : W / 2);
  const y = (v: number) => H - 4 - (v / most) * (H - 12);
  const at = month ?? months - 1;
  const [a, b] = [out.sold_once, out.monthly];
  const cross = a && b ? b.findIndex((v, k) => v > (a[k] ?? 0)) : -1;
  const keep = (next: Record<string, number>) => {
    setLive(null);
    change(tryPatch(model, next), `try:${surface.id}`);
  };
  return (
    <div ref={ref} className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <p className="text-sm text-muted-foreground tabular-nums">Month {at + 1}</p>
        {shown.map((o, i) => (
          <p key={o.id} className="flex items-baseline gap-2 text-sm">
            <svg width="20" height="8" aria-hidden><line x1="0" y1="4" x2="20" y2="4" stroke="currentColor" strokeWidth="2" strokeDasharray={DASH[i % DASH.length]} /></svg>
            <span className="text-muted-foreground">{o.name.replace(", a month", "")}</span>
            <span className="text-base font-medium tabular-nums">{money(out[o.id]?.[at] ?? 0)}</span>
          </p>
        ))}
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" style={{ height: H }} aria-hidden>
          <line x1="0" x2={W} y1={H - 4} y2={H - 4} stroke="var(--border)" />
          {goal !== null && <line x1="0" x2={W} y1={y(goal)} y2={y(goal)} stroke="var(--selection)" strokeWidth="1.5" strokeDasharray="5 4" />}
          {cross >= 0 && <line x1={x(cross)} x2={x(cross)} y1="0" y2={H - 4} stroke="var(--frame-line)" strokeDasharray="2 3" />}
          {shown.map((o, i) => <polyline key={o.id} fill="none" stroke="var(--foreground)" strokeWidth="2" strokeDasharray={DASH[i % DASH.length]} points={(out[o.id] ?? []).map((v, m) => `${x(m)},${y(v)}`).join(" ")} />)}
          <line x1={x(at)} x2={x(at)} y1="0" y2={H - 4} stroke="var(--foreground)" strokeOpacity="0.35" />
          {shown.map((o) => <circle key={o.id} cx={x(at)} cy={y(out[o.id]?.[at] ?? 0)} r="4" fill="var(--background)" stroke="var(--foreground)" strokeWidth="2" />)}
        </svg>
        {goal !== null && <span className="pointer-events-none absolute left-0 text-xs text-selection-ink" style={{ top: y(goal) + 4 }}>{money(goal)} a month</span>}
        <input type="range" min={0} max={months - 1} value={at} aria-label="Month" onChange={(e) => setMonth(Number(e.target.value))} className="absolute inset-0 w-full cursor-ew-resize opacity-0" />
      </div>
      {a && b && <p className="text-sm">{cross >= 0 ? `Monthly passes sold once in month ${cross + 1}.` : `Monthly never passes sold once in ${months} months.`}</p>}
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        {model.inputs.map((input) => {
          const v = set[input.id] ?? input.value;
          const r = rangeOf(input);
          const guess = v !== input.value || !input.from;
          return (
            <label key={input.id} className="block text-sm">
              <span className={cn("inline-block rounded-sm px-1 text-base font-medium tabular-nums", guess && "lab-guess")}><span className={cn(guess && "bg-background/85 px-0.5")}>{amount(v, input.unit)}</span></span>
              <span className="block truncate text-muted-foreground">{input.name}</span>
              <input type="range" className="block w-full accent-(--foreground)" min={Math.min(r.min, v)} max={Math.max(r.max, v)} step={r.step} value={v} aria-label={input.name} onChange={(e) => setLive({ ...set, [input.id]: Number(e.target.value) })} onPointerUp={() => live && keep(live)} onKeyUp={() => live && keep(live)} />
              <span className="line-clamp-1 text-xs text-muted-foreground">{v !== input.value ? "your guess" : input.from ? `from ${input.from}` : "a guess, nothing says"}</span>
            </label>
          );
        })}
      </div>
      {Object.keys(kept).length > 0 && <button type="button" className={SMALL} onClick={() => keep({})}>Put the numbers back</button>}
    </div>
  );
}
