// The bets on one step, side by side on one scale: the range each expected, what came, what it's worth
// at the end, what was spent, and keep or stop.

import { useState } from "react";
import type { Thing } from "@protocol/types.ts";
import type { Experiment } from "@core/systemread.ts";
import { shortDay } from "@core/dates.ts";
import { sayMine } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { receiptWords } from "../shell/data";
import { note } from "../shell/ctx";
import { axisOf, inHundred, type Group } from "./bets.ts";

const LIVE: Record<string, string> = { running: "working now", open: "waiting for an agent", queued: "waiting its turn", paused: "paused" };
const costOf = (w: Thing | undefined) => w?.values?.find((v) => v.id === "cost")?.value;

export function Bets({ space, group: g, work }: { space: string; group: Group; work: Map<string, Thing> }) {
  const axis = axisOf(g);
  const x = (share: number) => `${Math.min(100, (share / axis) * 100)}%`;
  return (
    <section aria-label={`Bets on ${g.step.label}`} className="mt-8">
      <header className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-base font-medium">Reaching “{g.step.label}”</h2>
        <p className="text-sm text-muted-foreground">{g.now !== null ? `${inHundred(g.now)} in 100 today` : "not counted today, so nothing here can come back yet"}</p>
      </header>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)] border-t border-foreground/15 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,15rem)] lg:gap-x-6">
        <p className="hidden py-1.5 text-xs text-muted-foreground lg:block">Tried</p>
        <p className="hidden justify-between py-1.5 text-xs text-muted-foreground lg:flex">
          <span>0</span>
          <span>expected, hatched; what came, black; in 100</span>
          <span>{inHundred(axis)}</span>
        </p>
        <p className="hidden py-1.5 text-xs text-muted-foreground lg:block">Worth at the end, spent</p>
        {[...g.open, ...g.over].map((bet) => (
          <Bet key={bet.at} space={space} bet={bet} now={g.now} x={x} work={bet.work ? work.get(bet.work) : undefined} />
        ))}
      </div>
    </section>
  );
}

function Bet({ space, bet, now, x, work }: { space: string; bet: Experiment; now: number | null; x: (s: number) => string; work: Thing | undefined }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const stopped = bet.ended && !bet.ended.keep;
  const end = async (keep: boolean) => {
    setBusy(true);
    const r = await sayMine({ space, act: "end-bet", input: { bet: bet.at, keep } }).then(receiptWords, (e: Error) => ({ says: e.message, bad: true }));
    setBusy(false);
    note(r.says, r.bad);
  };
  const live = work ? LIVE[work.state?.id ?? ""] : undefined;
  const cost = costOf(work);
  const range = `${inHundred(bet.low)} to ${inHundred(bet.high)}`;
  const btn = "rounded-full px-3 py-1 text-sm ring-1 ring-border outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-40 pointer-coarse:py-2.5";
  return (
    <div className={cn("col-span-full grid grid-cols-subgrid gap-y-2 border-t border-foreground/10 py-4 first:border-t-0", stopped && "opacity-55")}>
      <div className="min-w-0">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-item text-left text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">
          {bet.what}
        </button>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {live && <span aria-hidden className={cn("size-1.5 rounded-full bg-claude", work?.state?.id === "running" && "lab-live")} />}
          <span className="truncate">
            {stopped ? "Stopped" : bet.ended ? "Kept" : live ? `Agent ${live}` : work ? (work.state?.id === "done" ? "Agent came back" : "Agent didn't finish") : `Since ${shortDay(bet.day)}`}
            {bet.until && !bet.ended ? `, judged ${shortDay(bet.until)}` : ""}
          </span>
        </p>
      </div>
      <div className="min-w-0 self-center">
        <div className="relative h-7" role="img" aria-label={`Expected ${range} in 100. ${bet.cameSays}`}>
          <span className="absolute inset-x-0 top-1/2 h-px bg-foreground/15" />
          <span className="lab-guess absolute top-1 bottom-1 rounded-sm border border-dashed border-muted-foreground" style={{ left: x(bet.low), width: `calc(${x(bet.high)} - ${x(bet.low)})`, minWidth: 3 }} />
          {now !== null && <span className="absolute top-0 bottom-0 w-px bg-foreground/50" style={{ left: x(now) }} />}
          {bet.came && <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-background" style={{ left: x(bet.came.value) }} />}
        </div>
        <p className="text-xs text-muted-foreground">
          Expected {range}.{" "}
          <span className={bet.came ? "text-foreground" : ""}>{bet.came ? `Came ${inHundred(bet.came.value)}, ${bet.came.top} of ${bet.came.of}${bet.came.of < 30 ? ", too few to judge" : ""}` : "Not back"}</span>
        </p>
      </div>
      <div className="min-w-0">
        <p className="text-sm tabular-nums">{bet.worth.money ? `$${Math.round(bet.worth.money[0]).toLocaleString("en-US")} to $${Math.round(bet.worth.money[1]).toLocaleString("en-US")} a month` : bet.worth.low !== null && bet.worth.high !== null ? `${Math.round(bet.worth.low).toLocaleString("en-US")} to ${Math.round(bet.worth.high).toLocaleString("en-US")} a month` : <span className="text-muted-foreground">Worth: not known yet</span>}</p>
        <p className="text-xs text-muted-foreground">{!work ? "No agent on it" : typeof cost === "number" ? `$${cost.toFixed(2)} spent` : "Cost not reported"}</p>
        {!bet.ended && (
          <p className="mt-2 flex gap-1.5">
            <button type="button" disabled={busy} onClick={() => void end(true)} className={btn}>Keep</button>
            <button type="button" disabled={busy} onClick={() => void end(false)} className={btn}>Stop</button>
          </p>
        )}
      </div>
      {open && (
        <div className="col-span-full max-w-3xl space-y-1 pb-1 text-sm">
          <p>{bet.worth.says}</p>
          <p className="text-muted-foreground">{bet.cameSays}</p>
          {work && (
            <p>
              <span className="text-muted-foreground">{work.by?.name ?? "The agent"}: </span>
              {work.says}{" "}
              <a href={hashOf(work.at)} className="whitespace-nowrap underline decoration-border underline-offset-4">The whole run</a>
            </p>
          )}
          <p className="text-xs text-muted-foreground">Started by {bet.by}, {shortDay(bet.day)}{bet.ended ? `. ${bet.ended.keep ? "Kept" : "Stopped"} by ${bet.ended.by}${bet.ended.why ? `: ${bet.ended.why}` : ""}` : ""}</p>
        </div>
      )}
    </div>
  );
}
