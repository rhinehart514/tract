// A goal, opened: its ground with the ideas on it, and the one in hand beside it, with what it could
// leave, what stands for and against it, and a guess to slide. The strongest is in hand when you arrive.
// Slide the guess and its plot moves; nothing is kept until it's kept on the idea's own page.

import { useState, type ReactNode } from "react";
import { money, workOut } from "@core/ideas.ts";
import type { Address, Can, Group, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/patterns/Skeleton";
import { placeQuery, prefetch, useList, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { counts, Said, sidesOf } from "./Evidence";
import { leadOf, pagesWords, plotsOf, RULE, sumsOf, targetIn, tried, type Lead, type Plot, type Tries, type Typed } from "./ground";
import { Key, Land, Sea, useSize } from "./Land";
import { Pages, Schedule } from "./Schedule";
import { hashOf } from "./where";

const picks = new Map<Address, Address>();

export function Survey({ at, wants, group, working, tick, tries, onTry, onPick, onAct, onLeave }: { at: Address; wants: string; group: Group; working: string; tick: number; tries: Tries; onTry: (at: Address, t: Typed | null) => void; onPick: (t: Thing) => void; onAct: (on: Thing, c: Can) => void; onLeave: (at: Address) => void }) {
  const [pages, setPages] = useState(1);
  // The place comes with enough to draw; the list read after it has every one, and what each can do.
  const { list } = useList(at, "idea", pages, tick);
  const things = list?.things ?? group.things;
  const kept = plotsOf(things);
  // By what's kept, not by a guess being slid: the ground under you doesn't renumber as you play.
  const lead = leadOf(kept);
  const plots = kept.map((p) => tried(p, tries[p.at]));
  const [mine, setMine] = useState(picks.get(at) ?? null);
  const [near, setNear] = useState<Address | null>(null);
  const picked = plots.find((p) => p.at === mine) ?? plots.find((p) => p.at === lead?.plot.at) ?? null;
  const pick = (to: Address) => {
    picks.set(at, to);
    setMine(to);
    const t = things.find((x) => x.at === to);
    if (t) onPick(t);
  };
  const lean = (to: Address | null) => {
    setNear(to);
    if (to) prefetch(to);
  };
  const sums = plots.some((p) => p.left !== null);
  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <div className="grid grid-cols-[minmax(0,1fr)] border border-foreground bg-background lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
          <Land plots={plots} target={targetIn(wants)} picked={picked?.at ?? null} near={near} onPick={pick} onNear={lean} glide={plots.some((p) => tries[p.at])} looking={working} label="Ideas, on the ground" className="h-60 sm:h-96 lg:h-[clamp(26rem,calc(100dvh-20.5rem),46rem)]" />
          <div className="border-foreground max-lg:border-t lg:h-[clamp(26rem,calc(100dvh-20.5rem),46rem)] lg:border-l">
            {picked ? <InHand key={picked.at} plot={picked} lead={lead} tick={tick} typed={tries[picked.at]} onTry={(t) => onTry(picked.at, t)} onAct={onAct} onLeave={onLeave} /> : <p className="p-6 text-sm text-muted-foreground">Nothing tells these apart yet: no pages read, no sums made. Pick one to look closer.</p>}
          </div>
        </div>
        <Key sums={sums} rule={RULE} />
      </div>
      <Schedule at={at} label={group.label} things={things} plots={kept} total={list?.total ?? group.total} more={Boolean(list?.more)} onMore={() => setPages(pages + 1)} picked={picked?.at ?? null} onNear={setNear} onAct={onAct} onLeave={onLeave} />
    </div>
  );
}

function InHand({ plot: p, lead, tick, typed, onTry, onAct, onLeave }: { plot: Plot; lead: Lead | null; tick: number; typed: Typed | undefined; onTry: (t: Typed | null) => void; onAct: (on: Thing, c: Can) => void; onLeave: (at: Address) => void }) {
  const { seen } = useOnce(placeQuery(p.at), tick);
  const s = sidesOf(seen?.groups.find((g) => g.kind === "evidence")?.things ?? []);
  const isLead = lead?.plot.at === p.at;
  const w = p.sums && workOut(p.sums);
  const keptBuy = sumsOf(p.thing)?.buy ?? 0;
  const moved = p.sums !== null && p.sums.buy !== keptBuy;
  const top = Math.min(100, Math.max(10, Math.ceil(Math.max(keptBuy * 2.5, (w?.even ?? 0) * 1.5))));
  const first = (p.thing.can ?? seen?.thing?.can)?.find((c) => c.act === "try" || c.act === "challenge");
  const wrong = p.thing.values?.find((v) => v.id === "wrong")?.value;
  const known = p.pages.for + p.pages.against > 0;
  return (
    <section aria-label="The idea in hand" className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 lg:p-6 lg:pb-2">
      <div className="space-y-1.5">
        <p className="text-sm text-muted-foreground">
          {moved ? `Trying another guess. Kept, it's ${money(Math.round(p.was?.left ?? 0))}.` : isLead ? <span className="font-medium text-foreground">{lead.label}.</span> : `Number ${p.n} of these.`} {moved ? "" : isLead ? lead.why : ["tried", "working"].includes(p.thing.state?.id ?? "") ? `${p.thing.state?.label}.` : ""}
        </p>
        <h2 className="text-2xl leading-tight font-medium tracking-tight text-balance wrap-anywhere text-foreground">{p.thing.name}</h2>
      </div>
      {w && p.sums ? (
        <div>
          <p aria-live="polite" className="space-y-1.5">
            <span className="flex items-end justify-between gap-4">
              <span className={cn("block text-figure font-normal tabular-nums", w.left < 0 ? "text-destructive" : "text-foreground")}>{money(Math.round(w.left))}</span>
              <span className="pb-1 text-right text-base font-medium whitespace-nowrap tabular-nums"><Pages plot={p} /></span>
            </span>
            <span className="block text-sm text-muted-foreground tabular-nums">
              {w.left < 0 ? "lost" : "left"} in the first month, if {p.sums.buy.toLocaleString("en-US")} in 100 buy
            </span>
          </p>
          <div className="relative mt-2 h-7 pointer-coarse:h-11">
            {w.even !== null && w.even > 0 && <span className="absolute top-1/2 h-4 border-l border-foreground" style={{ left: `calc(5.5px + (100% - 11px) * ${w.even / top})` }} />}
            <input type="range" aria-label="If this many of 100 buy" min={0} max={top} step={top > 20 ? 1 : 0.5} value={p.sums.buy} onChange={(e) => onTry({ ...typed, buy: e.target.value })} className="slide relative block" />
          </div>
          <div className="relative h-5 text-xs text-muted-foreground tabular-nums">
            {moved ? (
              <button type="button" onClick={() => onTry(null)} className="absolute top-1 left-0 rounded-item text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:-top-2 pointer-coarse:min-h-11">Put it back</button>
            ) : (
              w.even !== null && w.even > 0 && <span className="absolute top-1 whitespace-nowrap" style={{ left: `min(calc(5.5px + (100% - 11px) * ${w.even / top}), 55%)` }}>Breaks even at {w.even.toLocaleString("en-US", { maximumFractionDigits: 1 })} in 100</span>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nobody has worked out the money yet.</p>
      )}
      <div className="space-y-3.5 border-t border-border pt-4">
        {known && !seen && <Skeleton className="h-16 w-full" />}
        {known && seen && (
          <ul aria-label={pagesWords(p)} className="space-y-3.5">
            {[...s.for.filter(counts).slice(0, 2), ...s.against.filter(counts).slice(0, 2)].map((t) => <Said key={t.at} t={t} brief onLeave={onLeave} />)}
          </ul>
        )}
        {!known && <p className="text-sm text-foreground">No page speaks for it or against it yet.</p>}
        {!known && typeof wrong === "string" && <p className="text-sm text-muted-foreground">Wrong if: {wrong.charAt(0).toLowerCase() + wrong.slice(1)}</p>}
      </div>
      </div>
      <div className="flex flex-wrap gap-2 p-5 pt-3 lg:px-6">
        <a href={hashOf(p.at)} onPointerEnter={() => prefetch(p.at)} onClick={() => onLeave(p.at)} className="inline-flex h-9 items-center rounded-tile bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/85 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 pointer-coarse:min-h-11">Open it<span className="sr-only">, number {p.n}</span></a>
        {first && <Button variant="outline" className="pointer-coarse:min-h-11" onClick={() => onAct(p.thing, first)}>{first.label}</Button>}
      </div>
    </section>
  );
}

// Every idea in a place, as the list alone.
export function Ideas({ at, group, tick, onAct, onLeave }: { at: Address; group: Group; tick: number; onAct: (on: Thing, c: Can) => void; onLeave: (at: Address) => void }) {
  const [pages, setPages] = useState(1);
  const { list } = useList(at, group.kind, pages, tick);
  const things = list?.things ?? group.things;
  return <Schedule at={at} label={group.label} things={things} plots={plotsOf(things)} total={list?.total ?? group.total} more={Boolean(list?.more)} onMore={() => setPages(pages + 1)} onAct={onAct} onLeave={onLeave} />;
}

// Where an idea lies among the others for the same goal: the way back to them, and it moves as its guesses do.
export function Where({ t, tries, onLeave }: { t: Thing; tries: Tries; onLeave: (at: Address) => void }) {
  const goal = t.links?.find((l) => l.as === "for");
  const { seen } = useOnce(goal ? placeQuery(goal.to) : null);
  const group = seen?.groups.find((g) => g.kind === "idea");
  if (!goal) return null;
  const plots = plotsOf(group?.things ?? []).map((p) => tried(p, tries[p.at]));
  const n = plots.find((p) => p.at === t.at)?.n;
  return (
    <a href={hashOf(goal.to)} onPointerEnter={() => prefetch(goal.to)} onClick={() => onLeave(goal.to)} className="group/w block self-start border border-foreground outline-none hover:shadow-float focus-visible:ring-2 focus-visible:ring-ring max-lg:hidden">
      <Land plots={plots} target={targetIn(goal.name)} picked={t.at} as="bare" glide={tries[t.at] !== undefined} className="h-32" />
      <span className="block border-t border-foreground bg-background px-3 py-2 text-sm text-foreground group-hover/w:underline">{n && plots.length > 1 ? `Number ${n} of ${plots.length} for this goal` : "The goal it's for"}</span>
    </a>
  );
}

const Blank = ({ children, live = false }: { children?: ReactNode; live?: boolean }) => {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  return (
    <div ref={ref} className="relative grid min-h-96 place-items-center border border-foreground bg-background p-6 lg:min-h-[clamp(26rem,calc(100dvh-20.5rem),46rem)]">
      <svg aria-hidden="true" width={w} height={h} className="absolute inset-0"><Sea s={{ shore: null, shelf: null, ticks: [] }} w={w} h={h} /></svg>
      {children && (
        <div className="relative grid max-w-md justify-items-center gap-5 bg-background px-6 py-4 text-center">
          <svg viewBox="-40 -34 80 68" aria-hidden="true" className="h-24 sm:h-36">
            <path d="M-26,-14L-4,-26L24,-17L29,9L4,25L-25,16Z" fill="none" strokeWidth={0.8} strokeDasharray={live ? "6 4" : "3 2.2"} vectorEffect="non-scaling-stroke" strokeLinejoin="round" className={live ? "sight stroke-claude" : "stroke-muted-foreground"} />
          </svg>
          {children}
        </div>
      )}
    </div>
  );
};
// Ground being read, before anything's known about it.
export const Bare = () => <Blank />;
// Nobody has been here yet: what would happen if someone looked, and the ways to start. Or who's looking now.
export const Unsurveyed = ({ says, working, children }: { says: string; working: string; children: ReactNode }) => (
  <Blank live={working !== "" && !working.startsWith("Waiting")}>
    <p className="text-sm text-pretty text-foreground">{working ? <><span className="block font-medium">{working}</span> {says}</> : says}</p>
    {children}
  </Blank>
);
