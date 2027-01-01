// Who gets what (docs/adr/0058): what an objective was given, and how its approaches share it. Solid is
// used, the outline is what it may use before it has to show something. Each approach is read across, each
// thing that runs out is read down.

import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import { Button } from "@/components/ui/button";
import { act } from "@/lab/acts/open";
import { cn } from "@/lib/utils";
import { useRows, type Row } from "./data.ts";
import { Dot, FOCUS_RING, type FormProps } from "./parts.tsx";
import { amount, dueWords, isDay, num } from "./words.ts";

const THINGS = ["work", "money", "decisions", "people"] as const;
type Thing = (typeof THINGS)[number];
type Amounts = Record<Thing, number>;
const NAMES: Record<Thing, string> = { work: "Agents' work", money: "Money", decisions: "Your decisions", people: "People to write to" };
const inDollars = (k: Thing) => k === "work" || k === "money";
const said = (k: Thing, n: number): string => (inDollars(k) ? amount(n) : num(n));

interface Bet {
  at: string;
  name: string;
  state: { id: string; label: string; tone: string };
  over: string | null;
  used: Amounts;
  may: Amounts;
  busy: string | null;
  judged: { level: number; says: string; far: number; steps: { by: string; met: boolean; tests: { says: string }[] }[] } | null;
}
interface Shared {
  pool: Amounts & { until: string; at_once: number };
  left: Amounts;
  next: { at: string; why: string } | null;
  why: string;
  bets: Bet[];
}

// Used against what it may use, on the scale of whichever may use the most.
function Used({ used, may, most }: { used: number; may: number; most: number }) {
  const of = (n: number) => `${Math.min(100, (n / (most || 1)) * 100)}%`;
  return (
    <span aria-hidden className="relative mt-1 block h-1.5">
      <span className="lab-unknown absolute inset-y-0 left-0 rounded-[2px]" style={{ width: of(Math.max(may, used)) }} />
      <span className="lab-measured absolute inset-y-0 left-0 rounded-[2px]" style={{ width: of(used) }} />
    </span>
  );
}
function Steps({ b }: { b: Bet }) {
  const { judged: j } = b;
  if (!j) return null;
  return (
    <div role="img" aria-label={`Shown ${j.level} of ${j.steps.length}`} className="flex gap-0.5">
      {j.steps.map((s, i) => (
        <span key={`${s.by}-${i}`} className={cn("relative h-1.5 flex-1 overflow-hidden rounded-[2px]", i < j.level ? "lab-measured" : "lab-unknown")}>
          {i === j.level && j.far > 0 && <span className="lab-measured absolute inset-y-0 left-0" style={{ width: `${j.far * 100}%` }} />}
        </span>
      ))}
    </div>
  );
}

export function Shares(p: FormProps) {
  return <div className="text-sm">{p.rows.map((r) => <One key={r.at} r={r} p={p} />)}</div>;
}

function One({ r, p }: { r: Row; p: FormProps }) {
  const d = r.data as unknown as Shared;
  const things = THINGS.filter((k) => d.pool[k] > 0);
  const most = Object.fromEntries(things.map((k) => [k, Math.max(...d.bets.map((b) => Math.max(b.may[k], b.used[k])), 0)])) as Amounts;
  const cols = { gridTemplateColumns: `minmax(12rem,2fr) minmax(9rem,1.3fr) repeat(${things.length},minmax(5.5rem,1fr)) 1.75rem` };
  const change = r.acts?.find((c) => c.act === "give-resources");
  // The approach itself: what opens, and what the other panes are narrowed to.
  const rowOf = (b: Bet): Row => ({ at: b.at, space: r.space, name: b.name, says: b.over ?? b.judged?.says ?? "", more: [], state: b.state, day: "", values: [], data: {}, links: [], can: [] });
  return (
    <section aria-label={r.name} className="border-b border-border/70 last:border-b-0">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2 px-3 py-2.5">
        <div className="min-w-0 flex-1 basis-56">
          <button type="button" onClick={() => p.open(r)} className={cn("rounded-item text-left font-medium text-balance hover:underline hover:decoration-border hover:underline-offset-4", FOCUS_RING)}>{r.name}</button>
          <p className="text-xs text-muted-foreground">
            {p.many && `${p.business(r.space)} · `}
            {isDay(d.pool.until) && <span className={cn(dueWords(d.pool.until).late && "text-destructive")}>{dueWords(d.pool.until).says}</span>}
            {` · ${num(d.pool.at_once)} at once`}
          </p>
        </div>
        {change && <Button size="sm" variant="outline" onClick={() => act(r.at, change)}>Change amounts</Button>}
      </header>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 px-3 pb-3 sm:flex sm:gap-x-8">
        {things.map((k) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{NAMES[k]} left</dt>
            <dd className="tabular-nums">{said(k, d.left[k])}<span className="text-muted-foreground"> of {said(k, d.pool[k])}</span></dd>
          </div>
        ))}
      </dl>
      {d.bets.length === 0 && <p className="border-t border-border/60 px-3 py-3 text-muted-foreground">No approaches to share it between yet.</p>}
      {p.wide && d.bets.length > 0 && (
        <div aria-hidden style={cols} className="grid gap-x-4 border-t border-border/60 px-3 py-1 text-xs text-muted-foreground">
          <span>Approach</span>
          <span>Shown</span>
          {things.map((k) => <span key={k} className="truncate">{NAMES[k]}</span>)}
        </div>
      )}
      <ul>
        {d.bets.map((b) => {
          const next = d.next?.at === b.at;
          const on = p.focus === b.at;
          // Its state says "can't be told yet" already.
          const line = b.over ?? b.judged?.says.replace(/^It can't be told yet: (.)/, (_, c: string) => c.toUpperCase()) ?? "It gets nothing until somebody says what it has to show.";
          const name = (
            <div className="min-w-0">
              <button type="button" aria-pressed={on} onClick={() => p.press(rowOf(b))} className={cn("rounded-item text-left leading-snug hover:underline hover:decoration-border hover:underline-offset-4", b.over && "text-muted-foreground", FOCUS_RING)}>{b.name}</button>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><Dot tone={b.state.tone} />{b.state.label}</span>
                {b.busy ? <span className="text-foreground">{b.busy} is on it</span> : next && <span className="font-medium text-foreground">Next</span>}
              </p>
            </div>
          );
          const open = (
            <button type="button" aria-label={`Open ${b.name}`} onClick={() => p.open(rowOf(b))} className={cn("flex size-7 shrink-0 items-center justify-center rounded-item text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:size-9", FOCUS_RING)}><ArrowUpRight className="size-3.5" /></button>
          );
          // Without terms it may use nothing, so there's nothing to compare.
          const counts = b.judged !== null || THINGS.some((k) => b.used[k] > 0);
          const cell = (k: Thing) => !counts ? <span key={k} /> : (
            <div key={k} className={cn("min-w-0 tabular-nums", b.over && "text-muted-foreground")}>
              {!p.wide && <span className="block text-xs text-muted-foreground">{NAMES[k]}</span>}
              {said(k, b.used[k])}{!b.over && <span className="text-muted-foreground"> of {said(k, b.may[k])}</span>}
              <Used used={b.used[k]} may={b.over ? 0 : b.may[k]} most={most[k]} />
            </div>
          );
          return (
            <li key={b.at} className={cn("relative border-t border-border/60 px-3 py-2.5", on && "bg-selection/10 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-selection")}>
              {p.wide ? (
                <div style={cols} className="grid items-start gap-x-4">
                  {name}
                  <div className="min-w-0 pt-1.5"><Steps b={b} /></div>
                  {things.map(cell)}
                  {open}
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-2"><div className="min-w-0 flex-1">{name}</div>{open}</div>
                  {b.judged && <div className="mt-2"><Steps b={b} /></div>}
                  {counts && <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">{things.map(cell)}</div>}
                </>
              )}
              <p className="mt-1.5 text-xs text-pretty text-muted-foreground">{line}</p>
            </li>
          );
        })}
      </ul>
      {d.bets.length > 0 && <p className="border-t border-border/60 px-3 py-2 text-xs text-pretty text-muted-foreground">{d.next ? `Next: ${d.bets.find((b) => b.at === d.next?.at)?.name ?? ""}. ${d.next.why}` : d.why}</p>}
    </section>
  );
}

// An open objective nothing is shared out for yet.
export function StartShare({ space, taken, business }: { space: string; taken: Row[]; business: (s: string) => string }) {
  const { rows } = useRows({ kind: "goal", space });
  const [picked, setPicked] = useState("");
  const has = new Set(taken.map((r) => r.links.find((l) => l.as === "for")?.to));
  const open = (rows ?? []).filter((r) => !has.has(r.at) && r.can.includes("give-resources") && r.state?.id !== "done");
  if (!open.length) return null;
  const goal = open.find((r) => r.at === picked);
  const give = () => {
    const can = goal?.acts?.find((c) => c.act === "give-resources");
    if (goal && can) act(goal.at, can);
  };
  return (
    <form className="flex items-center gap-1.5 border-t border-border/70 px-2 py-1.5" onSubmit={(e) => (e.preventDefault(), give())}>
      <select aria-label="Which objective" value={picked} onChange={(e) => setPicked(e.target.value)} className="min-h-8 min-w-0 flex-1 rounded-item bg-surface px-1.5 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-10">
        <option value="">Pick an objective</option>
        {open.map((r) => <option key={r.at} value={r.at}>{space === "*" ? `${business(partsOfAddress(r.at).space)}: ${r.name}` : r.name}</option>)}
      </select>
      <Button size="sm" type="submit" variant="outline" disabled={!goal}>Share out</Button>
    </form>
  );
}
