// Every business together (docs/adr/0061), from the one model of each: the same step side by side, where
// the next hour, dollar and agent would do most, what one learned that another could use, and the day's
// agent money, moved between them by hand.

import { useState } from "react";
import type { Lineup } from "@core/lineup.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { LineupGrid } from "@/environment/drawings/Lineup";
import { note } from "@/lab/shell/ctx";
import { receiptWords, useBusinesses, useLineupRead } from "@/lab/shell/data";
import { HOSTED } from "@/lib/hosted";
import { sayMine } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { headline, movesBetween, ordered, rebalance } from "./together.ts";
import { Lesson } from "./Lesson";
import { dollars, Money } from "./Money";
import { Overheard } from "./Overheard";

// Past this many, the ones with nothing measured fold away.
const MANY = 8;
const OF = { agent: "Next agent", hour: "Your next hour", dollar: "Next dollar" } as const;
const LINK = "rounded-item underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-selection";

export function All({ onSettings }: { onSettings: () => void }) {
  const { lineup, error, retry } = useLineupRead();
  if (error && !lineup) return <ErrorState message={`Can't read your businesses: ${error.message}`} onRetry={retry} />;
  if (!lineup) return <div className="p-3" aria-busy="true" aria-label="Reading every business"><Skeleton className="h-64 w-full rounded-tile" /></div>;
  return <Together lineup={lineup} onSettings={onSettings} />;
}

function Together({ lineup, onSettings }: { lineup: Lineup; onSettings: () => void }) {
  const all = ordered(lineup);
  const [unfolded, setUnfolded] = useState(false);
  const shown = all.length > MANY && !unfolded ? all.filter((b) => b.read) : all;
  const named = useBusinesses();
  const nameOf = (space: string) => (all.find((b) => b.space === space) ?? named.find((b) => b.space === space))?.name ?? space;
  // One of each: the second thing an agent could do waits behind the first.
  const moves = lineup.next.filter((m, i) => lineup.next.findIndex((x) => x.of === m.of) === i);
  return (
    <div className="space-y-6 px-3 py-2">
      <div>
        <h3 className="max-w-3xl text-base font-medium text-balance">{headline(lineup)}</h3>
        <ul className="mt-2 max-w-4xl space-y-1">{moves.map((m) => <Next key={m.of} m={m} nameOf={nameOf} />)}</ul>
      </div>
      <div>
        <LineupGrid lineup={lineup} only={shown.map((b) => b.space)} />
        {shown.length < all.length && <button type="button" onClick={() => setUnfolded(true)} className={`${LINK} mt-2 text-sm text-muted-foreground`}>{all.length - shown.length} more with nothing measured</button>}
      </div>
      {lineup.unread.map((u) => <p key={u.space} role="status" className="text-sm"><span className="font-medium">{nameOf(u.space)}</span> <span className="text-muted-foreground">can't be read right now: {u.why}</span></p>)}
      <Shares lineup={lineup} spaces={shown.map((b) => b.space)} nameOf={nameOf} onSettings={onSettings} />
      {lineup.learned.length > 0 && <ul className="max-w-3xl space-y-3">{lineup.learned.slice(0, 3).map((l) => <Lesson key={`${l.from}-${l.to}`} l={l} nameOf={nameOf} />)}</ul>}
      {all.length > 1 && <p className="text-sm text-muted-foreground">{lineup.shared.says}</p>}
      {!HOSTED && all.every((b) => !b.read) && <Overheard />}
    </div>
  );
}

function Next({ m, nameOf }: { m: Lineup["next"][number]; nameOf: (s: string) => string }) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState("");
  const ask = () => {
    if (!m.space || asked) return;
    setAsked("Asking");
    void sayMine({ space: m.space, act: "work", on: m.space, input: { ask: `${m.says} ${m.why}`.slice(0, 1000) } })
      .then(receiptWords, (e: Error) => ({ says: e.message, bad: true }))
      .then((r) => setAsked(r.says));
  };
  return (
    <li className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-0.5 text-sm">
      <span className="w-28 shrink-0 text-muted-foreground">{OF[m.of]}</span>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-w-0 flex-1 basis-64 rounded-item text-left outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-2">{m.says}</button>
      {m.of === "agent" && m.space && (asked ? <span role="status">{asked}</span> : <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={ask}>Ask an agent</Button>)}
      {open && (
        <div className="w-full space-y-1 sm:pl-32">
          <p className="max-w-2xl text-muted-foreground">{m.why}</p>
          {m.space && <a href={hashOf(m.space)} className={LINK}>Look at {nameOf(m.space)}</a>}
        </div>
      )}
    </li>
  );
}

function Shares({ lineup, spaces, nameOf, onSettings }: { lineup: Lineup; spaces: string[]; nameOf: (s: string) => string; onSettings: () => void }) {
  const { daily, by: had, spent30 } = lineup.agents;
  const [split, setSplit] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  // Said yes to, and not read back yet: the sliders stay where they were put.
  const [sent, setSent] = useState(false);
  const now = split ?? had;
  const changes = split ? movesBetween(had, split) : [];
  const free = Math.max(0, daily - Object.values(now).reduce((n, v) => n + v, 0));
  const sharing = lineup.businesses.filter((b) => !now[b.space]).length;
  if (sent && !changes.length) {
    setSent(false);
    setSplit(null);
  }
  const move = async () => {
    setBusy(true);
    let bad = "";
    for (const m of changes) {
      const r = await sayMine({ space: m.space, act: "give-budget", input: { usd: m.usd || null } }).then(receiptWords, (e: Error) => ({ says: e.message, bad: true }));
      if (r.bad) bad = r.says;
      if (bad) break;
    }
    setBusy(false);
    if (bad) setSplit(null);
    else setSent(true);
    note(bad || "Moved. It counts from the next agent run.", Boolean(bad));
  };
  return (
    <section aria-label="Agent money" className="max-w-3xl">
      <h3 className="text-sm text-muted-foreground">Agent money, <button type="button" onClick={onSettings} className={`${LINK} text-foreground`}>{dollars(daily)} a day</button></h3>
      <ul className="mt-2 space-y-2">
        {spaces.map((space) => (
          <li key={space} className="grid items-center gap-x-5 gap-y-1 sm:grid-cols-[12rem_1fr]">
            <span className="truncate text-sm font-medium">{nameOf(space)}</span>
            <Money name={nameOf(space)} value={now[space] ?? 0} was={had[space] ?? 0} daily={daily} free={free} sharing={sharing} spent={spent30[space] ?? 0} inline onChange={(v) => {
              setSent(false);
              setSplit(rebalance(now, space, v, daily));
            }} />
          </li>
        ))}
      </ul>
      {changes.length > 0 && !sent && (
        <div role="alertdialog" aria-label="Move agent money" className="lab-rise sticky bottom-3 z-bar mt-3 w-full max-w-xl rounded-panel bg-background p-4 shadow-float">
          <ul className="space-y-1 text-sm">
            {changes.map((m) => (
              <li key={m.space} className="flex justify-between gap-4 tabular-nums">
                <span className="truncate font-medium">{nameOf(m.space)}</span>
                <span className="shrink-0">{m.usd ? `${dollars(m.usd)} a day` : "shares the rest"} <span className="text-muted-foreground">was {m.was ? dollars(m.was) : "shared"}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">A business with its own amount gets no more than that, and no other business uses it.</p>
          <div className="mt-3 flex justify-end gap-1">
            <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setSplit(null)}>Put back</Button>
            <Button aria-disabled={busy} className="pointer-coarse:min-h-11" onClick={() => !busy && void move()}>Yes, move it</Button>
          </div>
        </div>
      )}
    </section>
  );
}
