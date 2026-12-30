// The same plots as a list, in the order the rule puts them: everything the sheet shows, in words, for
// a keyboard, a screen reader, a phone, or anyone who'd rather read. Or side by side.

import { useState } from "react";
import { money } from "@core/ideas.ts";
import type { Can, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { prefetch } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { comparable, Compare } from "./Compare";
import type { Plot } from "./ground";
import { Figure } from "./Plot";
import { hashOf } from "./where";

const FIRST = 12;
const sides = new Map<string, boolean>();

export function Pages({ plot: p }: { plot: Plot }) {
  if (!p.pages.for && !p.pages.against) return <span className="text-muted-foreground">Not checked</span>;
  return (
    <>
      {p.pages.for > 0 && <span className="text-primary">{p.pages.for} for</span>}
      {p.pages.for > 0 && p.pages.against > 0 && <span className="text-muted-foreground">, </span>}
      {p.pages.against > 0 && <span className="text-destructive">{p.pages.against} against</span>}
    </>
  );
}

export function Schedule({ at, label, things, plots, total, more, onMore, picked, onNear, onAct, onLeave }: { at: string; label: string; things: Thing[]; plots: Plot[]; total: number; more: boolean; onMore: () => void; picked?: string | null; onNear?: (at: string | null) => void; onAct: (on: Thing, c: Can) => void; onLeave: (at: string) => void }) {
  const [side, setSide] = useState(sides.get(at) ?? false);
  const [all, setAll] = useState(false);
  const choice = comparable(things);
  const away = things.filter((t) => t.state?.id === "away");
  const rows = all ? plots : plots.slice(0, FIRST);
  return (
    <section aria-label={label} data-kind="idea">
      <div className="flex min-h-11 items-center gap-4 border-b border-foreground pb-2">
        <h2 tabIndex={-1} className="flex-1 text-base font-medium text-foreground outline-none">
          {label} <span className="font-normal text-muted-foreground tabular-nums">{plots.length}</span>
        </h2>
        {choice && <SegmentedControl label={`How to see ${label}`} options={[{ value: "list", label: "List" }, { value: "side", label: "Side by side" }]} value={side ? "side" : "list"} onValueChange={(v) => { sides.set(at, v === "side"); setSide(v === "side"); }} />}
      </div>
      {choice && side ? (
        <Compare things={plots.map((p) => p.thing)} label={label} onAct={onAct} onLeave={onLeave} />
      ) : (
        <ol>
          {rows.map((p) => (
            <li key={p.at} data-at={p.at} onPointerEnter={() => onNear?.(p.at)} onPointerLeave={() => onNear?.(null)} className={cn("group/row relative grid grid-cols-[1rem_3.5rem_minmax(0,1fr)_auto] items-center gap-x-3 sm:gap-x-4 border-b border-border py-2.5 hover:bg-surface sm:grid-cols-[1.25rem_3.5rem_minmax(0,1fr)_8rem_6.5rem]", p.at === picked && "bg-surface")}>
              <span className="text-right text-sm text-muted-foreground tabular-nums">{p.n}</span>
              <Figure at={p.at} pages={p.pages} held={p.at === picked} />
              <div className="min-w-0">
                {/* The whole row is the way in. */}
                <a href={hashOf(p.at)} data-row="name" onPointerEnter={() => prefetch(p.at)} onFocus={() => { prefetch(p.at); onNear?.(p.at); }} onBlur={() => onNear?.(null)} onClick={() => onLeave(p.at)} className="text-sm font-medium wrap-anywhere text-foreground underline-offset-4 outline-none after:absolute after:inset-0 group-hover/row:underline focus-visible:after:ring-2 focus-visible:after:ring-ring">{p.thing.name}</a>
                <p className="line-clamp-1 text-sm text-muted-foreground max-sm:hidden">{["tried", "working"].includes(p.thing.state?.id ?? "") ? p.thing.state?.label : p.thing.values?.find((v) => v.id === "who")?.value}</p>
                <p className="text-sm tabular-nums sm:hidden"><Pages plot={p} /></p>
              </div>
              <p className="text-sm tabular-nums max-sm:hidden"><Pages plot={p} /></p>
              <p className={cn("text-right text-base font-medium tabular-nums", p.left === null ? "text-sm font-normal text-muted-foreground" : p.left < 0 ? "text-destructive" : "text-foreground")}>
                {p.left === null ? "No sums yet" : money(Math.round(p.left))}
                {p.left !== null && <span className="sr-only"> {p.left < 0 ? "lost" : "left"} in the first month</span>}
              </p>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-x-4 pt-2 text-sm text-muted-foreground">
        {!side && (rows.length < plots.length || more) && <Button size="sm" variant="ghost" className="-ml-3.5 pointer-coarse:min-h-11" onClick={() => (rows.length < plots.length ? setAll(true) : onMore())}>Show {rows.length < plots.length ? plots.length - rows.length : total - things.length} more<span className="sr-only"> of {label}</span></Button>}
        {away.length > 0 && (
          <details>
            <summary className="cursor-pointer rounded-item outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">{away.length} put away</summary>
            <ul className="space-y-1 pt-2">
              {away.map((t) => <li key={t.at} data-at={t.at}><a href={hashOf(t.at)} data-row="name" onClick={() => onLeave(t.at)} className="text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:inline-block pointer-coarse:py-3">{t.name}</a> <span>{t.more?.[0]}</span></li>)}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
