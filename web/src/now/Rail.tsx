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
import { Shape } from "./Tone";
import { hashOf, spaceOf } from "./where";

const MOST = 4;
const ROW = "flex min-h-7 min-w-0 items-center gap-2 py-0.5 text-sm text-foreground underline-offset-4 hover:underline";

export function Rail({ at, followed, tick, onStart }: { at: Address; followed: boolean; tick: number; onStart: () => void }) {
  // At Everything the place itself is this list, and is kept up to date already.
  const root = useOnce(placeQuery(""), followed ? 0 : tick).seen;
  const goals = useOnce({ kind: "goal", limit: 200 }, tick).seen?.groups.flatMap((g) => g.things).filter((g) => g.state?.id !== "away") ?? [];
  const all = root?.groups.flatMap((g) => g.things) ?? [];
  const businesses = all.filter((t) => t.at && !partsOfAddress(t.at).kind);
  const waits = Map.groupBy(all.filter((t) => t.kind === "waiting"), (t) => spaceOf(t.at));
  const row = (t: Thing, under: boolean) => (
    <a href={hashOf(t.at)} aria-current={t.at === at ? "page" : undefined} onPointerEnter={() => prefetch(t.at)} onFocus={() => prefetch(t.at)} className={cn(ROW, under ? "text-muted-foreground aria-[current]:text-foreground" : "font-semibold")}>
      {/* Where you are is marked the way a page's words are: with the one colour. */}
      <span className="min-w-0 flex-1 truncate"><span className={cn(t.at === at && "bg-spot px-1 -ml-1 py-0.5 text-spot-ink")}>{t.name}</span></span>
      {under && t.state?.tone !== "quiet" && t.state && <><Shape tone={t.state.tone} /><span className="sr-only">, {t.state.label}</span></>}
      {!under && (waits.get(t.at)?.length ?? 0) > 0 && (
        <span className="text-xs font-normal text-muted-foreground tabular-nums">
          {waits.get(t.at)?.length}
          <span className="sr-only"> waiting on you</span>
        </span>
      )}
    </a>
  );
  return (
    <aside aria-label="Businesses" className="hidden w-60 shrink-0 flex-col bg-background lg:flex">
      <div className="flex h-12 shrink-0 items-center pr-2 pl-8">
        <h2 className="flex-1 text-sm text-muted-foreground">Businesses</h2>
        <Tooltip label="Start a business">
          <Button variant="ghost" size="icon" className="size-8" aria-label="Start a business" onClick={onStart}><Plus /></Button>
        </Tooltip>
      </div>
      <ul className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-3 pl-8 pt-6 pb-6">
        {!root && [0, 1, 2].map((i) => <li key={i} className="py-1.5"><Skeleton className="h-5 w-2/3" /></li>)}
        {businesses.map((b) => {
          const mine = goals.filter((g) => spaceOf(g.at) === spaceOf(b.at));
          return (
            <li key={b.at}>
              {row(b, false)}
              {mine.length > 0 && (
                <ul aria-label={`What you want for ${b.name}`}>
                  {mine.slice(0, MOST).map((g) => <li key={g.at}>{row(g, true)}</li>)}
                  {mine.length > MOST && <li className="py-1 text-xs text-muted-foreground">{mine.length - MOST} more inside</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
