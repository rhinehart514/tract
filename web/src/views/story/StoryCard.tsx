// One card on the board, drawn as the thing it points at (docs/adr/0023): a value, a fact and its
// proof, copy in its real frame, a number. A comment is the only card with its own words: Claude's
// reads as Claude in the margin, a person's as a note on warm paper. A card Claude just added is
// dashed until you keep the change. The selected card gets the selection blue.

import type { ReactNode } from "react";
import type { BoardCard } from "@core/cards.ts";
import { isRefKind, type ArchNode, type Workspace } from "@core/types.ts";
import { LensFace, lensLabel } from "./lens";
import { FlagBadge } from "../board/Flags";
import { cn } from "@/lib/utils";

// A card on the board. `fresh`: Claude added or changed it in its last change.
export type Card = { node: ArchNode; fresh: "added" | "changed" | null };

const FACE = "block w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-selection";

function StoryFace({
  card,
  ws,
  selected,
  onOpen,
  onAct,
  onDismiss,
  foot,
}: {
  card: Card;
  ws: Pick<Workspace, "cards">;
  selected: boolean;
  onOpen: () => void;
  // A comment Claude left: do the one thing it offers, or clear it away.
  onAct?: () => void;
  onDismiss?: () => void;
  // Under a lens card's face, outside its button: the person's actions on it (a stale fact's, an empty number's Measure).
  foot?: (lens: BoardCard) => ReactNode;
}) {
  const { node: n, fresh } = card;
  const ring = cn(selected && "ring-2 ring-selection", fresh === "added" && !selected && "outline-1 -outline-offset-1 outline-dashed outline-muted-foreground/60");
  const wrap = (body: ReactNode, cls: string, label?: string, below?: ReactNode) => (
    <div id={`card-${n.id}`} className={cn("transition-shadow duration-150 ease-out", cls, ring)}>
      <button type="button" onClick={onOpen} aria-pressed={selected} aria-label={label} className={cn(FACE, "rounded-[inherit]")}>
        {body}
      </button>
      {below}
    </div>
  );

  // A comment Claude left, in the margin: its words, the one thing it offers to do, and a way to clear it.
  if (n.kind === "note" && n.by === "claude")
    return (
      <div id={`card-${n.id}`} role="group" aria-label={`Claude: ${n.label}`} className={cn("rounded-[14px_14px_14px_4px] bg-background px-3 py-2.5 shadow-card ring-1 ring-claude/30", ring)}>
        <button type="button" onClick={onOpen} aria-pressed={selected} className={cn(FACE, "text-[13px] leading-snug text-foreground")}>
          <span className="font-medium text-claude">Claude</span> · {n.label}
        </button>
        {(n.act || onDismiss) && (
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            {n.act && onAct && (
              <button type="button" onClick={onAct} className="rounded-md bg-foreground px-2 py-1 text-[12px] font-medium text-background hover:bg-foreground/85">
                {n.act}
              </button>
            )}
            {onDismiss && (
              <button type="button" onClick={onDismiss} className="rounded-md px-2 py-1 text-[12px] text-muted-foreground ring-1 ring-border hover:text-foreground">
                {n.act ? "Not now" : "Clear"}
              </button>
            )}
          </span>
        )}
      </div>
    );

  // A card that shows a kernel object: its face comes from the object (core/cards.ts).
  if (isRefKind(n.kind)) {
    const lens = ws.cards.find((c) => c.id === n.id);
    // A value card edits its words in place, so its face holds its own buttons and field, not one button.
    if (lens?.kind === "named")
      return (
        <div id={`card-${n.id}`} role="group" aria-label={lensLabel(lens)} className={cn("rounded-xl bg-background shadow-card transition-shadow duration-150 ease-out", ring)}>
          <LensFace card={lens} onOpen={onOpen} />
          {foot?.(lens)}
        </div>
      );
    if (lens) return wrap(<LensFace card={lens} />, "rounded-xl bg-background shadow-card", lensLabel(lens), foot?.(lens));
    // Just placed: the board has the pointer, and the words arrive with the next read.
    return wrap(<span className="block px-3.5 py-3 text-[13px] text-muted-foreground">Reading it…</span>, "rounded-xl bg-background shadow-card", "A card being placed");
  }

  // A person's comment: its words, on warm paper.
  return wrap(<span className="block min-h-20 px-3.5 py-3 text-sm whitespace-pre-wrap text-(--note-ink)">{n.label}</span>, "rounded-[4px_4px_4px_14px] bg-(--note) shadow-card", `Note: ${n.label}`);
}

// A card on the board, with what a check found pinned to its corner (views/board/Flags.tsx).
export function StoryCard(props: Parameters<typeof StoryFace>[0] & { ws: Workspace }) {
  return (
    <div className="relative">
      <StoryFace {...props} />
      <FlagBadge card={props.card.node.id} ws={props.ws} />
    </div>
  );
}
