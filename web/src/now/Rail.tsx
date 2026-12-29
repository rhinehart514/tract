// Down the left of everywhere: what waits on you, every business and what's in it, the map, everything,
// starting a business and settings. A business opens to its workspaces. Read with the place itself, so
// it holds no request of its own open.

import { ChevronRight, PanelLeftClose, Plus } from "lucide-react";
import { useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { placeQuery, prefetch, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { lastWorkspace } from "@/work/last";
import { theirsIn } from "./Morning";
import { Shape } from "./Tone";
import { hashOf, MAP, spaceOf, WAITING, workspaceIn } from "./where";

const MOST = 4;
const ROW = "flex min-h-8 min-w-0 items-center gap-2 rounded-item px-2 py-1 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11";

export function Rail({ at, hash, tick, onStart, onSettings, onFold }: { at: Address; hash: string; tick: number; onStart: () => void; onSettings: () => void; onFold: () => void }) {
  const root = useOnce(placeQuery(""), tick).seen;
  const goals = useOnce({ kind: "goal", limit: 200 }, tick).seen?.groups.flatMap((g) => g.things).filter((g) => g.state?.id !== "away") ?? [];
  const of = (kind: string) => root?.groups.find((g) => g.kind === kind)?.things ?? [];
  const businesses = of("product");
  const theirs = theirsIn(of("waiting"));
  const waits = Map.groupBy(theirs, (t) => spaceOf(t.at));
  // The workspace on screen, however it was got to.
  const here = workspaceIn(hash);
  const current = here ? { space: here.space, id: here.id ?? lastWorkspace(here.space) } : null;
  const [opened, setOpened] = useState<ReadonlyMap<string, boolean>>(new Map());
  const page = (to: string) => ({ href: to, "aria-current": hash.split("/s/")[0] === to ? ("page" as const) : undefined });
  const lit = (on: boolean) => (on ? "bg-muted text-foreground" : "");
  return (
    <aside aria-label="Businesses" className="flex h-full min-h-0 w-full shrink-0 flex-col bg-surface lg:w-60 lg:border-r lg:border-border">
      <nav aria-label="Places" className="space-y-0.5 px-3 pt-2">
        <div className="flex items-center gap-1">
          <a {...page("#/")} className={cn(ROW, "flex-1 font-medium text-foreground", lit(hash === "#/" || hash === ""))}>Everything</a>
          <Tooltip label="Hide the rail" keys="[">
            <Button variant="ghost" size="icon" className="size-8 max-lg:hidden" aria-label="Hide the rail" onClick={onFold}><PanelLeftClose /></Button>
          </Tooltip>
        </div>
        <a {...page(WAITING)} className={cn(ROW, "text-foreground", lit(hash.startsWith(WAITING)))}>
          <span className="flex-1">Waiting</span>
          {theirs.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{theirs.length}<span className="sr-only"> on you</span></span>}
        </a>
        <a href={MAP} className={cn(ROW, "text-foreground")}>Map</a>
      </nav>
      <div className="mt-3 flex shrink-0 items-center pr-2 pl-5">
        <h2 className="flex-1 text-sm text-muted-foreground">Businesses</h2>
        <Tooltip label="Start a business">
          <Button variant="ghost" size="icon" className="size-8 pointer-coarse:size-11" aria-label="Start a business" onClick={onStart}><Plus /></Button>
        </Tooltip>
      </div>
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pt-1 pb-6">
        {!root && [0, 1, 2].map((i) => <li key={i} className="px-2 py-1.5"><Skeleton className="h-5 w-2/3" /></li>)}
        {businesses.map((b) => {
          const space = spaceOf(b.at);
          const mine = goals.filter((g) => spaceOf(g.at) === space);
          // Where you are is open; a few businesses are all open.
          const open = opened.get(space) ?? (current?.space === space || spaceOf(at) === space);
          const n = waits.get(b.at)?.length ?? 0;
          return (
            <li key={b.at}>
              <div className="flex items-center">
                <a href={hashOf(b.at)} aria-current={b.at === at && !current ? "page" : undefined} onPointerEnter={() => prefetch(b.at)} onFocus={() => prefetch(b.at)} className={cn(ROW, "flex-1 font-medium text-foreground", lit(b.at === at && !current))}>
                  <span className="min-w-0 flex-1 truncate">{b.name}</span>
                  {n > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{n}<span className="sr-only"> waiting on you</span></span>}
                </a>
                <button type="button" aria-expanded={open} aria-label={`Workspaces of ${b.name}`} onClick={() => setOpened((m) => new Map(m).set(space, !open))} className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:size-11">
                  <ChevronRight className={cn("size-3.5", open && "rotate-90")} aria-hidden="true" />
                </button>
              </div>
              {open && <Workspaces business={b} current={current?.space === space ? current.id : null} tick={tick} />}
              {mine.length > 0 && (
                <ul aria-label={`What you want for ${b.name}`}>
                  {mine.slice(0, MOST).map((g) => (
                    <li key={g.at}>
                      <a href={hashOf(g.at)} aria-current={g.at === at ? "page" : undefined} onPointerEnter={() => prefetch(g.at)} onFocus={() => prefetch(g.at)} className={cn(ROW, "pl-4 text-muted-foreground", lit(g.at === at))}>
                        <Shape tone={g.state?.tone ?? "quiet"} />
                        <span className="min-w-0 flex-1 truncate">{g.name}</span>
                      </a>
                    </li>
                  ))}
                  {mine.length > MOST && <li className="px-4 py-1 text-xs text-muted-foreground">{mine.length - MOST} more inside</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div className="shrink-0 space-y-0.5 border-t border-border px-3 py-2">
        <button type="button" onClick={onSettings} className={cn(ROW, "w-full text-foreground")}>Settings</button>
      </div>
    </aside>
  );
}

function Workspaces({ business, current, tick }: { business: Thing; current: string | null; tick: number }) {
  const space = spaceOf(business.at);
  const list = useOnce({ at: business.at, kind: "workspace", limit: 50 }, tick).seen?.groups.find((g) => g.kind === "workspace")?.things;
  const all = `#/in/${encodeURIComponent(space)}?at=all`;
  return (
    <ul aria-label={`Workspaces of ${business.name}`}>
      {(list ?? []).map((w) => {
        const id = partsOfAddress(w.at).id;
        return (
          <li key={w.at}>
            <a href={hashOf(w.at)} aria-current={id === current ? "page" : undefined} onPointerEnter={() => prefetch(w.at)} onFocus={() => prefetch(w.at)} className={cn(ROW, "pl-4", id === current ? "bg-muted text-foreground" : "text-muted-foreground")}>
              {/* The business's own carries its name, which is right above it already. */}
              <span className="min-w-0 flex-1 truncate">{id === "main" ? "Main" : w.name}</span>
            </a>
          </li>
        );
      })}
      <li>
        <a href={all} aria-current={window.location.hash === all ? "page" : undefined} className={cn(ROW, "pl-4 text-muted-foreground")}>All of it</a>
      </li>
      <li>
        <a href={hashOf(addressOf(space, "workspace", "new"))} className={cn(ROW, "pl-4 text-muted-foreground")}>
          <Plus className="size-3.5" aria-hidden="true" />
          New workspace
        </a>
      </li>
    </ul>
  );
}
