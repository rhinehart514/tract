// The weeks, as something to drag through: the channel is what it was then, with what was done.

import type { SystemData } from "@core/systemread.ts";
import { shortDay } from "@core/dates.ts";
import { weeksIn } from "../system/model.ts";

export function Scrub({ data, week, onWeek }: { data: SystemData; week: string | null; onWeek: (w: string | null) => void }) {
  const weeks = weeksIn(data);
  if (weeks.length < 2) return null;
  const at = week ? weeks.findIndex((w) => w.from === week) : weeks.length;
  const i = at < 0 ? weeks.length : at;
  const shown = weeks[i];
  const fellIn = (from: string) => data.steps.some((s) => s.broke && s.broke.day >= from && s.broke.day < (weeks[weeks.findIndex((w) => w.from === from) + 1]?.from ?? "9999"));
  // The first counted step, week by week, over the same positions as the handle: a day something broke is a drop here.
  const line = data.steps.find((s) => s.weeks.length > 1);
  const per = weeks.map((w) => {
    const x = line?.weeks.find((v) => v.from === w.from);
    return x ? x.value / x.days : null;
  });
  const top = Math.max(1e-9, ...per.map((v) => v ?? 0));
  const points = per.flatMap((v, k) => (v === null ? [] : [`${(k / weeks.length) * 1000},${38 - (v / top) * 34}`]));
  return (
    <div>
      {line && (
        <figure className="mx-2">
          <figcaption className="text-xs text-muted-foreground">
            {line.label}, a day, week by week. Top: {top >= 10 ? Math.round(top).toLocaleString("en-US") : top.toFixed(1)}.
          </figcaption>
          <svg viewBox="0 0 1000 40" preserveAspectRatio="none" className="h-10 w-full overflow-visible" role="img" aria-label={`${line.label} by week`}>
            <line x1="0" y1="39" x2="1000" y2="39" className="stroke-border" vectorEffect="non-scaling-stroke" />
            <polyline points={points.join(" ")} fill="none" className="stroke-foreground" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            {week && <line x1={(i / weeks.length) * 1000} y1="0" x2={(i / weeks.length) * 1000} y2="40" className="stroke-selection" vectorEffect="non-scaling-stroke" />}
          </svg>
        </figure>
      )}
      <div className="relative">
        <input
          type="range"
          min={0}
          max={weeks.length}
          step={1}
          value={i}
          aria-label="Go back through the weeks"
          aria-valuetext={shown ? `Week from ${shortDay(shown.from)}` : "Now"}
          onChange={(e) => onWeek(weeks[Number(e.target.value)]?.from ?? null)}
          className="scrub peer h-8 w-full cursor-ew-resize appearance-none bg-transparent outline-none [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-foreground [&::-moz-range-track]:h-px [&::-moz-range-track]:bg-muted-foreground [&::-webkit-slider-runnable-track]:h-px [&::-webkit-slider-runnable-track]:bg-muted-foreground/60 [&::-webkit-slider-thumb]:-mt-2 [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-ring/40"
        />
        <div aria-hidden="true" className="mx-2 flex justify-between text-xs text-muted-foreground">
          {[...weeks, null].map((w, k) => (
            <span key={w?.from ?? "now"} className="relative flex w-0 flex-col items-center whitespace-nowrap">
              <span className={`mb-0.5 size-1.5 rounded-full ${w && fellIn(w.from) ? "bg-destructive" : w?.changes.length ? "bg-foreground" : "bg-muted-foreground/30"}`} />
              <span className={`${k === i ? "font-medium text-foreground" : ""} ${k % 2 && k !== i ? "max-md:invisible" : ""}`}>{w ? shortDay(w.from) : "Now"}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// What was done in the week being looked at. It happened around then; it isn't called the cause.
export function Done({ data, week }: { data: SystemData; week: string }) {
  const changes = weeksIn(data).find((w) => w.from === week)?.changes ?? [];
  return (
    <section aria-label="What was done that week" aria-live="polite" className="max-w-2xl text-sm">
      <h2 className="text-base font-medium">Done the week from {shortDay(week)}</h2>
      {changes.length ? (
        <ul className="mt-2 space-y-1">
          {changes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-muted-foreground">No change is recorded for it.</p>
      )}
    </section>
  );
}
