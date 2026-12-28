// Everything and a business, as trays on the table: each one holds what's really in it, laid out by the
// same rule as inside, so you can see which has something standing up before you go in.

import { strongerFirst } from "@core/ideas.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { prefetch, useOnce } from "@/lib/protocol";
import { cn, plural } from "@/lib/utils";
import { Shape } from "../Tone";
import { hashOf, spaceOf } from "../where";
import { Hand } from "./Hand";
import { NO_SLIPS, rank, workOn, type Idea, type Ranked, type Slips } from "./read";
import { Behind, Blank, Guess, Near, sheets } from "./Slab";

const NAME = "outline-none after:absolute after:inset-0 after:rounded-panel focus-visible:after:ring-2 focus-visible:after:ring-selection";
const Counts = ({ i }: { i: Idea }) =>
  i.for + i.against > 0 ? (
    <p className="flex gap-3 text-xs text-muted-foreground tabular-nums">
      {i.for > 0 && <span className="flex items-center gap-1"><Shape tone="good" />{i.for} for</span>}
      {i.against > 0 && <span className="flex items-center gap-1"><Shape tone="bad" />{i.against} against</span>}
    </p>
  ) : <p className="text-xs text-muted-foreground">Not checked yet</p>;

// ---- every business

export function Businesses({ things, tick, onLeave }: { things: Thing[]; tick: number; onLeave: (at: Address) => void }) {
  const all = useOnce({ kind: "idea", limit: 200 }, tick).seen;
  const wants = useOnce({ kind: "goal", limit: 200 }, tick).seen;
  const by = Map.groupBy(all?.groups.flatMap((g) => g.things) ?? [], (t) => spaceOf(t.at));
  const goals = Map.groupBy((wants?.groups.flatMap((g) => g.things) ?? []).filter((g) => g.state?.id !== "away"), (t) => spaceOf(t.at));
  const trays = things.map((t) => ({ t, goals: goals.get(spaceOf(t.at)) ?? [], ranked: rank(by.get(spaceOf(t.at)) ?? []) }));
  // The one holding the idea that stands up best comes first, by the same rule as the ideas themselves.
  const order = (a: Ranked, b: Ranked) => (a.ideas[0] && b.ideas[0] ? strongerFirst(a.ideas[0], b.ideas[0]) : Number(!a.ideas[0]) - Number(!b.ideas[0]));
  trays.sort((a, b) => order(a.ranked, b.ranked));
  return (
    <section aria-label="Businesses you're working out">
      <ul className="grid gap-x-6 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
        {trays.map(({ t, goals: gs, ranked }, n) => {
          const big = n === 0 && ranked.ideas.length > 0 && trays.length > 1;
          const work = gs.map(workOn).find(Boolean) ?? ranked.ideas.find((i) => i.work)?.work ?? null;
          return (
            <li key={t.at} data-at={t.at} className={cn("picks-up relative flex min-w-0 flex-col gap-3", big && "md:col-span-2")}>
              {(ranked.ideas.length > 0 || work) && <Inside ranked={ranked} big={big} work={work} />}
              <div className={cn("space-y-0.5 px-1", !ranked.ideas.length && !work && "min-h-28 rounded-panel bg-foreground/4 p-5 shadow-tray")}>
                <h2 className="text-sm font-medium text-foreground"><a href={hashOf(t.at)} data-row="name" onPointerEnter={() => prefetch(t.at)} onFocus={() => prefetch(t.at)} onClick={() => onLeave(t.at)} className={NAME}>{t.name}</a></h2>
                <p className="line-clamp-2 text-sm text-muted-foreground">{gs[0]?.name ?? t.says}</p>
                {!ranked.ideas.length && <p className="pt-2 text-xs text-muted-foreground">{work ? "An agent is looking" : "No ideas yet"}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Inside({ ranked, big, work }: { ranked: Ranked; big: boolean; work: Address | null }) {
  const [first, ...rest] = ranked.ideas;
  const shown = rest.slice(0, big ? 6 : 4);
  return (
    <div className={cn("relative flex items-start gap-4 rounded-panel bg-foreground/4 p-5 shadow-tray", big ? "h-72" : "h-60")}>
      {first && (
        <div className={cn("slab flex min-w-0 flex-col gap-3 rounded-tile p-4", big ? "h-56 flex-[1.6] sm:p-6" : "h-40 flex-[1.4]")} data-lift={ranked.why ? "near" : "rest"} style={sheets(first.for)}>
          <div className="min-h-0 flex-1"><p className={cn("line-clamp-3 font-medium text-balance text-foreground", big ? "text-sm sm:text-xl sm:leading-snug sm:tracking-tight" : "text-sm")}>{first.thing.name}</p></div>
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
            {first.left !== null && <Guess n={first.left} className={cn("font-medium tracking-tight", big ? "text-4xl sm:text-5xl" : "text-2xl")} />}
            <Counts i={first} />
          </div>
        </div>
      )}
      {shown.length > 0 && (
        <ul aria-label="Behind it" className={cn("grid flex-1 content-start gap-3 pt-2", big && "sm:grid-cols-2")}>
          {shown.map((i, n) => (
            <li key={i.at} className={cn("slab flex h-14 items-center justify-center rounded-tile px-2 text-sm", big && n > 3 && "max-sm:hidden", !big && n > 2 && "hidden")} data-lift="flat" data-back={i.back ? "" : undefined} style={sheets(i.for)}>
              <span className="sr-only">{i.thing.name}: </span>
              {i.left === null ? <span className="text-xs text-muted-foreground">No sums</span> : <Guess n={i.left} />}
            </li>
          ))}
        </ul>
      )}
      {work && <Hand work={work} />}
    </div>
  );
}

// ---- one business

const MOST = 5;
export function Goals({ goals, ideas, slips, onLeave }: { goals: Thing[]; ideas: Thing[]; slips: Map<Address, Slips>; onLeave: (at: Address) => void }) {
  const live = goals.filter((g) => g.state?.id !== "away");
  const by = Map.groupBy(ideas, (t) => t.links?.find((l) => l.as === "for")?.to ?? "");
  const loose = by.get("") ?? [];
  const tray = (key: string, head: Thing | null, things: Thing[]) => {
    const { ideas: all, why } = rank(things);
    const looking = head ? workOn(head) : null;
    const [first, ...rest] = all;
    const more = all.length - MOST;
    return (
      <section key={key} data-at={head?.at} aria-label={head ? head.name : "Ideas on their own"} className="space-y-6 rounded-frame bg-foreground/4 p-4 shadow-tray sm:p-7">
        <h2 className="max-w-[60ch] text-base font-medium text-balance text-foreground">
          {head ? <a href={hashOf(head.at)} data-row="name" onPointerEnter={() => prefetch(head.at)} onFocus={() => prefetch(head.at)} onClick={() => onLeave(head.at)} className="underline-offset-4 outline-none hover:underline focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-ring/60">{head.name}</a> : "Ideas on their own"}
        </h2>
        {!first ? <Blank work={looking} className="grid min-h-40 place-items-center text-sm text-muted-foreground">{looking ? "" : "No ideas yet"}</Blank> : (
          <div className="grid items-start gap-6 xl:grid-cols-2">
            {why ? <Near i={first} slips={slips.get(first.at) ?? NO_SLIPS} why={why} onLeave={onLeave} /> : <Behind i={first} slips={slips.get(first.at) ?? NO_SLIPS} onLeave={onLeave} />}
            <div className="grid min-w-0 items-start gap-6">
              {rest.slice(0, MOST - 1).map((i) => <Behind key={i.at} i={i} slips={slips.get(i.at) ?? NO_SLIPS} onLeave={onLeave} />)}
              {looking && <Blank work={looking} className="min-h-24" />}
            </div>
          </div>
        )}
        {head && more > 0 && <a href={hashOf(head.at)} onClick={() => onLeave(head.at)} className="inline-flex min-h-11 items-center text-sm text-foreground underline decoration-foreground/25 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60">{plural(more, "more idea")}</a>}
      </section>
    );
  };
  if (!live.length && !loose.length) return null;
  return (
    <div className="space-y-8">
      {live.map((g) => tray(g.at, g, by.get(g.at) ?? []))}
      {loose.length > 0 && tray("loose", null, loose)}
    </div>
  );
}
