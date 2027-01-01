// What only one way of looking has: what's being tried, what each thing would have to become, what moved
// between two months, where else it could go, and what goes on without you.

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { shortDay } from "@core/dates.ts";
import { cash, openTests, type Model, type TryFact } from "@core/operating.ts";
import { count } from "@core/numbers.ts";
import type { Offer, Viewed } from "@core/view.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { Block, N, said, SPRING } from "./Parts";
import { cameOf, Range } from "./Tests";
import { inHundred } from "./scale.ts";
import type { Slot } from "./places";

export interface FigDo {
  // Say words as if they'd been typed.
  ask: (words: string) => void;
  press: (o: Offer) => void;
  // Words to finish: they go in the line, ready.
  start: (words: string) => void;
  explore: (looking: string) => void;
  // Opens a part close up.
  pick: (part: string) => void;
  aim: (says: string) => void;
}
interface Props {
  id: string;
  slot: Slot;
  m: Model;
  v: Viewed | null;
  aDay: string;
  still: boolean;
  busy: boolean;
  act: FigDo;
}

const CARD = "flex size-full flex-col rounded-panel bg-background p-4 text-left text-sm shadow-card";
const FREE = "flex size-full flex-col items-start justify-center gap-2 rounded-panel border-2 border-dashed border-selection/50 p-4 text-left text-sm outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-selection";
const WHAT: Record<string, string> = { buyer: "For", price: "At", promise: "Says", offer: "Sells" };

function Try({ t }: { t: TryFact }) {
  return (
    <a href={hashOf(t.at)} className={cn(CARD, "gap-1.5 outline-none hover:ring-2 hover:ring-selection focus-visible:ring-2 focus-visible:ring-selection", t.life !== "going" && "stepped-back")}>
      <span className="truncate font-medium">{t.name}</span>
      <span className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden">
        {t.changes.length ? t.changes.slice(0, 3).map((c) => <span key={c.part} className="line-clamp-2"><span className="text-muted-foreground">{WHAT[c.part] ?? c.part}</span> <span className="text-selection-ink">{c.now}</span></span>) : <span className="line-clamp-3 text-muted-foreground">{t.says}</span>}
      </span>
      <span className="text-xs text-muted-foreground">{t.life === "paused" ? "Paused" : t.life === "stopped" ? "Stopped" : t.life === "kept" ? "Kept" : t.got || "Nobody has answered yet"}</span>
    </a>
  );
}

function Inside({ id, m, v, aDay, busy, act }: Props): ReactNode {
  const cut = id.indexOf(":");
  const [kind, rest] = cut < 0 ? [id, ""] : [id.slice(0, cut), id.slice(cut + 1)];
  const line = (x: string) => m.money.lines.find((l) => l.id === x);
  const view = v?.view;
  const u = m.unit;
  switch (kind) {
    case "bar":
      return rest === "get" ? <Block label="Getting them" n={line("get")?.num} says={line("get")?.says ?? ""} /> : <Block label="Left" n={line("left")?.num} says={line("left")?.says ?? ""} />;
    case "each": {
      const e = m.money.each;
      const cell = (n: ReactNode, says: string, sign: string) => (
        <span className="flex items-center gap-3 max-sm:justify-between">
          <span aria-hidden="true" className="text-2xl text-muted-foreground">{sign}</span>
          <span className="max-sm:text-right"><span className="block text-2xl font-medium tracking-tight">{n}</span><span className="block text-xs text-muted-foreground">{says}</span></span>
        </span>
      );
      return (
        <div role="group" aria-label="From one sale" className="grid h-full grid-cols-2 content-center items-center gap-x-6 gap-y-3 rounded-panel bg-background px-5 shadow-card sm:grid-cols-4">
          {cell(<N n={e.price} />, "one sale brings", "")}
          {cell(<N n={e.make} />, "to make it", "−")}
          {cell(<N n={e.get} />, "to get them", "−")}
          {cell(<N n={e.left} />, "left from each", "=")}
        </div>
      );
    }
    case "now":
      return <h2 className="text-sm text-muted-foreground">What runs now</h2>;
    case "others":
      return <h2 className="text-sm text-muted-foreground">Other people being tried</h2>;
    case "try": {
      const t = m.tries.find((x) => x.id === rest);
      return t ? <Try t={t} /> : null;
    }
    case "test": {
      const t = openTests(m).find((x) => x.at === rest);
      const p = t && m.parts.find((x) => x.tests.includes(t.at));
      if (!t) return null;
      return (
        <button type="button" onClick={() => p && act.pick(p.id)} className={cn(CARD, "gap-1.5 outline-none hover:ring-2 hover:ring-selection focus-visible:ring-2 focus-visible:ring-selection")}>
          <span className="line-clamp-2 flex-1 font-medium">{t.what}</span>
          <Range t={t} now={((s) => (s?.rate?.enough ? s.rate.value : null))(m.path.steps.find((s) => s.id === t.step))} />
          <span className="text-xs text-muted-foreground">Expected {inHundred(t.low)} to {inHundred(t.high)} in 100 at “{m.path.steps.find((s) => s.id === t.step)?.label ?? t.step}”</span>
          <span className="truncate text-xs">{cameOf(t)}</span>
        </button>
      );
    }
    case "race": {
      const r = m.races[Number(rest)];
      if (!r) return null;
      const best = Math.max(...r.ways.map((w) => (w.n ? w.won / w.n : 0)), 0.01);
      return (
        <div className={cn(CARD, "gap-2")}>
          <p className="truncate font-medium">{m.parts.find((p) => p.id === r.part)?.name}, two ways</p>
          <ul className="flex-1 space-y-1.5">
            {r.ways.slice(0, 2).map((w) => (
              <li key={w.name} className="space-y-0.5">
                <span className="flex justify-between gap-2 text-xs"><span className="truncate">{w.name}</span><span className="shrink-0 tabular-nums">{w.won} of {w.n}</span></span>
                <span className="block h-1.5 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", w.n && w.won / w.n === best ? "bg-success" : "bg-muted-foreground/40")} style={{ width: `${w.n ? (w.won / w.n / best) * 100 : 0}%` }} /></span>
              </li>
            ))}
          </ul>
          <p className="truncate text-xs text-muted-foreground">{r.says}</p>
        </div>
      );
    }
    case "blank":
      return rest === "buyer" ? (
        <button type="button" className={FREE} onClick={() => act.start("Sell it to ")}><span className="font-medium">Someone else</span><span className="text-muted-foreground">Say who, and it starts beside what runs now</span></button>
      ) : (
        <button type="button" aria-disabled={busy} className={FREE} onClick={() => act.explore(view?.words ?? "")}><span className="font-medium">{view?.many && view.many > m.tries.filter((t) => t.life === "going").length + m.races.length + openTests(m).length ? "One more to write" : "Something else"}</span><span className="text-muted-foreground">Have Claude think of one</span></button>
      );
    case "before": {
      const d = view?.moved;
      if (!d) return null;
      const top = Math.max(d.was, d.now, 1);
      const col = (n: number, says: string, now: boolean) => (
        <div className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          <span className="text-base font-medium tabular-nums">{cash(n, u)}</span>
          <span className={cn("w-full rounded-tile", now ? "bg-(--ink)" : "bg-muted-foreground/30", n === 0 && "h-1")} style={n ? { height: `${Math.max(3, (n / top) * 70)}%` } : undefined} />
          <span className="text-xs text-muted-foreground">{says}</span>
        </div>
      );
      return <div role="img" aria-label={d.says} className="flex h-full items-end gap-5 rounded-panel bg-background p-5 shadow-card">{col(d.was, `30 days to ${d.from}`, false)}{col(d.now, "The last 30", true)}</div>;
    }
    case "moved": {
      const d = view?.moved?.moved[Number(rest)];
      if (!d) return null;
      return (
        <div className={cn(CARD, "flex-row items-center justify-between gap-4")}>
          <p className="min-w-0 text-balance">{d.says}</p>
          {d.worth !== 0 && <p className={cn("shrink-0 text-base font-medium tabular-nums", d.worth > 0 ? "text-success" : "text-destructive")}>{d.worth > 0 ? "+" : ""}{cash(d.worth, u)}</p>}
        </div>
      );
    }
    case "changes":
      return (
        <div>
          <h2 className="pb-1.5 text-sm text-muted-foreground">Changed in that time. Any of it could be why.</h2>
          <ul className="space-y-1.5 text-sm">
            {view?.moved?.changes.map((c) => <li key={`${c.day}${c.says}`} className="flex gap-3"><span className="w-14 shrink-0 text-muted-foreground tabular-nums">{shortDay(c.day)}</span><span className="line-clamp-2 min-w-0 sm:line-clamp-1">{c.says}</span></li>)}
          </ul>
        </div>
      );
    case "earn": {
      const p = m.parts.find((x) => x.id === rest);
      const made = p?.nums.find((n) => n.id === "made");
      const top = Math.max(1, ...m.parts.filter((x) => x.kind === "way").map((x) => x.nums.find((n) => n.id === "made")?.v ?? 0));
      return (
        <div className="flex h-full flex-col justify-center gap-1">
          {made ? <p className="text-sm"><N n={made} className="text-base font-medium" /> <span className="text-muted-foreground">came from them</span></p> : <p className="text-sm text-muted-foreground">Nothing follows them to a sale yet</p>}
          <span className="h-3"><span className={cn("block h-full min-w-1 rounded-full", made ? "bg-(--ink)" : "lab-unknown")} style={{ width: `${made ? ((made.v ?? 0) / top) * 100 : 100}%` }} /></span>
        </div>
      );
    }
    case "goal": {
      const l = view?.levers;
      if (!l) return null;
      const aimed = m.path.aim?.kind === "money" && Math.round(m.path.aim.perMonth) === Math.round(l.to);
      return (
        <div className="flex h-full items-center justify-center gap-5">
          <p className="text-right"><span className="block text-4xl font-medium tracking-tight tabular-nums">{cash(l.now, u)}</span><span className="text-sm text-muted-foreground">in 30 days</span></p>
          <span aria-hidden="true" className="h-0 w-16 border-t-2 border-dashed border-selection" />
          <div>
            <p><span className="block text-4xl font-medium tracking-tight text-selection-ink tabular-nums">{cash(l.to, u)}</span><span className="text-sm text-muted-foreground">{aimed ? "what you're aiming for" : "what you asked for"}</span></p>
            {!aimed && <Button size="sm" variant="ghost" aria-disabled={busy} className="-ml-2.5 pointer-coarse:min-h-11" onClick={() => !busy && act.aim(`${cash(l.to, u)} a month`)}>Make it the aim</Button>}
          </div>
        </div>
      );
    }
    case "lever": {
      const l = view?.levers?.levers.find((x) => x.id === rest);
      if (!l) return null;
      const words = l.id === "price" ? `Charge ${l.need}` : l.id === "people" ? `${(view?.levers?.to ?? 0) / (view?.levers?.now || 1) === 2 ? "Twice as many" : l.need} people come` : null;
      const see = l.works && words && (l.id !== "people" || words.startsWith("Twice"));
      return (
        <div className={cn(CARD, "gap-2", !l.works && "bg-background/60 shadow-none")}>
          <p className={cn("font-medium", !l.works && "text-muted-foreground line-through decoration-1")}>{l.name}</p>
          <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-muted-foreground tabular-nums">{l.now}</span><span aria-label="to" className="text-muted-foreground">→</span><span className={cn("text-base font-medium tabular-nums", l.works && "text-selection-ink")}>{l.need}</span></p>
          <p className="line-clamp-3 flex-1 text-muted-foreground">{l.works ? l.rests : l.why}</p>
          {l.id === "again" && l.works && <Button size="sm" variant="secondary" className="self-start pointer-coarse:min-h-11" onClick={() => act.start("A month after someone buys, ask if they want another")}>Draw it</Button>}
          {see && <Button size="sm" variant="secondary" className="self-start pointer-coarse:min-h-11" onClick={() => act.ask(words)}>See what happens</Button>}
        </div>
      );
    }
    case "there": {
      const e = v?.elsewhere.find((x) => x.space === rest);
      const o = v?.offers.find((x) => x.space === rest);
      if (!e) return null;
      return (
        <div className={cn(CARD, "justify-between gap-2")}>
          <div><p className="font-medium">{e.name}</p><p className="line-clamp-2 text-muted-foreground">{e.says}</p></div>
          {o ? <Button size="sm" variant="secondary" aria-disabled={busy} className="self-start pointer-coarse:min-h-11" onClick={() => act.press(o)}>{o.label}</Button> : <a href={hashOf(e.space)} className="self-start rounded-item text-muted-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-selection">Open it</a>}
        </div>
      );
    }
    case "aday":
      return (
        <div className={cn(CARD, "justify-center")}>
          <p className="text-2xl font-medium tracking-tight tabular-nums">{aDay}</p>
          <p className="text-muted-foreground">a day is the most agents may cost you</p>
        </div>
      );
    case "rules":
      return (
        <div className={cn(CARD, "gap-2")}>
          <h2 className="font-medium">{m.rules.length ? "Without asking you" : "Nothing happens without asking you"}</h2>
          {m.rules.length ? (
            <ul className="space-y-1">{m.rules.map((r) => <li key={`${r.at}${r.says}`} className="truncate text-muted-foreground">{r.never && <span className="text-foreground">Never: </span>}{r.says}</li>)}</ul>
          ) : (
            <p className="text-muted-foreground">An agent can ask for a standing yes. Only you give one.</p>
          )}
          <a href={`#/in/${encodeURIComponent(m.space)}?at=env%2Fauthority`} className="self-start rounded-item text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-2">What was done without you</a>
        </div>
      );
    default:
      return null;
  }
}

export function Fig(p: Props) {
  const { slot, still } = p;
  return (
    <motion.div
      data-fig={p.id}
      className="absolute top-0 left-0"
      style={{ width: slot.w, height: slot.h }}
      initial={{ x: slot.x, y: slot.y + (still ? 0 : 18), opacity: 0 }}
      animate={{ x: slot.x, y: slot.y, opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: still ? 0 : 0.14 } }}
      transition={still ? { duration: 0 } : { ...SPRING, delay: 0.08 }}
    >
      <Inside {...p} />
    </motion.div>
  );
}

export const wordsOfLine = (v: number | null, is: string, unit: string): string => (v === null || is === "shapes" || is === "limits" || is === "needs" ? "" : unit === "people" || unit === "sales" ? count(v) : said({ v, unit, is: "counted", from: "" }));
