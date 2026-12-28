// Ideas as a front page. The one that stands best leads, huge; the rest run at sizes that follow. A
// headline is set heavier for every page behind it, so a guess is thin and a backed idea is black. Money
// is always thin, because it always rests on guesses. One put away is struck, not hidden.

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Address, Can, Thing } from "@protocol/types.ts";
import { money } from "@core/ideas.ts";
import { whyFirst } from "@core/standing.ts";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { prefetch, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { CaseBand, Tally } from "./Case";
import { comparable, Compare } from "./Compare";
import { buyOf, caseOf, evidenceBy, headline, isAway, standingOf, strongestFirst, whyAway } from "./ideas";
import { hashOf, spaceOf } from "./where";

// How heavy a name is set: nothing but a guess, one page for it, two, three or more.
const WEIGHT = ["font-light", "font-semibold", "font-extrabold", "font-black"];
export const weightOf = (t: Thing): string => WEIGHT[Math.min(standingOf(t).for, 3)] ?? "font-light";
// Longer names are set smaller, so none of them fills the page by itself.
export const fit = (s: string): "short" | "mid" | "long" => (s.length <= 28 ? "short" : s.length <= 46 ? "mid" : "long");

type Tier = "lead" | "second" | "third" | "index";
const HEAD: Record<Tier, string> = { lead: "text-lead", second: "text-second", third: "text-third", index: "text-lg leading-snug" };
const MONEY: Record<Tier, string> = { lead: "text-money", second: "text-second", third: "text-third", index: "text-lg leading-snug" };

export function Headline({ t, tier, onLeave }: { t: Thing; tier: Tier; onLeave?: ((from: Address) => void) | undefined }) {
  const { head, rest } = headline(t.name);
  const near = () => prefetch(t.at);
  return (
    <a href={hashOf(t.at)} data-row="name" aria-label={rest ? t.name : undefined} onPointerEnter={near} onPointerDown={near} onFocus={near} onClick={() => onLeave?.(t.at)} className="group/h block w-fit max-w-full text-foreground">
      <span data-fit={fit(head)} className={cn("headline block text-balance", HEAD[tier], weightOf(t))}>{head}</span>
      {rest && <span className={cn("block text-balance text-muted-foreground", tier === "lead" ? "pt-3 text-xl" : tier === "second" ? "pt-1.5 text-base" : "pt-0.5 text-sm")}>{rest.charAt(0).toUpperCase() + rest.slice(1)}</span>}
    </a>
  );
}

// What it could earn. Said to be a guess in words as well as by its weight.
export function Money({ t, tier }: { t: Thing; tier: Tier }) {
  const { left } = standingOf(t);
  const buy = buyOf(t);
  if (left === null) return <p className="text-sm text-muted-foreground">No numbers in it yet</p>;
  return (
    <p className="tabular-nums">
      <span data-long={left <= -1000 || left >= 10000 || undefined} className={cn("money block font-extralight whitespace-nowrap", MONEY[tier])}>{money(Math.round(left))}</span>
      <span className={cn("block text-balance text-muted-foreground", tier === "second" && "sm:ml-auto sm:max-w-[18ch]", tier === "lead" ? "pt-3 text-sm" : "pt-1.5 text-xs")}>
        {left < 0 ? "lost" : "left"} in month one{tier === "index" ? "" : buy === null ? ", if the guesses hold" : `, if ${buy.toLocaleString("en-US")} in 100 buy`}
      </span>
    </p>
  );
}

const Working = ({ t }: { t: Thing }) => (t.state?.id === "working" || t.state?.id === "tried" ? <p className={cn("text-sm font-medium", t.state.id === "working" && "press-work")}>{t.state.label}</p> : null);

interface Said {
  evidence: Thing[];
  onLeave: (from: Address) => void;
  over?: ReactNode;
}
export function Lead({ t, evidence, onLeave, over }: Said & { t: Thing }) {
  const n = standingOf(t);
  return (
    <article data-at={t.at} className="space-y-6 sm:space-y-8">
      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="press-measure min-w-0 space-y-3">
          {over}
          <h3><Headline t={t} tier="lead" onLeave={onLeave} /></h3>
          <Working t={t} />
        </div>
        <div className="self-end lg:text-right"><Money t={t} tier="lead" /></div>
      </div>
      <CaseBand big n={n} pages={caseOf(evidence)}>
        <p className="border-t border-foreground pt-3 text-sm text-muted-foreground">No page backs it yet, and none stands against it.</p>
      </CaseBand>
    </article>
  );
}
export function Story({ t, tier, evidence, onLeave, over }: Said & { t: Thing; tier: "second" | "third" }) {
  const n = standingOf(t);
  return (
    <article data-at={t.at} className="flex h-full flex-col gap-4 border-t-2 border-foreground pt-4">
      {over}
      <div className={cn("grid flex-1 content-start gap-x-6 gap-y-3", tier === "second" && "sm:grid-cols-[minmax(0,1fr)_auto]")}>
        <div className="min-w-0 space-y-2">
          <h3><Headline t={t} tier={tier} onLeave={onLeave} /></h3>
          <Working t={t} />
        </div>
        <div className={tier === "second" ? "sm:text-right" : ""}><Money t={t} tier={tier} /></div>
      </div>
      <CaseBand n={n} pages={caseOf(evidence)} />
    </article>
  );
}
const Line = ({ t, onLeave }: { t: Thing; onLeave: (from: Address) => void }) => {
  const n = standingOf(t);
  return (
    <article data-at={t.at} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 border-t border-foreground pt-3">
      <h3><Headline t={t} tier="index" onLeave={onLeave} /></h3>
      <div className="text-right"><Money t={t} tier="index" /></div>
      {n.for + n.against > 0 && (
        <p className="col-span-2 flex items-center gap-3 text-xs text-muted-foreground">
          <Tally n={n} className="w-24" />
          {n.for} for, {n.against} against
        </p>
      )}
    </article>
  );
};
export const Struck = ({ things, onLeave }: { things: Thing[]; onLeave: (from: Address) => void }) => (
  <section aria-label="Put away" className="space-y-3 border-t border-foreground pt-3">
    <h3 className="text-sm text-muted-foreground">Put away</h3>
    <ul className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
      {things.map((t) => (
        <li key={t.at} data-at={t.at}>
          <a href={hashOf(t.at)} data-row="name" onPointerEnter={() => prefetch(t.at)} onFocus={() => prefetch(t.at)} onClick={() => onLeave(t.at)} className="headline block w-fit max-w-full text-third font-light pointer-coarse:py-2"><s className="struck">{t.name}</s></a>
          {whyAway(t) && <p className="pt-1 text-sm text-muted-foreground">{whyAway(t)}</p>}
        </li>
      ))}
    </ul>
  </section>
);

// Up and down go from headline to headline, as they do along any list here.
export const useArrows = () => {
  const root = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-row="name"]');
    if (!by || !from || e.metaKey || e.ctrlKey || e.altKey) return;
    const all = [...(root.current?.querySelectorAll<HTMLElement>('[data-row="name"]') ?? [])];
    e.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, all.indexOf(from) + by))]?.focus();
  };
  return { ref: root, onKeyDown };
};
// Evidence for every idea in a business, read once and again when anything here changes.
export const useEvidence = (space: string, tick: number, want = true): Map<Address, Thing[]> => {
  const { seen } = useOnce(want ? { ...(space ? { at: space } : {}), kind: "evidence", limit: 200 } : null, tick);
  return useMemo(() => evidenceBy(seen?.groups.flatMap((g) => g.things) ?? []), [seen]);
};

const PAGE = 6;
const sides = new Map<string, boolean>();
export function Front({ at, things, label, tick, lead = true, busy = false, onAct, onLeave }: { at: Address; things: Thing[]; label: string; tick: number; lead?: boolean; busy?: boolean; onAct: (t: Thing, c: Can) => void; onLeave: (from: Address) => void }) {
  const [side, setSide] = useState(sides.get(at) ?? false);
  const evidence = useEvidence(spaceOf(at), tick);
  const arrows = useArrows();
  const live = strongestFirst(things);
  const away = things.filter(isAway);
  const { called, why } = whyFirst(live.map(standingOf));
  const said = (t: Thing) => ({ t, evidence: evidence.get(t.at) ?? [], onLeave });
  const first = lead ? live[0] : undefined;
  const others = lead ? live.slice(1) : live;
  // Two beside each other, then three; an odd one out isn't left alone in a row of three.
  const seconds = others.slice(0, others.length === 3 || others.length === 1 ? others.length : 2);
  const thirds = others.slice(seconds.length, PAGE - 1);
  const rest = others.slice(seconds.length + thirds.length);
  return (
    <section aria-label={label} data-kind="idea" className="space-y-6">
      {(first || comparable(things)) && (
        <div className={cn("flex flex-wrap items-center gap-x-6 gap-y-3 border-t-4 border-foreground pt-3", busy && "press-rule")}>
          <h2 tabIndex={-1} className="min-w-0 flex-1 text-sm text-muted-foreground sm:basis-72">
            {lead && !side ? <><span className="font-semibold text-foreground">{called}</span>{live.length > 1 && <span className="max-sm:sr-only">. {why}</span>}</> : <span className="font-semibold text-foreground">{label}</span>}
          </h2>
          {comparable(things) && <SegmentedControl label={`How to see ${label}`} options={[{ value: "page", label: "Front page" }, { value: "side", label: "Side by side" }]} value={side ? "side" : "page"} onValueChange={(v) => { setSide(v === "side"); sides.set(at, v === "side"); }} />}
        </div>
      )}
      {side && comparable(things) ? (
        <Compare things={live} label={label} onAct={onAct} onLeave={onLeave} />
      ) : (
        <div {...arrows} className="space-y-12 sm:space-y-16">
          {first && <Lead {...said(first)} />}
          {seconds.length > 0 && <div className={cn("grid gap-x-10 gap-y-12", seconds.length > 1 && "lg:grid-cols-2")}>{seconds.map((t) => <Story key={t.at} tier="second" {...said(t)} />)}</div>}
          {thirds.length > 0 && <div className={cn("grid gap-x-10 gap-y-12 sm:grid-cols-2", thirds.length > 2 && "xl:grid-cols-3")}>{thirds.map((t) => <Story key={t.at} tier="third" {...said(t)} />)}</div>}
          {rest.length > 0 && <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">{rest.map((t) => <Line key={t.at} t={t} onLeave={onLeave} />)}</div>}
          {away.length > 0 && <Struck things={away} onLeave={onLeave} />}
        </div>
      )}
    </section>
  );
}

// Every business still being worked out, each by its best idea, under one lead.
export function Fronts({ businesses, tick, onLeave }: { businesses: Thing[]; tick: number; onLeave: (from: Address) => void }) {
  const ideas = useOnce({ kind: "idea", limit: 200 }, tick).seen;
  const goals = useOnce({ kind: "goal", limit: 200 }, tick).seen;
  const evidence = useEvidence("", tick);
  const arrows = useArrows();
  if (!ideas || !goals) return <Blank />;
  const all = ideas.groups.flatMap((g) => g.things);
  const best = strongestFirst(all).filter((t, i, xs) => xs.findIndex((x) => spaceOf(x.at) === spaceOf(t.at)) === i);
  const named = new Map(businesses.map((b) => [spaceOf(b.at), b]));
  const [first, ...others] = best.filter((t) => named.has(spaceOf(t.at)));
  const bare = businesses.filter((b) => !best.some((t) => spaceOf(t.at) === spaceOf(b.at)));
  const over = (at: Address) => {
    const b = named.get(spaceOf(at));
    return b && <Whose b={b} says={b.says} onLeave={onLeave} />;
  };
  const said = (t: Thing) => ({ t, evidence: evidence.get(t.at) ?? [], onLeave, over: over(t.at) });
  return (
    <section aria-label="What each business could do" {...arrows} className="space-y-12 border-t-4 border-foreground pt-4 sm:space-y-16">
      {first && <Lead {...said(first)} />}
      {others.length > 0 && <div className={cn("grid gap-x-10 gap-y-12", others.length > 1 && "lg:grid-cols-2")}>{others.map((t) => <Story key={t.at} tier="second" {...said(t)} />)}</div>}
      {bare.length > 0 && (
        <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
          {bare.map((b) => {
            const g = goals.groups.flatMap((x) => x.things).find((x) => spaceOf(x.at) === spaceOf(b.at) && !isAway(x));
            return (
              <article key={b.at} className="space-y-2 border-t border-foreground pt-3">
                <Whose b={b} says="No ideas yet" onLeave={onLeave} />
                {g && <h3 data-at={g.at}><a href={hashOf(g.at)} data-row="name" onPointerEnter={() => prefetch(g.at)} onClick={() => onLeave(g.at)} className="headline block w-fit max-w-full text-third font-light text-balance">{g.name}</a></h3>}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
const Whose = ({ b, says, onLeave }: { b: Thing; says: string; onLeave: (from: Address) => void }) => (
  <p data-at={b.at} className="flex flex-wrap items-baseline gap-x-3 pb-1 text-sm text-muted-foreground">
    <a href={hashOf(b.at)} data-row="name" onPointerEnter={() => prefetch(b.at)} onClick={() => onLeave(b.at)} className="text-xl font-semibold tracking-tight text-foreground underline-offset-4 hover:underline pointer-coarse:py-2">{b.name}</a>
    <span>{says.replace(/\.$/, "")}</span>
  </p>
);

// The page before it's read: its shape, in rules, where the lead and its case will be.
export const Blank = () => (
  <div aria-hidden="true" className="press-blank space-y-8 border-t-4 border-muted pt-10">
    <div className="space-y-3"><div className="h-20 w-3/5 bg-muted" /><div className="h-20 w-2/5 bg-muted" /></div>
    <div className="h-48 w-full bg-muted" />
  </div>
);
