// Ideas as positions: each one's number stands where it could land on one scale, in the order it's
// ahead (src/core/standing.ts has the rule). Move one and it goes to its new place among the others;
// nothing is kept, or seen by anyone else, until you say so.

import { ArrowRight } from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { byStanding, LEAD_WORDS, leadOf, leftOf, placeOf, rangeOf, RULE, scaleOf, tierOf, TIER_WORDS, wantedAMonth, type Lead, type Scale, type Stand, type Tier } from "@core/standing.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { nameOf, prefetch, useList, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { dollars, few, Grid, keepSums, Losing, Pages, standOf, text, Track, type Kept } from "./Track";
import { Shape } from "./Tone";
import { hashOf, spaceOf } from "./where";

type Standing = Stand & { before: number | null };
interface Placed { t: Thing; s: Standing; moved: boolean }

export const isAway = (t: Thing): boolean => t.state?.id === "away";
// Whether these are things that stand somewhere: every one is weighed by pages.
export const stands = (things: Thing[]): boolean => things.length > 0 && things.every((t) => standOf(t) !== null);
export const placed = (things: Thing[]): Placed[] => things.filter((t) => !isAway(t)).flatMap((t) => { const s = standOf(t); return s ? [{ t, s, moved: false }] : []; }).sort((a, b) => byStanding(a.s, b.s));
// Every number that has to fit: where each stands, how far it could go, and where it was.
export const scaleFor = (all: Standing[], want: number | null): Scale => scaleOf([...all.flatMap((s) => [...(rangeOf(s) ?? []), ...(leftOf(s) === null ? [] : [leftOf(s) ?? 0]), ...(s.before === null ? [] : [s.before])]), ...(want ? [want] : [])], typeof window !== "undefined" && window.innerWidth < 640 ? 4 : 7);
export const wantOf = (things: Thing[]): number | null => {
  const goals = new Set(things.flatMap((t) => (t.links ?? []).filter((l) => partsOfAddress(l.to).kind === "goal").map((l) => wantedAMonth(l.name))));
  return goals.size === 1 ? ([...goals][0] ?? null) : null;
};

const LANE = "lg:grid lg:grid-cols-[21rem_minmax(0,1fr)] lg:gap-x-10";
const without = <T,>(x: Record<Address, T>, k: Address): Record<Address, T> => Object.fromEntries(Object.entries(x).filter(([a]) => a !== k));
// Words for one with no number start on the side where money is made, claiming no place on it.
const right = (s: Scale) => ({ paddingLeft: `calc(${placeOf(s, 0)}% + 1rem)` });
const NAME = "outline-none underline-offset-4 decoration-2 hover:underline focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-foreground";
const FIRST = 12;

export function Board({ things, tick, onLeave }: { things: Thing[]; tick: number; onLeave: (to: Address) => void }) {
  // How many in 100 buy, where somebody moved one to see, and what it was then: once that's changed,
  // kept here or by somebody else, the try is over.
  const [tries, setTries] = useState<Record<Address, { buy: number; was: number }>>({});
  const [notes, setNotes] = useState<Record<Address, Kept>>({});
  const [busy, setBusy] = useState<Address | null>(null);
  const [held, setHeld] = useState<Address | null>(null);
  const [all, setAll] = useState(false);
  const [why, setWhy] = useState(false);
  const want = useMemo(() => wantOf(things), [things]);
  const live = useMemo(() => things.filter((t) => !isAway(t)).flatMap((t): Placed[] => {
    const s = standOf(t);
    const mine = tries[t.at];
    if (!s) return [];
    const buy = mine?.buy ?? 0;
    return !mine || mine.was !== s.sums?.buy || buy === mine.was ? [{ t, s, moved: false }] : [{ t, s: { ...s, sums: { ...s.sums, buy }, before: leftOf(s) }, moved: true }];
  }), [things, tries]);
  const now = useMemo(() => [...live].sort((a, b) => byStanding(a.s, b.s)), [live]);
  const fits = useMemo(() => scaleFor(live.map((x) => x.s), want), [live, want]);
  // While one is held, the scale and everything on it stay put; it all moves when it's let go.
  const [still, setStill] = useState<{ order: Address[]; tiers: string[]; lead: Lead; scale: Scale } | null>(null);
  const settle = useRef(0);
  useEffect(() => () => window.clearTimeout(settle.current), []);
  const letGo = () => { window.clearTimeout(settle.current); setStill(null); setHeld(null); };
  const move = (t: Address, buy: number, dragging: boolean) => {
    if (!still) setStill({ order: now.map((x) => x.t.at), tiers: now.map((x) => tierOf(x.s)), lead: leadOf(now.map((x) => x.s)), scale: fits });
    setHeld(t);
    const thing = things.find((x) => x.at === t);
    const was = (thing && standOf(thing)?.sums?.buy) ?? 0;
    setTries((x) => ({ ...x, [t]: { buy, was } }));
    setNotes((x) => without(x, t));
    window.clearTimeout(settle.current);
    if (!dragging) settle.current = window.setTimeout(letGo, 700);
  };
  const back = (t: Address) => setTries((x) => without(x, t));
  const keep = async (x: Placed) => {
    if (!x.s.sums || busy) return;
    setBusy(x.t.at);
    const r = await keepSums(x.t, x.s.sums);
    setBusy(null);
    setNotes((n) => ({ ...n, [x.t.at]: r }));
  };
  const scale = still?.scale ?? fits;
  const order = still ? still.order.flatMap((k) => live.find((x) => x.t.at === k) ?? []) : now;
  const lead = still ? still.lead : leadOf(now.map((x) => x.s));
  const shown = all ? order : order.slice(0, FIRST);
  const away = things.filter(isAway);
  const key = order.map((x) => x.t.at).join(" ");

  // The one that has focus keeps it when it moves to its new place, where it may be drawn anew.
  const list = useRef<HTMLUListElement>(null);
  const focused = useRef<{ at: Address; part: string } | null>(null);
  useLayoutEffect(() => {
    const f = focused.current;
    if (f && document.activeElement === document.body) list.current?.querySelector<HTMLElement>(`[data-at="${CSS.escape(f.at)}"] ${f.part}`)?.focus({ preventScroll: true });
  }, [key, lead]);
  const onFocus = (e: FocusEvent<HTMLUListElement>) => {
    const el = e.target;
    const row = el.closest<HTMLElement>("[data-at]")?.dataset.at;
    const part = ['[role="slider"]', '[data-row="name"]'].find((x) => el.matches(x));
    focused.current = row && part ? { at: row, part } : null;
  };
  // Left on purpose, rather than taken away by the move.
  const onBlur = (e: FocusEvent<HTMLUListElement>) => {
    const el = e.target;
    window.setTimeout(() => { if (el.isConnected && document.activeElement !== el && !list.current?.contains(document.activeElement)) focused.current = null; });
  };
  const arrows = (e: KeyboardEvent<HTMLUListElement>) => {
    const by = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[e.key];
    if (!by || (e.target as HTMLElement).dataset.row !== "name" || e.metaKey || e.ctrlKey || e.altKey) return;
    const each = [...(list.current?.querySelectorAll<HTMLElement>('[data-row="name"]') ?? [])];
    e.preventDefault();
    each[Math.max(0, Math.min(each.length - 1, each.indexOf(e.target as HTMLElement) + by))]?.focus();
  };

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 320, damping: 36 }}>
      <div className="relative pt-3 lg:pt-7">
        <div className="absolute top-7 right-0 bottom-0 left-0 hidden lg:left-94 lg:block"><Grid scale={scale} want={want} className="absolute inset-0" /></div>
        <ul ref={list} aria-label="Where they stand" onKeyDown={arrows} onFocus={onFocus} onBlur={onBlur} className="relative">
          {shown.map((x, i) => {
            const first = i === 0 && lead !== null;
            const tierAt = (n: number) => (still ? (still.tiers[n] as Tier | undefined) : order[n] && tierOf(order[n].s));
            const mine = tierAt(i);
            const says = i > 0 && mine && tierAt(i - 1) !== mine ? TIER_WORDS[mine] : "";
            const place = now.findIndex((y) => y.t.at === x.t.at) + 1;
            const hold = x.s.sums && x.s.sums.people * x.s.sums.price > 0 ? { onMove: (buy: number, dragging: boolean) => move(x.t.at, buy, dragging), onDone: letGo } : undefined;
            const after = (
              <>
                {held === x.t.at && still && still.order.indexOf(x.t.at) + 1 !== place && <span className="font-medium text-foreground">Would be {nth(place)}</span>}
                {held !== x.t.at && (x.moved || notes[x.t.at]) && <Tried note={notes[x.t.at]} moved={x.moved && !notes[x.t.at]?.ok} busy={busy === x.t.at} name={x.t.name} onKeep={() => void keep(x)} onBack={() => back(x.t.at)} />}
              </>
            );
            return (
              <motion.li key={x.t.at} layout="position" layoutDependency={key} initial={false} data-at={x.t.at} data-lead={first || undefined} className="group/r relative">
                {says && <p className="bg-ground pt-7 pb-1.5 text-xs font-medium text-muted-foreground lg:w-84 lg:bg-transparent">{says}</p>}
                {first ? <Front x={x} tag={LEAD_WORDS[lead]} scale={scale} want={want} held={held === x.t.at} hold={hold} tick={tick} onLeave={onLeave}>{after}</Front> : <One x={x} scale={scale} want={want} held={held === x.t.at} hold={hold} onLeave={onLeave}>{after}</One>}
              </motion.li>
            );
          })}
        </ul>
        <div className="pointer-events-none absolute top-7 right-0 bottom-0 left-0 hidden lg:left-94 lg:block"><Losing scale={scale} /></div>
      </div>
      {order.length > shown.length && <Button size="sm" variant="secondary" className="mt-4 pointer-coarse:min-h-11" onClick={() => setAll(true)}>Show {order.length - shown.length} more</Button>}
      <div className="mt-6 space-y-3 border-t border-foreground pt-3 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Key bar="bg-for">a page for it</Key>
          <Key bar="bg-against">a page against it</Key>
          <span className="flex items-center gap-2"><span aria-hidden="true" className="h-1 w-8 rounded-full bg-foreground/25" />half as many buying, to twice as many</span>
          <span className="flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-full border-2 border-foreground" />drag it to see what it would take</span>
          <button type="button" aria-expanded={why} onClick={() => setWhy(!why)} className="rounded-item text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-foreground pointer-coarse:min-h-11">What puts one ahead</button>
          {scale.unit && <span>The scale is tighter the further from $0.</span>}
        </div>
        {why && <p className="max-w-[68ch] text-sm text-foreground">{RULE}</p>}
        {away.length > 0 && (
          <p>
            Put away:{" "}
            {away.map((t, i) => (
              <span key={t.at} data-at={t.at}>{i > 0 && ", "}<a href={hashOf(t.at)} data-row="away" onClick={() => onLeave(t.at)} className={cn(NAME, "decoration-1 text-foreground pointer-coarse:inline-block pointer-coarse:py-3")}>{t.name}</a></span>
            ))}
          </p>
        )}
      </div>
    </MotionConfig>
  );
}

const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const Key = ({ bar, children }: { bar: string; children: ReactNode }) => <span className="flex items-center gap-2"><span aria-hidden="true" className={cn("h-4 w-1 rounded-[1px]", bar)} />{children}</span>;

// What to do with one that was moved: it's only yours, and only here, until it's kept.
function Tried({ note, moved, busy, name, onKeep, onBack }: { note: Kept | undefined; moved: boolean; busy: boolean; name: string; onKeep: () => void; onBack: () => void }) {
  return (
    <span className="flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {moved && (
        <>
          <Button size="sm" className="h-7 px-3 text-xs pointer-coarse:h-11" aria-label={`Keep these numbers: ${name}`} aria-disabled={busy} onClick={onKeep}>{busy ? "Keeping…" : "Keep"}</Button>
          <Button size="sm" variant="ghost" className="h-7 px-3 text-xs pointer-coarse:h-11" aria-label={`Put back: ${name}`} onClick={onBack}>Put back</Button>
        </>
      )}
      <span role="status" className={cn("text-xs empty:hidden", note && !note.ok ? "text-against" : "text-muted-foreground")}>{note?.says}</span>
    </span>
  );
}

interface RowProps { x: Placed; scale: Scale; want: number | null; held: boolean; hold: { onMove: (buy: number, dragging: boolean) => void; onDone: () => void } | undefined; onLeave: (to: Address) => void; children: ReactNode }
const near = (t: Thing) => ({ onPointerEnter: () => prefetch(t.at), onFocus: () => prefetch(t.at) });
const isBusy = (t: Thing) => t.state?.id === "working";
const Busy = ({ t }: { t: Thing }) => <span className="flex items-center gap-1.5 font-medium text-foreground"><Shape tone="wait" />{t.state?.label}</span>;
// The phone draws the scale behind each number: names there sit above it, on clear ground.
const Lane = ({ scale, want, labels = false, children }: { scale: Scale; want: number | null; labels?: boolean; children: ReactNode }) => (
  <div className={cn("relative", labels && "max-lg:mt-5")}>
    <Grid scale={scale} want={want} className={cn("absolute inset-0 lg:hidden", !labels && "[&_span]:hidden")} />
    {children}
    <Losing scale={scale} className="lg:hidden" />
  </div>
);

function One({ x: { t, s }, scale, want, held, hold, onLeave, children }: RowProps) {
  const left = leftOf(s);
  return (
    <div className={cn("cursor-pointer border-t border-scale", LANE)} onClick={(e) => { if (!(e.target as Element).closest("a,button,[role=slider]") && !window.getSelection()?.toString()) { onLeave(t.at); window.location.hash = hashOf(t.at); } }}>
      <div className="flex min-w-0 flex-col justify-center gap-1 bg-ground py-3">
        <a href={hashOf(t.at)} data-row="name" {...near(t)} onClick={() => onLeave(t.at)} className={cn("title-row block w-fit max-w-full text-foreground group-hover/r:underline", NAME)}><span className="line-clamp-2 wrap-anywhere">{t.name}</span></a>
        <div className="flex min-h-5 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {isBusy(t) ? <Busy t={t} /> : t.state?.id === "tried" ? <span className="font-medium text-foreground">{t.state.label}</span> : null}
          <Pages stand={s} />
          {held && s.sums ? <span className="tabular-nums">if {few(s.sums.buy)} in 100 buy</span> : text(t, "price") && <span className="max-w-full truncate">{text(t, "price")}</span>}
          {children}
        </div>
      </div>
      <Lane scale={scale} want={want}>
        {left === null ? (
          <p className="relative flex h-18 items-center text-sm text-muted-foreground" style={right(scale)}><span className="bg-ground pr-3">No numbers yet</span></p>
        ) : <Track name={t.name} stand={s} scale={scale} size="row" busy={isBusy(t)} held={held} hold={hold} />}
      </Lane>
    </div>
  );
}

// The one in front: its number is the biggest thing on the screen, with the best of each side under it.
function Front({ x: { t, s }, tag, scale, want, held, hold, tick, onLeave, children }: RowProps & { tag: string; tick: number }) {
  const pages = useList(t.at, "evidence", s.for + s.against > 0 ? 1 : 0, tick).list?.things ?? [];
  const best = (way: "for" | "against") => pages.find((e) => e.state?.id === way);
  const left = leftOf(s);
  return (
    <div className={cn("cursor-pointer pb-6 lg:grid-rows-[auto_1fr]", LANE)} onClick={(e) => { if (!(e.target as Element).closest("a,button,[role=slider]") && !window.getSelection()?.toString()) { onLeave(t.at); window.location.hash = hashOf(t.at); } }}>
      <div className="min-w-0 space-y-2.5 bg-ground pb-3 lg:pt-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
          <span className="font-semibold text-foreground">{tag}</span>
          {isBusy(t) ? <Busy t={t} /> : t.state?.id === "tried" ? <span className="font-medium">{t.state.label}</span> : null}
          <Pages stand={s} />
        </div>
        <a href={hashOf(t.at)} data-row="name" {...near(t)} onClick={() => onLeave(t.at)} className={cn("title-lead block text-balance text-foreground", NAME)}>
          <span className="wrap-anywhere">{t.name}</span> <ArrowRight aria-hidden="true" className="inline size-6 -translate-y-0.5 transition-transform duration-150 group-hover/r:translate-x-1" strokeWidth={2.5} />
        </a>
        <div className="flex flex-wrap items-center gap-2 text-sm empty:hidden">{children}</div>
      </div>
      <div className="flex min-w-0 flex-col justify-center lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <Lane labels scale={scale} want={want}>
          {left === null ? <p className="relative flex h-40 items-center" style={right(scale)}><span className="title-lead bg-ground pr-4 text-muted-foreground">No numbers yet</span></p> : <Track name={t.name} stand={s} scale={scale} size="lead" said busy={isBusy(t)} held={held} hold={hold} />}
        </Lane>
      </div>
      {/* The way they pull on the scale: against first, then for. */}
      <div className="space-y-3 bg-ground pt-4 lg:pt-1">
        <Side way="against" e={best("against")} n={s.against} guess={text(t, "wrong")} label="Wrong if" />
        <Side way="for" e={best("for")} n={s.for} guess={text(t, "pays")} label="Why they'd pay" />
      </div>
    </div>
  );
}
// The best page on one side; with none, what the idea itself says there, and that nobody has checked it.
function Side({ way, e, n, guess, label }: { way: "for" | "against"; e: Thing | undefined; n: number; guess: string; label: string }) {
  if (n > 0 && !e) return <Skeleton className="h-16 w-full" />;
  return (
    <div className={cn("border-l-4 pl-3 text-sm", e ? (way === "for" ? "border-for" : "border-against") : "border-dotted border-foreground/30")}>
      <p className={cn("line-clamp-3 wrap-anywhere", e ? "text-foreground" : "text-muted-foreground")}>
        <span className={cn("font-semibold", e ? (way === "for" ? "text-for" : "text-against") : "text-foreground")}>{e ? (way === "for" ? "For" : "Against") : label}</span> {e ? e.name : guess}
      </p>
      <p className="pt-0.5 text-xs text-muted-foreground">{e ? text(e, "site") : `No page ${way} it yet`}</p>
    </div>
  );
}

// The scale before anything stands on it.
export function EmptyBoard({ goal, busy, says, then }: { goal: string; busy: boolean; says: string; then: string }) {
  const want = wantedAMonth(goal);
  const scale = scaleOf(want ? [want * 1.6] : [100]);
  return (
    <section aria-label="Where ideas will stand" className="relative mt-16 h-72 border-b border-foreground">
      <Grid scale={want ? scale : { ...scale, ticks: [] }} want={want} className="absolute inset-0" />
      <Losing scale={scale} />
      <div className="absolute inset-x-0 bottom-12 h-1.5">
        {busy && <span aria-hidden="true" className="absolute inset-y-0 overflow-hidden rounded-full bg-foreground/15" style={{ left: "18%", right: "6%" }}><span className="testing absolute inset-y-0 w-6 bg-foreground" /></span>}
      </div>
      <div className="absolute top-14 left-[18%] max-w-[46ch] space-y-3 pr-4 pl-4">
        <p className="title-lead text-foreground">{says}</p>
        {then && !busy && <p className="text-sm text-muted-foreground">{then}</p>}
      </div>
    </section>
  );
}

// What's being read has the shape of what's coming, and says nothing that isn't known.
export const BoardSkeleton = () => (
  <div aria-hidden="true" className={cn("pt-20", LANE)}>
    <div className="space-y-3"><Skeleton className="h-4 w-28" /><Skeleton className="h-8 w-72 max-w-full" /><Skeleton className="h-8 w-48" /></div>
    <div className="space-y-8 border-l border-foreground/20 max-lg:mt-8">
      {[["22%", "h-28 w-72"], ["18%", "h-8 w-20"], ["8%", "h-8 w-20"]].map(([left, size]) => <div key={left} style={{ paddingLeft: left }}><Skeleton className={cn("max-w-full", size)} /><div className="mt-4 h-1 w-3/4 rounded-full bg-muted" /></div>)}
    </div>
  </div>
);

// Every business that's still working out what to do, by the idea in front of each.
export function Businesses({ products, tick, onLeave }: { products: Thing[]; tick: number; onLeave: (to: Address) => void }) {
  const { seen, error } = useOnce({ kind: "idea", limit: 200 }, tick);
  const goals = useOnce({ kind: "goal", limit: 200 }, tick).seen?.groups.flatMap((g) => g.things) ?? [];
  const rows = useMemo(() => {
    const ideas = seen?.groups.flatMap((g) => g.things) ?? [];
    return products.map((p) => { const mine = placed(ideas.filter((t) => spaceOf(t.at) === spaceOf(p.at))); return { p, first: mine[0], lead: leadOf(mine.map((x) => x.s)), n: mine.length }; })
      .sort((a, b) => (a.first && b.first ? byStanding(a.first.s, b.first.s) : Number(!a.first) - Number(!b.first)));
  }, [products, seen]);
  const scale = scaleFor(rows.flatMap((r) => (r.first ? [r.first.s] : [])), null);
  if (!seen) return error ? <p role="alert" className="text-sm">Couldn't read the ideas. {error.message}</p> : <BoardSkeleton />;
  return (
    <section aria-label="Working it out" className="relative lg:pt-7">
      <div className="absolute top-7 right-0 bottom-0 left-0 hidden lg:left-94 lg:block"><Grid scale={scale} className="absolute inset-0" /></div>
      <ul className="relative border-b border-foreground">
        {rows.map(({ p, first, lead, n }, i) => {
          const goal = goals.find((g) => spaceOf(g.at) === spaceOf(p.at) && !isAway(g));
          return (
            <li key={p.at} data-at={p.at} className={cn("group/r border-t border-scale first:border-t-0", LANE)}>
              <div className="min-w-0 space-y-1 bg-ground py-5">
                <a href={hashOf(p.at)} data-row="name" {...near(p)} onClick={() => onLeave(p.at)} className={cn("title-place block w-fit text-foreground", NAME)}>{p.name}</a>
                {goal && <p className={cn("text-sm text-muted-foreground", first ? "line-clamp-1 max-lg:hidden" : "line-clamp-2")}>{goal.name}</p>}
                {first && (
                  <p className="pt-1 text-sm">
                    <a href={hashOf(first.t.at)} {...near(first.t)} onClick={() => onLeave(first.t.at)} className={cn("font-medium text-foreground pointer-coarse:inline-block pointer-coarse:py-2", NAME, "decoration-1")}>{first.t.name}</a>
                    <span className="block text-xs text-muted-foreground">{lead ? LEAD_WORDS[lead] : "Nothing stands out yet"}{n > 1 ? `, of ${n} ideas` : ""}</span>
                  </p>
                )}
              </div>
              <div className="flex min-w-0 flex-col justify-center">
                {first && leftOf(first.s) !== null ? (
                  <Lane labels={i === 0} scale={scale} want={null}><Track name={first.t.name} stand={first.s} scale={scale} size="mid" busy={isBusy(first.t)} /></Lane>
                ) : (
                  <p className="relative text-sm text-muted-foreground max-lg:pb-5 max-lg:pl-0!" style={right(scale)}><span className="bg-ground pr-3">{first ? `${n} ${n === 1 ? "idea" : "ideas"}, no numbers yet` : "No ideas yet"}</span></p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="pointer-events-none absolute top-7 right-0 bottom-0 left-0 hidden lg:left-94 lg:block"><Losing scale={scale} /></div>
    </section>
  );
}

// The few beside one idea, in order, as its own numbers move.
export function Ladder({ rows, at, goal }: { rows: Placed[]; at: Address; goal: Address }) {
  const place = rows.findIndex((x) => x.t.at === at);
  const key = rows.map((x) => x.t.at).join(" ");
  // With many, the ones around it.
  const from = Math.max(0, Math.min(place - 3, rows.length - 7));
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 320, damping: 36 }}>
      <section aria-label="Beside the others">
        <h2 className="flex items-baseline justify-between gap-3 border-b border-foreground pb-2">
          <span className="title-row" aria-live="polite">{nth(place + 1)} of {rows.length}</span>
          <a href={hashOf(goal)} className={cn("text-xs text-muted-foreground pointer-coarse:py-3", NAME, "decoration-1")}>See them all<span className="sr-only"> for {nameOf(goal)}</span></a>
        </h2>
        <ol start={from + 1}>
          {rows.slice(from, from + 7).map((x) => {
            const left = leftOf(x.s);
            const me = x.t.at === at;
            return (
              <motion.li key={x.t.at} layout="position" layoutDependency={key} initial={false} aria-current={me ? "true" : undefined} className="border-b border-scale">
                <a href={hashOf(x.t.at)} {...near(x.t)} className={cn("flex min-h-11 items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-foreground", me ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  <span className={cn("min-w-0 flex-1 truncate text-sm", me && "font-semibold")}>{x.t.name}</span>
                  <span aria-hidden="true" className="flex gap-0.5">{Array.from({ length: Math.min(6, x.s.against) }, (_, i) => <span key={`a${i}`} className="h-3 w-0.5 bg-against" />)}{Array.from({ length: Math.min(6, x.s.for) }, (_, i) => <span key={`f${i}`} className="h-3 w-0.5 bg-for" />)}</span>
                  <span className={cn("figure-small w-16 text-right", left !== null && left < 0 ? "text-against" : "")}>{left === null ? "–" : dollars(left)}</span>
                </a>
              </motion.li>
            );
          })}
        </ol>
      </section>
    </MotionConfig>
  );
}
