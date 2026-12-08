// What a check found, pinned to the card it's about (docs/explorations/visual-canvas.md, opt-in reality
// check): a dot and a count in the card's corner, and on hover what each flag says, what it rests on,
// and "Not a problem". The page decides which flags show (FlagsProvider): in Think, only what a check run
// in this session found; in Run, every open flag.

import type { Flag } from "@core/cards.ts";
import type { Workspace } from "@core/types.ts";
import { createContext, useContext, type ReactNode } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface FlagsView {
  // Whether this flag shows on its card now.
  visible: (f: Flag) => boolean;
  // The person says it isn't a problem; without it the row has no action (the gallery).
  onClear?: (f: Flag) => void;
}

const FlagsContext = createContext<FlagsView>({ visible: () => false });
export const FlagsProvider = ({ value, children }: { value: FlagsView; children: ReactNode }) => <FlagsContext.Provider value={value}>{children}</FlagsContext.Provider>;

const RANK: Record<Flag["level"], number> = { fail: 0, warn: 1, info: 2 };
const DOT: Record<Flag["level"], string> = { fail: "bg-destructive", warn: "bg-warning", info: "bg-muted-foreground/50" };
// The plain word for each check, for the row's quiet line.
export const CHECK_WORD: Record<Flag["check"], string> = { proof: "Proof", drift: "Drift", price: "Price", coherence: "Says it two ways", limit: "Too long", hygiene: "Craft", trail: "No trail" };

const worst = (flags: Flag[]): Flag["level"] => flags.reduce<Flag["level"]>((w, f) => (RANK[f.level] < RANK[w] ? f.level : w), "info");
const whoFiled = (by: string) => (by === "check" ? "Check" : by);

// The flags a card shows now, worst first.
export const useCardFlags = (card: string, ws: Pick<Workspace, "cards">): Flag[] => {
  const view = useContext(FlagsContext);
  return (ws.cards?.find((c) => c.id === card)?.flags ?? []).filter(view.visible).sort((a, b) => RANK[a.level] - RANK[b.level] || a.id - b.id);
};

export function FlagList({ flags, onClear }: { flags: Flag[]; onClear?: (f: Flag) => void }) {
  return (
    <ul className="divide-y divide-border">
      {flags.map((f) => (
        <li key={f.id} className="flex gap-2.5 px-4 py-2.5">
          <span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", DOT[f.level])} />
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-[13px] leading-snug text-foreground">{f.says}</span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {CHECK_WORD[f.check]} · {whoFiled(f.by)} · rests on {f.cites.join(", ")}
            </span>
          </span>
          {onClear && (
            <button type="button" onClick={() => onClear(f)} className="h-6 shrink-0 self-start rounded-full px-2 text-[12px] text-muted-foreground ring-1 ring-border outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
              Not a problem
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

// The badge in a card's lower right corner. Nothing when the card has no flag showing.
// `top`: in the top right corner instead, over a zoomed-out card's compact face, where the lower corner
// sits on its name.
export function FlagBadge({ card, ws, top = false }: { card: string; ws: Pick<Workspace, "cards">; top?: boolean }) {
  const view = useContext(FlagsContext);
  const flags = useCardFlags(card, ws);
  if (!flags.length) return null;
  const level = worst(flags);
  const label = `${flags.length === 1 ? "1 thing" : `${flags.length} things`} a check found: ${flags.map((f) => f.says).join(" ")}`;
  return (
    <Popover>
      <PopoverPrimitive.Trigger
        openOnHover
        delay={120}
        aria-label={label}
        data-flags={card}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        // Screen size at any zoom, like the board's other corner marks (--board-k is FreeCanvas's zoom). Zoomed
        // out, the board hides the card itself and draws this over its compact face instead (compactCorner).
        style={{ scale: "calc(1 / max(var(--board-k, 1), 0.5))" }}
        className={cn("absolute -right-2 z-raised flex h-5 in-[.opacity-0]:hidden", top ? "-top-2.5 origin-top-right" : "-bottom-2.5 origin-bottom-right", "items-center gap-1 rounded-full bg-background pr-1.5 pl-1.5 text-[11px] font-medium text-foreground tabular-nums shadow-card ring-1 ring-border outline-none hover:ring-foreground/30 focus-visible:ring-2 focus-visible:ring-selection")}
      >
        <span aria-hidden="true" className={cn("size-1.5 rounded-full", DOT[level])} />
        {flags.length}
      </PopoverPrimitive.Trigger>
      <PopoverContent title={flags.length === 1 ? "What the check found" : `What the checks found · ${flags.length}`} className="w-80 pb-1">
        <FlagList flags={flags} onClear={view.onClear} />
      </PopoverContent>
    </Popover>
  );
}
