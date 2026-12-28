// Every business and what's unfinished in it, beside wherever you are: from 1024px, where there's room.
// Smaller, Everything is the same list a tap away. Read with the place itself, so it holds no request
// of its own open.

import { Plus } from "lucide-react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { placeQuery, prefetch, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { leftOf } from "@core/standing.ts";
import { placed } from "./Board";
import { Shape } from "./Tone";
import { dollars } from "./Track";
import { hashOf, spaceOf } from "./where";

const Left = ({ n }: { n: number | null }) => (n === null ? null : <span className={cn("figure-small shrink-0 text-sm", n < 0 ? "text-against" : "text-foreground")}><span className="sr-only">, in front: </span>{dollars(n)}</span>);
const MOST = 4;
const ROW = "flex min-h-8 min-w-0 items-center gap-2 rounded-item px-2 py-1 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60";

export function Rail({ at, followed, tick, onStart }: { at: Address; followed: boolean; tick: number; onStart: () => void }) {
  // At Everything the place itself is this list, and is kept up to date already.
  const root = useOnce(placeQuery(""), followed ? 0 : tick).seen;
  const goals = useOnce({ kind: "goal", limit: 200 }, tick).seen?.groups.flatMap((g) => g.things).filter((g) => g.state?.id !== "away") ?? [];
  // What the idea in front would leave, beside the goal it's for: the same number its own screen leads with.
  const ideas = useOnce({ kind: "idea", limit: 200 }, tick).seen?.groups.flatMap((g) => g.things) ?? [];
  const front = (g: Thing) => ((x) => (x ? leftOf(x.s) : null))(placed(ideas.filter((i) => i.links?.some((l) => l.to === g.at)))[0]);
  const all = root?.groups.flatMap((g) => g.things) ?? [];
  const businesses = all.filter((t) => t.at && !partsOfAddress(t.at).kind);
  const waits = Map.groupBy(all.filter((t) => t.kind === "waiting"), (t) => spaceOf(t.at));
  const row = (t: Thing, under: boolean) => (
    <a href={hashOf(t.at)} aria-current={t.at === at ? "page" : undefined} onPointerEnter={() => prefetch(t.at)} onFocus={() => prefetch(t.at)} className={cn(ROW, t.at === at ? "bg-muted text-foreground" : under ? "text-muted-foreground" : "text-foreground", !under && "font-semibold")}>
      {under && t.state?.id !== "open" && <Shape tone={t.state?.tone ?? "quiet"} />}
      <span className="min-w-0 flex-1 truncate">{t.name}</span>
      {under && <Left n={front(t)} />}
      {!under && (waits.get(t.at)?.length ?? 0) > 0 && (
        <span className="text-xs font-normal text-muted-foreground tabular-nums">
          {waits.get(t.at)?.length}
          <span className="sr-only"> waiting on you</span>
        </span>
      )}
    </a>
  );
  return (
    <aside aria-label="Businesses" className="hidden w-60 shrink-0 flex-col border-r border-scale lg:flex">
      <div className="flex h-12 shrink-0 items-center pr-2 pl-5">
        <h2 className="flex-1 text-sm text-muted-foreground">Businesses</h2>
        <Tooltip label="Start a business">
          <Button variant="ghost" size="icon" className="size-8" aria-label="Start a business" onClick={onStart}><Plus /></Button>
        </Tooltip>
      </div>
      <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pt-1 pb-6">
        {!root && [0, 1, 2].map((i) => <li key={i} className="px-2 py-1.5"><Skeleton className="h-5 w-2/3" /></li>)}
        {businesses.map((b) => {
          const mine = goals.filter((g) => spaceOf(g.at) === spaceOf(b.at));
          return (
            <li key={b.at}>
              {row(b, false)}
              {mine.length > 0 && (
                <ul aria-label={`What you want for ${b.name}`}>
                  {mine.slice(0, MOST).map((g) => <li key={g.at}>{row(g, true)}</li>)}
                  {mine.length > MOST && <li className="px-2 py-1 text-xs text-muted-foreground">{mine.length - MOST} more inside</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
