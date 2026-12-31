// Every business at once (docs/specs/business-lab.md, "Portfolio"): each one's channel stacked on the
// same steps so where they break lines up by eye, where the next agent, hour and dollar do most and
// why, the day's agent money moved between them by hand, and what one learned that another could use.

import { HOSTED } from "@/lib/hosted";
import { Overheard } from "./Overheard.tsx";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import type { Lineup } from "@core/lineup.ts";
import type { SystemData } from "@core/systemread.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { ErrorState } from "@/components/patterns/ErrorState";
import { sayMine, useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { experimentsHash, hashOf } from "@/now/where";
import { askInput, note } from "../shell/ctx";
import { receiptWords } from "../shell/data";
import { dollars, Money } from "./Money.tsx";
import { Row, type Grid } from "./Row.tsx";
import { columnsOf, columnWord, domainOf, headline, movesBetween, ordered, rebalance, stackedOf, type Stacked } from "./stack.ts";

const SYSTEMS = { kind: "system", limit: 200 } as const;
const LINEUP = { kind: "lineup" } as const;
// Past this many, rows close up and the ones with nothing measured fold into one line.
const MANY = 8;

const useWidth = () => {
  const [w, setW] = useState(0);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
};

// `inset`: drawn inside an environment's pane, which has its own title.
export function Portfolio({ onSettings, inset = false }: { onSettings: () => void; inset?: boolean }) {
  const systems = useLook(SYSTEMS);
  const side = useLook(LINEUP);
  const all = useMemo(() => ordered((systems.seen?.groups[0]?.things ?? []).map((t) => stackedOf(t.data as unknown as SystemData))), [systems.seen]);
  const lineup = (side.seen?.groups[0]?.things[0]?.data as unknown as Lineup | undefined) ?? null;
  useLayoutEffect(() => {
    if (!inset) document.title = "Portfolio · Tract";
  }, [inset]);
  if (!systems.seen && systems.error) return <ErrorState message={`Can't read your businesses: ${systems.error.message}`} onRetry={systems.retry} />;
  if (!systems.seen)
    return (
      <div className="space-y-4 p-8" aria-busy="true" aria-label="Reading every business">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-72 w-full rounded-panel" />
      </div>
    );
  return <Stack all={all} lineup={lineup} onSettings={onSettings} inset={inset} />;
}

function Stack({ all, lineup, onSettings, inset }: { all: Stacked[]; lineup: Lineup | null; onSettings: () => void; inset: boolean }) {
  const Title = inset ? "h3" : "h1";
  const [ref, width] = useWidth();
  const [lit, setLit] = useState<{ space: string; step: string | null } | null>(null);
  const [split, setSplit] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  // Said yes to, and not read back yet: the sliders stay where they were put.
  const [sent, setSent] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const columns = useMemo(() => columnsOf(all), [all]);
  const domain = useMemo(() => domainOf(all), [all]);
  const many = all.length > MANY;
  const shown = many && !unfolded ? all.filter((b) => !b.unread) : all;
  const folded = all.length - shown.length;
  const wide = width >= 860;
  const nameW = wide ? 196 : 0;
  const moneyW = wide ? 184 : 0;
  const g: Grid = { columns, col: columns.length ? (width - nameW - moneyW - (wide ? 40 : 0)) / columns.length : 0, height: many ? 26 : 40, domain };
  const agents = lineup?.agents ?? null;
  const had = agents?.by ?? {};
  const now = split ?? had;
  const changes = split ? movesBetween(had, split) : [];
  const given = Object.values(now).reduce((n, v) => n + v, 0);
  const free = Math.max(0, (agents?.daily ?? 0) - given);
  const sharing = all.filter((b) => !now[b.space]).length;
  if (sent && !changes.length) {
    setSent(false);
    setSplit(null);
  }
  const nameOf = (space: string) => all.find((b) => b.space === space)?.name ?? space;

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

  if (!all.length)
    return (
      <div className={cn("mx-auto w-full max-w-2xl px-4 sm:px-8", inset ? "py-4" : "pt-16")}>
        <Title className="text-2xl font-medium tracking-tight">What are you working on?</Title>
        <p className="mt-2 text-base text-muted-foreground">Give a web address, the folder its code is in, or a sentence. Its system is drawn in front of you, with what nobody counts left open.</p>
        <button type="button" onClick={() => askInput("New business: ")} className="mt-5 rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60">Start one</button>
      </div>
    );
  return (
    <div className={cn("w-full", inset ? "px-3 py-2" : "mx-auto max-w-[1280px] px-4 pt-2 pb-8 sm:px-8")}>
      <Title className={cn("max-w-3xl font-medium tracking-tight text-balance", inset ? "text-base" : "text-xl sm:text-2xl")}>{headline(all)}</Title>

      {lineup && <Next lineup={lineup} nameOf={nameOf} onLight={setLit} />}

      <div ref={ref} className="mt-8">
        {width > 0 && (
          <>
            {wide && (
              <div className="flex items-baseline gap-5 border-b border-foreground/15 pb-2 text-xs text-muted-foreground">
                <p style={{ width: nameW - 20 }}>In 28 days, on one log scale</p>
                <div className="flex" style={{ width: g.col * columns.length }}>
                  {columns.map((i) => <p key={i} style={{ width: g.col }} className="truncate pl-[7px]">{columnWord(all, i)}</p>)}
                </div>
                <p style={{ width: moneyW }}>
                  Agent money, <button type="button" onClick={onSettings} className="rounded-item text-foreground underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">{agents ? `${dollars(agents.daily)} a day` : "a day"}</button>
                  {agents && given > 0 ? `, ${dollars(free)} shared` : agents ? ", all shared" : ""}
                </p>
              </div>
            )}
            {!wide && (
              <div aria-hidden="true" className="flex border-b border-foreground/15 pb-1 text-xs text-muted-foreground" style={{ width: g.col * columns.length }}>
                {columns.map((i) => <p key={i} style={{ width: g.col }} className="pr-1 pl-[7px] leading-tight">{columnWord(all, i)}</p>)}
              </div>
            )}
            <ul className="divide-y divide-foreground/10">
              {shown.map((b) => {
                const column = lit?.space === b.space ? (lit.step ? (b.cells.find((c) => c.station.id === lit.step)?.column ?? b.held) : b.held) : null;
                const heldX = Math.max(0, columns.indexOf(b.held)) * g.col;
                const money = agents ? <Money name={b.name} value={now[b.space] ?? 0} was={had[b.space] ?? 0} daily={agents.daily} free={free} sharing={sharing} spent={agents.spent30[b.space] ?? 0} inline={!wide || many} short={wide && many} onChange={(v) => {
                  setSent(false);
                  setSplit(rebalance(now, b.space, v, agents.daily));
                }} /> : null;
                return (
                  <li key={b.space} className={cn("flex gap-x-5 gap-y-1", many ? "py-1.5" : "py-3", !wide && "flex-col")}>
                    <div style={wide ? { width: nameW - 20 } : undefined} className={cn("min-w-0 shrink-0", wide && "self-center")}>
                      <a href={hashOf(b.space)} className="block truncate rounded-item text-base font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">{b.name}</a>
                      {!many && <p className="line-clamp-2 text-sm text-muted-foreground">{b.data.earns.word}</p>}
                      {!many && b.data.aim && <p className="truncate text-xs text-selection-ink">Aim: {b.data.aim.says}</p>}
                    </div>
                    <a href={hashOf(b.space)} tabIndex={-1} className="block min-w-0" style={{ width: g.col * columns.length }}>
                      <Row b={b} g={g} lit={column} />
                      {!many && (
                        <p className={cn("text-sm text-balance", b.broke ? "text-destructive" : "text-muted-foreground")} style={wide ? { marginLeft: Math.min(heldX, Math.max(0, g.col * columns.length - 420)) + 7, maxWidth: 420 } : undefined}>
                          {b.broke ? `${b.data.constraint.says.split(": ")[0]}.` : b.data.constraint.says}
                        </p>
                      )}
                    </a>
                    {money && <div style={wide ? { width: moneyW } : undefined} className={cn("shrink-0", wide && "self-center")}>{money}</div>}
                  </li>
                );
              })}
            </ul>
            {!wide && <p className="pt-2 text-xs text-muted-foreground">In 28 days, on one log scale.</p>}
          </>
        )}
        {folded > 0 && (
          <button type="button" onClick={() => setUnfolded(true)} className="mt-2 rounded-item text-sm text-muted-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
            {folded} more with nothing measured
          </button>
        )}
        {!HOSTED && all.every((b) => b.unread) && <Overheard />}
      </div>

      {changes.length > 0 && !sent && agents && (
        <div role="alertdialog" aria-label="Move agent money" className="lab-rise sticky bottom-3 z-bar mx-auto mt-3 w-full max-w-xl rounded-panel bg-background p-4 shadow-float">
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
            <button type="button" onClick={() => setSplit(null)} className="rounded-full px-3 py-2 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60">Put back</button>
            <button type="button" disabled={busy} onClick={() => void move()} className="rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-40">Yes, move it</button>
          </div>
        </div>
      )}

      {lineup && (
        <div className="mt-8 space-y-2 text-sm">
          {lineup.learned.slice(0, 3).map((l) => (
            <Lesson key={`${l.from}-${l.to}`} says={l.says} from={nameOf(l.from)} to={nameOf(l.to)} href={experimentsHash(l.to, { what: `A tool page like ${nameOf(l.from)}'s`, step: "visit" })} />
          ))}
          {all.length > 1 && <p className="text-muted-foreground">{lineup.shared.says}</p>}
          <button type="button" onClick={() => askInput("New business: ")} className="rounded-item underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60">Start another business</button>
        </div>
      )}
    </div>
  );
}

// What one business's record suggests for another, a sentence to a line, with its doubt kept apart.
function Lesson({ says, from, to, href }: { says: string; from: string; to: string; href: string }) {
  const lines = says.split(/(?<=\.)\s+(?=[A-Z])/);
  const doubt = lines.length > 1 ? lines.pop() : null;
  return (
    <section aria-label={`What ${from} suggests for ${to}`} className="max-w-2xl pb-3">
      <h2 className="text-base font-medium">{from} has something {to} could try</h2>
      <ul className="mt-1 space-y-0.5 tabular-nums">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3">
        <a href={href} className="rounded-full bg-background px-3 py-1.5 shadow-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5">Try it on {to}</a>
        {doubt && <span className="text-xs text-muted-foreground">{doubt}</span>}
      </p>
    </section>
  );
}

const OF = { agent: "Next agent", hour: "Your next hour", dollar: "Next dollar" } as const;

function Next({ lineup, nameOf, onLight }: { lineup: Lineup; nameOf: (s: string) => string; onLight: (at: { space: string; step: string | null } | null) => void }) {
  const [open, setOpen] = useState(-1);
  const [asked, setAsked] = useState<Record<number, string>>({});
  // One of each: the second thing an agent could do waits behind the first.
  const moves = lineup.next.filter((m, i) => lineup.next.findIndex((x) => x.of === m.of) === i);
  const ask = (i: number) => {
    const m = moves[i];
    if (!m?.space) return;
    setAsked((a) => ({ ...a, [i]: "Asking" }));
    void sayMine({ space: m.space, act: "work", on: m.space, input: { ask: `${m.says} ${m.why}`.slice(0, 1000) } })
      .then(receiptWords, (e: Error) => ({ says: e.message, bad: true }))
      .then((r) => setAsked((a) => ({ ...a, [i]: r.says })));
  };
  return (
    <ul className="mt-4 max-w-4xl" onMouseLeave={() => onLight(null)}>
      {moves.map((m, i) => (
        <li key={m.of} className="flex flex-wrap items-baseline gap-x-4 py-1" onMouseEnter={() => m.space && onLight({ space: m.space, step: m.step })}>
          <span className="w-28 shrink-0 text-sm text-muted-foreground">{OF[m.of]}</span>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)} onFocus={() => m.space && onLight({ space: m.space, step: m.step })} className="min-w-0 flex-1 basis-64 rounded-item text-left text-base leading-snug sm:flex-none sm:basis-auto outline-none hover:underline hover:decoration-border hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring/60">
            {m.says}
          </button>
          {m.of === "agent" && m.space && (
            <span className="max-sm:mt-1 max-sm:w-full">
              {asked[i] ? <span role="status" className="text-sm">{asked[i]}</span> : <button type="button" onClick={() => ask(i)} className="rounded-full bg-primary px-3.5 py-1.5 text-sm text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5">Ask an agent</button>}
            </span>
          )}
          {open === i && (
            <div className="w-full text-sm sm:pl-32">
              <p className="max-w-2xl text-muted-foreground">{m.why}</p>
              {m.space && <a href={hashOf(m.space)} className="mt-1 inline-block rounded-item underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60">Look at {nameOf(m.space)}</a>}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
