// Pieces of ground seen from further off: each business on the home, each goal in a business. A sheet
// shows its ideas where they lie, and says which one is strongest and what it would leave.

import { money } from "@core/ideas.ts";
import type { Address, Group, Thing } from "@protocol/types.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { prefetch, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { leadOf, plotsOf, targetIn } from "./ground";
import { Land } from "./Land";
import { Pages } from "./Schedule";
import { hashOf, spaceOf } from "./where";

export function Sheet({ to, name, wants, ideas, state, big = false, onLeave }: { to: Address; name: string; wants: string; ideas: Thing[]; state?: string | undefined; big?: boolean; onLeave: (at: Address) => void }) {
  const plots = plotsOf(ideas);
  const lead = leadOf(plots);
  return (
    <li data-at={to} className="group/sheet relative flex min-w-0 flex-col border border-foreground bg-background transition-shadow duration-150 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring hover:shadow-float">
      <Land plots={plots} target={targetIn(wants)} picked={lead?.plot.at ?? null} as={big ? "still" : "bare"} className={cn("border-b border-foreground", big ? "h-60 sm:h-96" : plots.length ? "h-48" : "h-20")} />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <a href={hashOf(to)} data-row="name" onPointerEnter={() => prefetch(to)} onFocus={() => prefetch(to)} onClick={() => onLeave(to)} className={cn("font-medium wrap-anywhere text-foreground underline-offset-4 outline-none after:absolute after:inset-0 group-hover/sheet:underline", "text-base")}>{name}</a>
          {wants !== name && <p className="line-clamp-2 text-sm text-muted-foreground">{wants}</p>}
        </div>
        {lead ? (
          <div className="mt-auto flex items-end justify-between gap-4 border-t border-border pt-3">
            <div className="min-w-0 text-sm">
              <p className="text-muted-foreground">{lead.label}</p>
              <p className="truncate text-foreground">{lead.plot.thing.name}</p>
              <p className="tabular-nums"><Pages plot={lead.plot} /></p>
            </div>
            {lead.plot.left !== null && <p className={cn("text-2xl font-medium tracking-tight tabular-nums", lead.plot.left < 0 ? "text-destructive" : "text-foreground")}>{money(Math.round(lead.plot.left))}<span className="sr-only"> {lead.plot.left < 0 ? "lost" : "left"} in the first month</span></p>}
          </div>
        ) : (
          <p className="mt-auto border-t border-border pt-3 text-sm text-muted-foreground">{state ?? (plots.length ? `${plots.length} ideas, nothing to tell them apart yet` : "No ideas yet")}</p>
        )}
      </div>
    </li>
  );
}

const goalOf = (idea: Thing): Address | undefined => idea.links?.find((l) => l.as === "for")?.to;

// What's wanted in a business, each as its own ground.
export function Goals({ group, ideas, onLeave }: { group: Group; ideas: Thing[]; onLeave: (at: Address) => void }) {
  const live = group.things.filter((g) => g.state?.id !== "away");
  const away = group.things.filter((g) => g.state?.id === "away");
  return (
    <section aria-label={group.label} data-kind={group.kind} className="space-y-3">
      <h2 tabIndex={-1} className="text-base font-medium text-foreground outline-none">{group.label}</h2>
      <ul className={live.length > 1 ? "grid gap-5 sm:grid-cols-2" : ""}>
        {live.map((g) => <Sheet key={g.at} to={g.at} name={g.name} wants={g.name} ideas={ideas.filter((i) => goalOf(i) === g.at)} state={g.state?.id === "working" ? g.state.label : undefined} big={live.length < 2} onLeave={onLeave} />)}
      </ul>
      {away.length > 0 && <p className="text-sm text-muted-foreground">Put away: {away.map((g, i) => <span key={g.at}>{i > 0 && ", "}<a href={hashOf(g.at)} className="underline decoration-border underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">{g.name}</a></span>)}</p>}
    </section>
  );
}

// Every business still being worked out, as a sheet: which idea leads in it, and what it would leave.
export function Businesses({ products, tick, onLeave }: { products: Thing[]; tick: number; onLeave: (at: Address) => void }) {
  const mine = products.filter((p) => p.state?.id === "exploring");
  const goals = useOnce(mine.length ? { kind: "goal", limit: 200 } : null, tick).seen?.groups.flatMap((g) => g.things).filter((g) => g.state?.id !== "away");
  const ideas = useOnce(mine.length ? { kind: "idea", limit: 200 } : null, tick).seen?.groups.flatMap((g) => g.things);
  if (!mine.length) return null;
  // One with something on it before one nobody has looked at.
  const each = mine.map((p) => ({ p, wants: goals?.find((g) => spaceOf(g.at) === spaceOf(p.at)), ideas: (ideas ?? []).filter((i) => spaceOf(i.at) === spaceOf(p.at)) })).sort((a, b) => Number(b.ideas.length > 0) - Number(a.ideas.length > 0));
  return (
    <section aria-label="Being worked out" className="space-y-3">
      <h2 className="text-base font-medium text-foreground">Being worked out <span className="font-normal text-muted-foreground tabular-nums">{mine.length}</span></h2>
      <ul className="grid gap-5 sm:grid-cols-2">
        {!ideas ? mine.map((p) => <li key={p.at}><Skeleton className="h-72 w-full" /></li>) : each.map(({ p, wants, ideas: on }) => <Sheet key={p.at} to={p.at} name={p.name} wants={wants?.name ?? p.name} ideas={on} state={wants?.state?.id === "working" ? wants.state.label : undefined} onLeave={onLeave} />)}
      </ul>
    </section>
  );
}
