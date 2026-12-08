import type { CopyCard } from "@core/cards.ts";
import { FRAME_SPECS } from "@core/distribution.ts";
import { cn } from "@/lib/utils";

// Copy drawn in the place it's read. The full frames (hero fold, inbox row, post) grow here.
export function CopyFace({ card }: { card: CopyCard }) {
  const over = card.fit.cut.filter((c) => c.over);
  return (
    <span className="block px-3.5 py-3">
      <span className="block text-[11px] text-muted-foreground">{FRAME_SPECS[card.frame].label}</span>
      {card.shown.title && <span className="mt-1 block text-[15px] leading-snug font-medium text-foreground">{card.shown.title}</span>}
      <span className="mt-1 line-clamp-4 block text-[13px] leading-snug whitespace-pre-wrap text-foreground/80">{card.shown.body}</span>
      {over.length > 0 && <span className={cn("mt-2 block text-[11px] text-warning")}>{over.map((c) => `${c.n}/${c.max} ${c.unit}`).join(" · ")}</span>}
    </span>
  );
}
