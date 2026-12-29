// A list drawn as a chart: each thing's own numbers through time when they have them, else one value
// set against the others. One ink, every bar named and numbered where it is, so it reads without a
// legend; the rows are its table.

import { useState } from "react";
import { numberWords, valueText } from "@protocol/words.ts";
import type { Thing } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { Line, type Span, type Time } from "@/now/Line";
import { leadOf } from "@/now/Chart";
import { pickKey, type SurfaceProps } from "../types";
import { numberColumns } from "./listData";

export function ListChart({ p, things, by, onBy }: { p: SurfaceProps; things: Thing[]; by: string | undefined; onBy: (id: string) => void }) {
  const [point, setPoint] = useState<string | null>(null);
  const [span, setSpan] = useState<Span | null>(null);
  const lined = things.flatMap((t) => ((s) => (s ? [{ t, s }] : []))(leadOf(t.series?.filter((x) => x.days.length))));
  const pick = (t: Thing, more: boolean) => (p.picked.has(pickKey({ at: t.at })) && !more ? p.onOpen({ at: t.at, name: t.name }) : p.onPick({ at: t.at, name: t.name }, more));
  const name = (t: Thing) => (
    <button type="button" aria-pressed={p.picked.has(pickKey({ at: t.at }))} onClick={(e) => pick(t, e.shiftKey || e.metaKey)} className="min-w-0 truncate rounded-item text-left text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
      {t.name}
    </button>
  );

  if (lined.length) {
    const days = lined.flatMap(({ s }) => [s.days[0]?.[0] ?? s.through, s.through]).sort();
    const time: Time = { from: days[0] ?? "", to: days.at(-1) ?? "", point, span, onPoint: setPoint, onSpan: setSpan };
    return (
      <ul>
        {lined.slice(0, 40).map(({ t, s }) => (
          <li key={t.at} className={cn("border-b border-border px-4 py-2 last:border-0", p.picked.has(pickKey({ at: t.at })) && "bg-selection/8")}>
            <div className="flex items-baseline justify-between gap-3">
              {name(t)}
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {numberWords(s.days.findLast((d) => d[1] !== null)?.[1] ?? 0)} {s.label}
              </span>
            </div>
            <Line s={s} time={time} height={40} />
          </li>
        ))}
        {lined.length > 40 && <li className="px-4 py-2 text-xs text-muted-foreground">40 of {numberWords(lined.length)}</li>}
      </ul>
    );
  }

  const columns = numberColumns(things);
  const column = columns.find((c) => c.id === by) ?? columns[0];
  if (!column) return <p className="px-4 py-6 text-center text-sm text-muted-foreground">No numbers to draw yet.</p>;
  const rows = things
    .flatMap((t) => {
      const v = t.values?.find((x) => x.id === column.id);
      return v && typeof v.value === "number" ? [{ t, v, n: v.value }] : [];
    })
    .sort((a, b) => b.n - a.n)
    .slice(0, 100);
  const low = Math.min(0, ...rows.map((r) => r.n));
  const all = Math.max(0, ...rows.map((r) => r.n)) - low || 1;
  const zero = (-low / all) * 100;
  return (
    <figure className="px-4 pb-3">
      <figcaption className="flex flex-wrap gap-1 py-1">
        {columns.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === column.id} onClick={() => onBy(c.id)} className={cn("rounded-full px-2.5 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11", c.id === column.id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {c.label}
          </button>
        ))}
      </figcaption>
      <ul aria-label={`${column.label}, most first`}>
        {rows.map(({ t, v, n }) => (
          <li key={t.at} className={cn("-mx-2 rounded-item px-2 py-1 hover:bg-muted/60", p.picked.has(pickKey({ at: t.at })) && "bg-selection/8")}>
            <div className="flex items-baseline justify-between gap-3">
              {name(t)}
              <span className="shrink-0 text-xs text-foreground tabular-nums">{valueText({ ...v, over: undefined })}</span>
            </div>
            <div aria-hidden="true" className="relative mt-0.5 h-1.5">
              <span className={cn("absolute inset-y-0 bg-foreground/75", n < 0 ? "rounded-l-sm" : "rounded-r-sm")} style={{ left: `${n < 0 ? zero + (n / all) * 100 : zero}%`, width: `${Math.max(n ? 0.5 : 0, (Math.abs(n) / all) * 100)}%` }} />
              <span className="absolute -inset-y-0.5 w-px bg-border" style={{ left: `${zero}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}
