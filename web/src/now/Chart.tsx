// The numbers of the thing you're in: its line with room for its scale and days, any others it has
// under it on the same time, and all of it again in words and as a table.

import { ChevronRight, X } from "lucide-react";
import { useId, useState } from "react";
import type { Series, Thing } from "@protocol/types.ts";
import { dayWords, numberWords, seriesWords, valueWords } from "@protocol/words.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Line, type Dated, type Time } from "./Line";

// The line to show when there's room for one: the one that broke last, or the first.
export const leadOf = (series: Series[] | undefined): Series | undefined => {
  const broke = (s: Series) => s.breaks.reduce((d, b) => (b.day > d ? b.day : d), "");
  return series?.reduce((best, s) => (broke(s) > broke(best) ? s : best), series[0] as Series);
};
// Said wherever a line nobody has trusted is drawn.
export const trust = (s: Series): string => (s.judged ? "" : `Filed by ${s.from.name}. Never used to say whether a change worked.`);

// Which days are on screen, the day pointed at, and picking days without dragging.
export function Days({ time, seen }: { time: Time; seen: Dated[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { from, to, point, span, onSpan } = time;
  const on = point ? seen.filter((d) => d.day === point) : [];
  const pick = (which: "from" | "to", v: string) => {
    if (!v || v < from || v > to) return;
    const s = { from, to, ...(span ?? {}), [which]: v };
    onSpan(s.from <= s.to ? s : { from: v, to: v });
  };
  return (
    <div className="pb-1">
      <div className="flex min-h-8 items-center justify-between gap-3 text-xs text-muted-foreground tabular-nums pointer-coarse:min-h-11">
        <p className="min-w-0 truncate" aria-hidden={point ? true : undefined}>
          {point ? (
            <>
              <span className="text-foreground">{dayWords(point)}</span>
              {on.length > 0 && ` · ${on.slice(0, 2).map((d) => d.name).join(" · ")}${on.length > 2 ? ` · ${on.length - 2} more` : ""}`}
            </>
          ) : (
            `${dayWords(from)} to ${dayWords(to)}`
          )}
        </p>
        {span ? (
          <button type="button" onClick={() => onSpan(null)} className="flex shrink-0 items-center gap-1 rounded-full bg-selection/12 py-1 pr-2 pl-3 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">
            {dayWords(span.from)} to {dayWords(span.to)} <X className="size-3" aria-hidden="true" />
            <span className="sr-only">Clear the days picked</span>
          </button>
        ) : (
          <Button size="sm" variant="ghost" className="-mr-3.5 text-xs font-normal pointer-coarse:min-h-11" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            Pick days
          </Button>
        )}
      </div>
      {open && (
        <div id={id} className="flex flex-wrap items-center gap-2 pb-3 text-xs text-muted-foreground">
          <label htmlFor={`${id}f`}>From</label>
          <Input id={`${id}f`} type="date" min={from} max={to} value={span?.from ?? from} onChange={(e) => pick("from", e.target.value)} className="h-8 w-38 text-xs pointer-coarse:h-11" />
          <label htmlFor={`${id}t`}>to</label>
          <Input id={`${id}t`} type="date" min={from} max={to} value={span?.to ?? to} onChange={(e) => pick("to", e.target.value)} className="h-8 w-38 text-xs pointer-coarse:h-11" />
          <Button size="sm" variant="ghost" className="text-xs pointer-coarse:min-h-11" onClick={() => setOpen(false)}>
            Close
          </Button>
        </div>
      )}
    </div>
  );
}

export function Chart({ thing, time, marks }: { thing: Thing; time: Time; marks: Dated[] }) {
  const series = (thing.series ?? []).filter((s) => s.days.length);
  const lead = leadOf(series);
  if (!lead) return null;
  const rest = series.filter((s) => s !== lead);
  const latest = (s: Series) => thing.values?.find((v) => v.label === s.label);
  return (
    <section aria-label="Its numbers" className="space-y-1">
      {/* The space on the right is where a row has its button, so every line ends on the same day. */}
      <div className="flex flex-col sm:flex-row sm:gap-5 sm:pr-12">
        <Named s={lead} now={latest(lead)} big className="sm:w-54" />
        <Line s={lead} time={time} marks={marks.filter((m) => !lead.breaks.some((b) => b.day === m.day))} height={180} big className="min-w-0 flex-1" />
      </div>
      {rest.map((s) => (
        <div key={`${s.metric} ${s.from.name}`} className="flex flex-col border-t border-border py-1.5 sm:flex-row sm:gap-5 sm:pr-12">
          <Named s={s} now={latest(s)} className="sm:w-64" />
          <Line s={s} time={time} height={48} className="min-w-0 flex-1" />
        </div>
      ))}
      <Table thing={thing} series={series} marks={marks} />
    </section>
  );
}

function Named({ s, now, big, className }: { s: Series; now: NonNullable<Thing["values"]>[number] | undefined; big?: boolean; className?: string }) {
  return (
    <div className={cn("shrink-0 py-1", className)}>
      {now && typeof now.value === "number" && <p className={cn("font-medium text-foreground tabular-nums", big ? "text-2xl tracking-tight" : "text-sm")}>{numberWords(now.value)}</p>}
      <p className="text-xs text-foreground">
        {s.label}
        {now?.unit ? ` ${now.unit}` : ""}
      </p>
      {now?.over && <p className="text-xs text-muted-foreground tabular-nums">{dayWords(now.over.from)} to {dayWords(now.over.to)}</p>}
      {!s.judged && <p className="max-w-[34ch] text-xs text-muted-foreground">{trust(s)}</p>}
    </div>
  );
}

function Table({ thing, series, marks }: { thing: Thing; series: Series[]; marks: Dated[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const days = [...new Set(series.flatMap((s) => s.days.map((d) => d[0])))].sort().reverse();
  const by = series.map((s) => new Map(s.days));
  const happened = (d: string) => [...series.flatMap((s) => s.breaks.filter((b) => b.day === d).map((b) => b.says)), ...marks.filter((m) => m.day === d && !series.some((s) => s.breaks.some((b) => b.day === d))).map((m) => m.name)].join(" ");
  return (
    <div className="border-t border-border pt-1">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="-ml-1 flex min-h-8 items-center gap-1 rounded-item px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">
        <ChevronRight className={cn("size-3.5 transition-transform duration-150", open && "rotate-90")} aria-hidden="true" />
        In words, and day by day
      </button>
      {open && (
        <div id={id} className="space-y-3 pb-3 pl-4.5">
          <div className="max-w-[70ch] space-y-1 text-sm text-muted-foreground tabular-nums">
            {series.map((s) => <p key={`${s.metric} ${s.from.name}`}>{seriesWords(s)}</p>)}
            {(thing.values ?? []).map((v) => <p key={v.id}>{valueWords(v)}.</p>)}
          </div>
          <div role="region" aria-label="Day by day" tabIndex={0} className="max-h-80 overflow-auto rounded-item outline-none ring-1 ring-border focus-visible:ring-2 focus-visible:ring-ring/60">
            <table className="w-full text-left text-xs tabular-nums">
              <caption className="sr-only">{thing.name}, day by day, newest first</caption>
              <thead className="sticky top-0 bg-background text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Day</th>
                  {series.map((s) => <th key={`${s.metric} ${s.from.name}`} scope="col" className="px-3 py-2 font-medium">{s.label}</th>)}
                  <th scope="col" className="px-3 py-2 font-medium">What happened</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d} className="border-t border-border">
                    <th scope="row" className="px-3 py-1.5 font-normal whitespace-nowrap text-foreground">{dayWords(d)}</th>
                    {by.map((m, i) => <td key={i} className="px-3 py-1.5 text-foreground">{((v) => (v === null || v === undefined ? <span className="text-muted-foreground">Not read</span> : numberWords(v)))(m.get(d))}</td>)}
                    <td className="px-3 py-1.5 text-muted-foreground">{happened(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
