// A card, opened: a large window over the board, which stays dimmed behind it. The thing itself
// fills the left (the live page, the list, their words); a narrow column on the right holds what
// waits on you, the number, and Claude. The top bar is where it sits: the cards that lead into it
// on the left, the ones it leads to on the right. The arrow keys walk along those links without
// closing, so a buyer's route to paying reads one card at a time.

import { Dialog } from "@base-ui/react/dialog";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useRef } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { AREA_BG } from "./StoryCard";
import type { FlowCard } from "./CardPanel";

const typing = (t: EventTarget | null) => t instanceof HTMLElement && Boolean(t.closest("input, textarea, select, [contenteditable='true']"));

export function CardWindow({
  open,
  title,
  kind,
  flow,
  onWalk,
  onClose,
  children,
}: {
  open: boolean;
  // The card's name: the window's name for screen readers (its face shows it, editable, below).
  title: string;
  // What kind of thing it is, in a word ("Page", "Buyer"), over the window.
  kind: string;
  flow: { into: FlowCard[]; out: FlowCard[] };
  onWalk: (id: string) => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const back = flow.into[0];
  const ahead = flow.out[0];
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-overlay bg-foreground/15 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          ref={popup}
          // Focus starts on the window itself, so Enter does nothing and the arrows walk.
          initialFocus={popup}
          tabIndex={-1}
          data-card-window
          onKeyDown={(e) => {
            if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
            const to = e.key === "ArrowLeft" ? back : e.key === "ArrowRight" ? ahead : null;
            if (!to) return;
            e.preventDefault();
            onWalk(to.id);
          }}
          className="fixed top-1/2 left-1/2 z-sheet flex max-h-[min(780px,88vh)] w-[min(1160px,92vw)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[16px] bg-background shadow-float ring-1 ring-border outline-none transition-[opacity,scale] duration-200 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none"
        >
          <header className="grid h-11 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-border px-2">
            <Side cards={flow.into} dir="into" onWalk={onWalk} />
            <span className="text-xs text-muted-foreground">
              <Dialog.Title className="sr-only">{title}</Dialog.Title>
              {kind}
            </span>
            <div className="flex min-w-0 items-center justify-end gap-1">
              <Side cards={flow.out} dir="out" onWalk={onWalk} />
              <Tooltip label="Back to the board" keys="Esc">
                <Dialog.Close aria-label="Back to the board" className="grid size-8 shrink-0 place-items-center rounded-item text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
                  <X className="size-4" />
                </Dialog.Close>
              </Tooltip>
            </div>
          </header>
          <div className="min-h-0">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// The cards on one side: the first with its arrow key, the rest one click away.
function Side({ cards, dir, onWalk }: { cards: FlowCard[]; dir: "into" | "out"; onWalk: (id: string) => void }) {
  if (!cards.length) return <span className="px-2 text-xs text-muted-foreground/70">{dir === "into" ? "Nothing leads here" : "Leads nowhere yet"}</span>;
  const [first, ...rest] = cards;
  if (!first) return null;
  const Arrow = dir === "into" ? ArrowLeft : ArrowRight;
  return (
    <div className={cn("flex min-w-0 items-center gap-1", dir === "out" && "justify-end")}>
      <Tooltip label={dir === "into" ? "Comes from" : "Leads to"} keys={dir === "into" ? "←" : "→"}>
        <button type="button" onClick={() => onWalk(first.id)} className={cn("flex h-8 min-w-0 items-center gap-1.5 rounded-item px-2 text-xs text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection", dir === "out" && "flex-row-reverse")}>
          <Arrow className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className={cn("size-1.5 shrink-0 rounded-full", first.area ? AREA_BG[first.area] : "bg-border")} aria-hidden="true" />
          <span className="min-w-0 truncate">{first.label}</span>
          {first.share && <span className="shrink-0 font-medium text-selection tabular-nums">{first.share}</span>}
        </button>
      </Tooltip>
      {rest.slice(0, 2).map((c) => (
        <button key={c.id} type="button" onClick={() => onWalk(c.id)} className="hidden h-8 max-w-40 min-w-0 items-center gap-1.5 rounded-item px-2 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection xl:flex">
          <span className={cn("size-1.5 shrink-0 rounded-full", c.area ? AREA_BG[c.area] : "bg-border")} aria-hidden="true" />
          <span className="truncate">{c.label}</span>
        </button>
      ))}
      {rest.length > 2 && <span className="hidden shrink-0 text-xs text-muted-foreground xl:inline">+{rest.length - 2}</span>}
    </div>
  );
}
