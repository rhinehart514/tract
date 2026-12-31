// What's on record under a place: each kind there is, by the name the environment gives it, and what's
// in it. Ideas and anything else that says the same things about itself can stand side by side.

import { useState } from "react";
import type { Address, Group, Thing } from "@protocol/types.ts";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useList } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { StateSays } from "@/now/Tone";
import { hashOf } from "@/now/where";
import { act } from "../acts/open.ts";
import { comparable, Compare } from "./Compare.tsx";

const FIRST = 6;
// Read with the screen they're on, so not listed again under it.
const OVER = new Set(["waiting", "kind", "act"]);

export function Records({ at, groups, tick, open = [] }: { at: Address; groups: Group[]; tick: number; open?: string[] }) {
  const shown = groups.filter((g) => g.total > 0 && !OVER.has(g.kind));
  if (!shown.length) return null;
  return (
    <div className="divide-y divide-border border-y border-border">
      {shown.map((g) => <Kind key={g.kind} at={at} group={g} tick={tick} first={open.includes(g.kind)} />)}
    </div>
  );
}

function Kind({ at, group, tick, first }: { at: Address; group: Group; tick: number; first: boolean }) {
  const [open, setOpen] = useState(first);
  const [pages, setPages] = useState(0);
  const [side, setSide] = useState(false);
  // Side by side needs each one whole, with what can be done with it: that's a read of the kind.
  const { list, error } = useList(at, group.kind, side ? Math.max(pages, 1) : pages, tick);
  const things: Thing[] = list?.things ?? group.things;
  const some = pages ? things : things.slice(0, FIRST);
  const can = comparable(things);
  return (
    <section aria-label={group.label}>
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-baseline gap-2 rounded-item py-2 text-left text-sm outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">
          <span className="font-medium">{group.label}</span>
          <span className="text-muted-foreground tabular-nums">{group.total}</span>
        </button>
      </h2>
      {open && (
        <div className="pb-3">
          {can && <SegmentedControl label={`How ${group.label.toLowerCase()} are shown`} value={side ? "side" : "list"} onValueChange={(v) => setSide(v === "side")} options={[{ value: "list", label: "List" }, { value: "side", label: "Side by side" }]} className="mb-2" />}
          {side && can ? (
            <Compare things={things} label={group.label} onAct={(t, c) => act(t.at, c)} onLeave={() => undefined} />
          ) : (
            <ul aria-label={group.label}>
              {some.map((t) => (
                <li key={t.at} data-at={t.at} className="py-1.5 text-sm">
                  <a href={hashOf(t.at)} className="rounded-item font-medium wrap-anywhere outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">{t.name}</a>
                  <StateSays state={t.state} says={t.says} name={t.name} day={t.day} className={cn("line-clamp-2 wrap-anywhere")} />
                </li>
              ))}
            </ul>
          )}
          {!side && group.total > some.length && (
            <button type="button" onClick={() => setPages(pages + 1)} className="rounded-item text-sm underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2">
              {group.total - some.length} more
            </button>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        </div>
      )}
    </section>
  );
}
