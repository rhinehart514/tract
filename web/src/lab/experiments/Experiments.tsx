// Experiments (docs/specs/business-lab.md): bets on the steps of one business, side by side on the
// numbers that matter, with several started at once from a step. With none yet, the constraint says
// where the first belongs.

import { useLayoutEffect, useMemo, useState } from "react";
import { addressOf } from "@protocol/client.ts";
import type { WantRead } from "@core/forks.ts";
import type { Lineup } from "@core/lineup.ts";
import type { Thing } from "@protocol/types.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { ErrorState } from "@/components/patterns/ErrorState";
import { sayMine, useLook } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { WORK } from "../activity/useActivity";
import { note } from "../shell/ctx";
import { receiptWords } from "../shell/data";
import { useSystem } from "../system/useSystem.ts";
import { Bets } from "./Bets.tsx";
import { bettable, forksIn, stepsWithBets, stepToStart } from "./bets.ts";
import { Start } from "./Start.tsx";
import { Versions } from "./Versions.tsx";

export function Experiments({ space, step, what }: { space: string; step: string | null; what: string | null }) {
  const { data, error, retry } = useSystem(addressOf(space));
  const worked = useLook(useMemo(() => WORK, []));
  const forked = useLook(useMemo(() => ({ at: space, kind: "forks" }), [space]));
  const side = useLook(useMemo(() => ({ kind: "lineup" }), []));
  const [chosen, setChosen] = useState<string | null>(step);
  const [more, setMore] = useState(Boolean(step || what));
  const name = data?.name;
  useLayoutEffect(() => {
    document.title = `Experiments${name ? `, ${name}` : ""} · Tract`;
  }, [name]);
  const work = useMemo(() => new Map<string, Thing>((worked.seen?.groups[0]?.things ?? []).map((t) => [t.at, t])), [worked.seen]);
  if (error) return <ErrorState message={`Can't read how it works: ${error.message}`} onRetry={retry} />;
  if (!data) return <div className="p-8" aria-busy="true" aria-label="Loading"><Skeleton className="h-72 w-full rounded-panel" /></div>;

  const groups = stepsWithBets(data);
  const read = forked.seen?.groups.flatMap((x) => x.things).find((t) => t.at.endsWith("/forks/business"))?.data as unknown as WantRead | undefined;
  const versions = forksIn(read?.nodes ?? []);
  const agents = (side.seen?.groups[0]?.things[0]?.data as unknown as Lineup | undefined)?.agents;
  const at = stepToStart(data, chosen);
  const target = data.steps.find((s) => s.id === at);
  const dark = target && !target.number;
  const counting = async () => {
    if (!target) return;
    const r = await sayMine({ space, act: "work", on: space, input: { ask: `Record how many reach “${target.label}”: ${target.connect ?? "count it"}. Say what you changed. Nothing gets published without my yes.`.slice(0, 1000) } }).then(receiptWords, (e: Error) => ({ says: e.message, bad: true }));
    note(r.says, r.bad);
  };
  const open = groups.reduce((n, g) => n + g.open.length, 0);

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pt-2 pb-8 sm:px-8">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-2xl font-medium tracking-tight">{groups.length ? `${open} ${open === 1 ? "bet" : "bets"} on ${data.name}` : `The first bet on ${data.name}`}</h1>
        <a href={hashOf(space)} className="rounded-item text-sm text-muted-foreground underline decoration-border underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">See where they sit</a>
      </header>
      {!(dark && (more || !groups.length)) && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{data.constraint.says}</p>}

      {(more || !groups.length) && bettable(data).length > 0 ? (
        <div className="mt-5 rounded-panel bg-background p-5 shadow-card">
          {dark && target && (
            <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border pb-4 text-sm">
              <span className="min-w-0 flex-1 basis-72">Nobody counts “{target.label}”, so a bet on it can't come back until somebody does.</span>
              <button type="button" onClick={() => void counting()} className="rounded-full px-3.5 py-2 ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60">Have an agent count it</button>
            </p>
          )}
          <Start key={at} data={data} step={at} what={what} left={agents?.left ?? null} onStep={setChosen} onDone={groups.length ? () => setMore(false) : undefined} />
        </div>
      ) : (
        bettable(data).length > 0 && (
          <button type="button" onClick={() => setMore(true)} className="mt-4 rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
            Start more bets
          </button>
        )
      )}

      {groups.map((g) => <Bets key={g.step.id} space={space} group={g} work={work} />)}
      <Versions space={space} nodes={versions} />
    </div>
  );
}
