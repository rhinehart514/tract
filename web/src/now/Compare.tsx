// Several things of one kind side by side: a column each, a row for everything they all say about
// themselves. For any kind whose things carry the same values, so choosing between ideas needs nothing
// of its own here.

import type { Can, Thing, Value } from "@protocol/types.ts";
import { valueText } from "@protocol/words.ts";
import { Button } from "@/components/ui/button";
import { prefetch } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Tally } from "./Case";
import { weightOf } from "./Front";
import { standingOf } from "./ideas";
import { StateSays } from "./Tone";
import { hashOf } from "./where";

const here = (things: Thing[]) => things.filter((t) => t.state?.id !== "away");
const rowsOf = (things: Thing[]): Pick<Value, "id" | "label">[] => {
  const seen = new Map<string, { id: string; label: string; n: number }>();
  for (const t of things) for (const v of t.values ?? []) if (v.value !== null) seen.set(v.id, { id: v.id, label: v.label, n: (seen.get(v.id)?.n ?? 0) + 1 });
  // What it comes to is read first; the pages are counted under each name already.
  return [...seen.values()].filter((v) => v.id !== "for" && v.id !== "against").sort((a, b) => Number(b.id === "left") - Number(a.id === "left"));
};
// Worth a look side by side: more than one, with enough said the same way to compare.
export const comparable = (things: Thing[]): boolean => {
  const live = here(things);
  if (live.length < 2 || live.some((t) => t.series?.length)) return false;
  const shared = (live[0]?.values ?? []).filter((v) => live.every((t) => t.values?.some((x) => x.id === v.id)));
  return shared.length >= 4;
};

const HEAD = "sticky left-0 z-raised w-28 min-w-28 bg-background py-3 pr-4 text-left align-top text-xs font-normal text-muted-foreground sm:w-40 sm:min-w-40";

export function Compare({ things, label, onAct, onLeave }: { things: Thing[]; label: string; onAct: (on: Thing, c: Can) => void; onLeave: (at: string) => void }) {
  const live = here(things);
  // What to do with one: its first two, and its last, which is how it's let go.
  const offers = (t: Thing) => { const c = t.can ?? []; return c.length > 3 ? [...c.slice(0, 2), ...c.slice(-1)] : c; };
  return (
    <div role="region" tabIndex={0} aria-label={`${label}, side by side`} className="relative overflow-x-auto overscroll-x-contain outline-none focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-ring/60">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <td className={HEAD} />
            {live.map((t) => (
              <th key={t.at} scope="col" data-at={t.at} className="w-64 min-w-64 border-b border-foreground py-3 pr-6 text-left align-top font-normal">
                <a href={hashOf(t.at)} data-row="name" onPointerEnter={() => prefetch(t.at)} onFocus={() => prefetch(t.at)} onClick={() => onLeave(t.at)} className={cn("block text-xl leading-tight tracking-tight text-balance text-foreground underline-offset-4 hover:underline pointer-coarse:py-2", weightOf(t))}>{t.name}</a>
                {t.kind === "idea" && standingOf(t).for + standingOf(t).against > 0 ? <span className="flex items-center gap-3 pt-3 text-xs text-muted-foreground"><Tally n={standingOf(t)} className="w-20" />{standingOf(t).for} for, {standingOf(t).against} against</span> : <StateSays state={t.state} says="" name="" className="pt-2" />}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className={cn(HEAD, "border-b border-foreground")}>What it is</th>
            {live.map((t) => <td key={t.at} className="border-b border-foreground py-3 pr-6 align-top wrap-anywhere text-foreground">{t.says}</td>)}
          </tr>
          {rowsOf(live).map((r) => (
            <tr key={r.id}>
              <th scope="row" className={cn(HEAD, "border-b border-foreground")}>{r.label}</th>
              {live.map((t) => {
                const v = t.values?.find((x) => x.id === r.id);
                const known = v !== undefined && v.value !== null;
                return <td key={t.at} className={cn("border-b border-foreground py-3 pr-6 align-top wrap-anywhere tabular-nums", known ? "text-foreground" : "text-muted-foreground", known && r.id === "left" && "text-third font-light tracking-tight")}>{known ? valueText(v) : "Not said"}</td>;
              })}
            </tr>
          ))}
          {live.some((t) => t.can?.length) && (
            <tr>
              <td className={HEAD} />
              {live.map((t) => (
                <td key={t.at} className="py-3 pr-6 align-top">
                  <div className="-ml-3.5 flex flex-col items-start">
                    {offers(t).map((c) => <Button key={c.act} size="sm" variant="ghost" className="pointer-coarse:min-h-11" aria-label={`${c.label}: ${t.name}`} onClick={() => onAct(t, c)}>{c.label}</Button>)}
                  </div>
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
