import type { CopyCard } from "@core/cards.ts";
import { FRAME_SIZE } from "@core/cards.ts";
import { FRAME_SPECS } from "@core/distribution.ts";
import { cn } from "@/lib/utils";
import { FRAME_VIEW } from "./frames";
import { liveFor, useRipple } from "./ripple";

const STATE: Record<CopyCard["state"], string> = { draft: "Draft", suggested: "Claude's words to read", approved: "Approved", lapsed: "Approval lapsed", out: "Out" };
const DOT: Record<CopyCard["state"], string> = { draft: "bg-muted-foreground/40", suggested: "bg-claude", approved: "bg-success", lapsed: "bg-warning", out: "bg-success" };

// Copy drawn in the place it's read: the card is the frame (docs/explorations/visual-canvas.md). While a
// value it names is being typed, it reads the new words in the same frame of animation; while Claude
// proposes a value change, the change shows in its words, tracked, before anyone accepts it.
export function CopyFace({ card }: { card: CopyCard }) {
  const r = useRipple();
  const live = liveFor(r, card.asset, card.id);
  const Frame = FRAME_VIEW[card.frame];
  const shown = live?.source === "draft" ? live.copy.now : live?.source === "proposal" ? live.copy.now : card.shown;
  const was = live ? live.copy.was : null;
  const fit = live?.source === "draft" ? live.copy.fit : card.fit;
  const lapses = live?.copy.lapses && card.state === "approved";
  return (
    <span className="block p-2.5" style={{ width: FRAME_SIZE[card.frame][0] }} data-frame-id={card.frame}>
      <span className="mb-2 flex items-center gap-1.5 px-0.5 text-[11px] text-muted-foreground">
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", DOT[card.state])} />
        <span className="min-w-0 truncate">
          {FRAME_SPECS[card.frame].label} · {STATE[card.state]}
        </span>
      </span>
      <Frame shown={shown} was={live?.source === "draft" ? null : was} brand={r.brand || "Your product"} handle={r.handle || "@you"} fit={fit} />
      {lapses && (
        <span role="status" className="mt-1.5 block px-0.5 text-[11px] text-warning">
          Saving this takes its approval back until you read it again
        </span>
      )}
      {live?.source === "proposal" && (
        <span className="mt-1.5 block px-0.5 text-[11px] text-claude">
          Claude proposes this{live.copy.lapses ? ". Accepting it takes the approval back" : ""}
        </span>
      )}
      {card.state === "lapsed" && !live && <span className="mt-1.5 block px-0.5 text-[11px] text-warning">A value in it changed since you approved it. Read it again</span>}
    </span>
  );
}
