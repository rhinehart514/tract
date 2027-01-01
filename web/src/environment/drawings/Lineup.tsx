// Businesses stacked on the same steps. A measured step is a solid bar on one log scale, an unmeasured
// one an open outline, so the place each goes dark lines up.

import type { Lineup } from "@core/lineup.ts";
import { hashOf } from "@/now/where";
import { inkOf } from "@/lib/ink";
import { cn } from "@/lib/utils";
import { logHeight } from "./geometry";

const count = (n: number) => (n >= 10 ? Math.round(n).toLocaleString("en-US") : (Math.round(n * 10) / 10).toString());

export function LineupGrid({ lineup, only }: { lineup: Lineup; only?: string[] }) {
  const businesses = lineup.businesses.filter((b) => !only || only.includes(b.space));
  // Only the steps somebody measures or two businesses have: the rest is all gaps.
  const rows = lineup.rows.filter((r) => r.cells.filter((c) => businesses.some((b) => b.space === c.space)).length > 1).slice(0, 7);
  const most = Math.max(1, ...rows.flatMap((r) => r.cells.map((c) => c.value ?? 0)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full table-fixed border-separate border-spacing-x-1 border-spacing-y-1 text-xs sm:border-spacing-x-2 sm:text-sm">
        <thead>
          <tr>
            <th className="w-24 text-left sm:w-40 font-normal text-muted-foreground"><span className="sr-only">Business</span></th>
            {rows.map((r) => <th key={r.role} scope="col" className="text-left font-normal text-muted-foreground">{r.word}</th>)}
          </tr>
        </thead>
        <tbody>
          {businesses.map((b) => (
            <tr key={b.space} className="align-bottom">
              <th scope="row" className="pt-3 text-left align-bottom font-medium break-words">
                <a href={hashOf(b.space)} className="rounded-item outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">{b.name}</a>
              </th>
              {rows.map((r) => {
                const c = r.cells.find((x) => x.space === b.space);
                const broke = c && b.step === c.step;
                return (
                  <td key={r.role} className="pt-3 align-bottom">
                    {c ? (
                      <>
                        <p className={cn("truncate tabular-nums", c.value === null && "text-muted-foreground")}>{c.value === null ? <><span className="max-sm:hidden">not measured</span><span className="sm:hidden" aria-label="not measured">?</span></> : count(c.value)}</p>
                        <div className="mt-1 flex h-1.5 items-center">
                          {c.value === null ? <div className={cn("h-1.5 w-full rounded-sm", broke ? "lab-need" : "lab-unknown")} /> : <div className="h-1.5 rounded-sm" style={{ width: `${logHeight(c.value ?? 0, most, 100, 3)}%`, background: inkOf(b.space) }} />}
                        </div>
                      </>
                    ) : (
                      <p className="truncate text-muted-foreground"><span className="max-sm:hidden">no such step</span><span className="sm:hidden" aria-label="no such step">–</span></p>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-muted-foreground">Counted over the last 28 days, on a log scale. Solid is measured, open is not. A blue outline is where that business is held back.</p>
      <ul className="mt-2 space-y-1 text-sm">
        {businesses.map((b) => <li key={b.space}><span className="font-medium">{b.name}.</span> <span className="text-muted-foreground">{b.holds}</span></li>)}
      </ul>
    </div>
  );
}
