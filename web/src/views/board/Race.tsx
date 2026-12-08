// A race on the board (docs/explorations/visual-canvas.md, Fork and race): arms of the same cards side
// by side in one frame, each arm's copy with its own ?ref=. The frame's head says each arm's letter
// over its column with its number, and the verdict in a few plain words. "Keep B" stays quiet until
// one arm leads, then it's the one solid button. Forking and keeping both undo from the toast.

import type { BoardCard } from "@core/cards.ts";
import type { RaceView } from "@core/race.ts";
import type { ArchNode, BoardFrame } from "@core/types.ts";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type Arm = RaceView["arms"][number]["arm"];

const pct = (r: number | null): string => (r === null ? "–" : `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`);
const KIND_WORD: Record<string, string> = { visit: "visits", signup: "sign-ups", payment: "payments", reply: "replies", install: "installs", booking: "bookings", call: "calls", donation: "donations", listing: "listings", subscriber: "subscribers", other: "results" };

// What a race of these cards is called: the first card's name, or its copy's headline.
export const raceNameFor = (ids: string[], nodes: ArchNode[], cards: BoardCard[]): string => {
  const id = ids[0] ?? "";
  const lens = cards.find((c) => c.id === id);
  const said = lens?.kind === "copy" ? lens.shown.title || lens.title : (nodes.find((n) => n.id === id)?.label ?? "");
  const short = said.replace(/\s+/g, " ").trim().split(" ").slice(0, 4).join(" ");
  return short || "Race";
};

// Fork, keep and undo, each a person's edit with Undo in its toast.
// `onStep`: a fork or keep landed, with its step and what it said. The page puts it on its own undo
// stack, so ⌘Z and the toast's Undo take it back like any edit; without it, the toast undoes it here.
export function useRaces(product: string, onReload: () => void, onError: (m: string) => void, onStep?: (step: string, said: string) => () => void) {
  const [busy, setBusy] = useState(false);
  const undo = (step: string) =>
    void api.undoRace(product, step).then(
      (r) => (onReload(), toast.show(r.said)),
      (e: Error) => onError(e.message),
    );
  const landed = (r: { step: string; said: string }) => {
    onReload();
    toast.show(r.said, { label: "Undo", run: onStep ? onStep(r.step, r.said) : () => undo(r.step) });
  };
  const fork = (ids: string[], name: string) => {
    if (!ids.length || busy) return;
    setBusy(true);
    api
      .forkCards(product, ids, name)
      .then(
        landed,
        (e: Error) => onError(e.message),
      )
      .finally(() => setBusy(false));
  };
  const keep = (race: string, arm: Arm) => {
    if (busy) return;
    setBusy(true);
    api
      .keepArm(product, race, arm)
      .then(
        landed,
        (e: Error) => onError(e.message),
      )
      .finally(() => setBusy(false));
  };
  return { fork, keep, undo, busy };
}

// The head of a race frame: each arm's letter and number over its column, inside the frame's top band;
// the verdict and Keep beside the frame's name. `scale` keeps the words at screen size at any zoom.
// The verdict in a word or two, when the frame is too narrow on screen for the whole sentence.
const shortVerdict = (r: RaceView): string => (r.verdict.says === "leads" ? `${r.verdict.leader} leads` : r.verdict.says === "close" ? "Close" : "Too few visits");
// Roughly how wide the frame's name draws above it (12px type), so the verdict never runs into it.
const NAME_PX = 6.6;
// Keep, whole: the solid button or the menu with its chevron.
const KEEP_PX = 64;

export function RaceHead({ race, frame, onKeep, busy = false, scale = 1 }: { race: RaceView; frame: BoardFrame; onKeep: (arm: Arm) => void; busy?: boolean; scale?: number }) {
  const leader = race.verdict.says === "leads" ? race.verdict.leader : null;
  // The room beside the frame's name, in screen px: the verdict takes what's left after Keep, shortening
  // to a word or two before it would cut, so Keep always shows whole at any arm count and zoom.
  const room = Math.max(0, frame.size[0] / scale - frame.label.length * NAME_PX - 24);
  const says = room - KEEP_PX >= race.says.length * 6.2 ? race.says : shortVerdict(race);
  const success = race.success.map((k) => KIND_WORD[k] ?? k).join(" or ");
  const trials = KIND_WORD[race.trial] ?? race.trial;
  return (
    <div role="group" aria-label={`Race ${race.name}: ${race.says}`} className="pointer-events-none absolute inset-0">
      {race.arms.map((a, i) => {
        // Each arm's words stay over its own column: up to the next arm, or the frame's right edge.
        const end = (race.arms[i + 1]?.x[0] ?? frame.at[0] + frame.size[0]) - 12;
        return (
        <div
          key={a.arm}
          data-arm={a.arm}
          className="absolute top-4 flex origin-top-left items-center gap-2 overflow-hidden whitespace-nowrap"
          style={{ left: a.x[0] - frame.at[0], transform: `scale(${scale})`, maxWidth: `${Math.max(32, end - a.x[0]) / scale}px` }}
        >
          <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[13px] font-medium", a.arm === leader ? "bg-foreground text-background" : "bg-background text-foreground shadow-card")}>{a.arm}</span>
          {a.of > 0 ? (
            <>
              <span className="shrink-0 text-[15px] font-medium text-foreground tabular-nums">{pct(a.rate)}</span>
              <span className="truncate text-[12px] text-muted-foreground tabular-nums">
                {a.n} {success} of {a.of} {trials}
              </span>
            </>
          ) : (
            <span className="truncate text-[12px] text-muted-foreground">No {trials} yet</span>
          )}
        </div>
        );
      })}
      <div className="pointer-events-auto absolute right-0 bottom-full mb-1 flex origin-bottom-right items-center justify-end gap-1.5" style={{ transform: `scale(${scale})`, maxWidth: Math.max(KEEP_PX + 56, room) }}>
        <span className={cn("min-w-0 truncate text-xs whitespace-nowrap tabular-nums", leader ? "font-medium text-foreground" : "text-muted-foreground")}>{says}</span>
        {leader ? (
          <button
            type="button"
            disabled={busy}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onKeep(leader);
            }}
            className="h-6 shrink-0 rounded-[7px] bg-foreground px-2 text-xs font-medium whitespace-nowrap text-background outline-none hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45"
          >
            Keep {leader}
          </button>
        ) : (
          <Menu>
            <MenuTrigger
              disabled={busy}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={`Keep one arm of ${race.name}`}
              className="flex h-6 shrink-0 items-center gap-0.5 rounded-[7px] px-1.5 text-xs whitespace-nowrap text-muted-foreground ring-1 ring-border outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection"
            >
              Keep
              <ChevronDown className="size-3" aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              {race.arms.map((a) => (
                <MenuItem key={a.arm} onClick={() => onKeep(a.arm)}>
                  Keep {a.arm}, drop the rest
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        )}
      </div>
    </div>
  );
}
