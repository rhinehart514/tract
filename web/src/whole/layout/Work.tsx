// The work its AI does, either side of one line: a person checks above it, AI works below. What stands
// where is only what the code shows, and the picture says what it is as it goes. Below the line is filled
// in once something has counted real jobs. Nothing here stands for a job nobody saw.

import type { ReactNode } from "react";
import { shortDay } from "@core/dates.ts";
import type { Piece } from "@core/picture.ts";
import type { Counted } from "@core/picturefacts.ts";
import { isStep } from "@core/shape.ts";
import { Tooltip } from "@/components/ui/tooltip";
import { num } from "../usePicture";
import type { Line } from "./places";

interface WorkProps {
  checks: Line;
  steps: Line;
  all: readonly Piece[];
  jobs: readonly Counted[];
  draw: (l: Line) => ReactNode;
}
export function Work({ checks, steps, all, jobs, draw }: WorkProps) {
  const its = all.filter((p) => isStep(p) && p.ai?.sure);
  // A check that's only likely doesn't count as one.
  const sure = new Set(all.filter((p) => p.is === "review" && p.ai?.sure).map((p) => p.key));
  const alone = its.filter((p) => !p.on.some((k) => sure.has(k))).length;
  const maybe = all.some((p) => p.is === "review" && p.ai && !p.ai.sure);
  return (
    <section aria-label="The work its AI does" data-jobs={jobs.length ? "yes" : "no"} className="wp-work">
      <div className="wp-above">
        <h2 className="text-sm font-medium">A person checks{!checks.shown.length && <span className="font-normal text-muted-foreground">: nowhere the code shows</span>}</h2>
        {checks.shown.length > 0 && draw(checks)}
      </div>
      <div className="wp-below">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="text-sm font-medium">AI does the work</h2>
          {jobs.length ? (
            <ul className="flex flex-wrap gap-x-4 text-sm">{jobs.slice(0, 4).map((j) => <li key={`${j.what}${j.from}`}><Tooltip label={`In the ${j.days} days to ${shortDay(j.through)}, from ${j.from}`}><span tabIndex={0} className="rounded-item outline-none focus-visible:ring-2 focus-visible:ring-selection"><span className="font-medium tabular-nums">{num(j.value)}</span> {j.what}</span></Tooltip></li>)}</ul>
          ) : <p className="text-sm text-muted-foreground">No jobs seen yet</p>}
        </div>
        {steps.shown.length ? <div className="text-foreground">{draw(steps)}</div> : <p className="py-3 text-sm text-muted-foreground">No AI steps were found in the code.</p>}
      </div>
      <p className="pt-1.5 text-xs text-pretty text-muted-foreground">
        {jobs.length ? "" : "This is what the code can do. Nothing tells Cofork about the jobs it has done. "}
        {its.length > 0 && (alone === its.length ? (maybe ? "Whether a person checks any of it can’t be told for sure." : "No step shows a check by a person.") : alone ? `${alone} of ${its.length} steps show no check by a person.` : "Every step shows a check by a person.")}
      </p>
    </section>
  );
}
