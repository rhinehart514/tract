import type { NamedCard } from "@core/cards.ts";

// One named value: its name small, what it says now large. Editing in place and the ripple come later.
export function NamedFace({ card }: { card: NamedCard }) {
  return (
    <span className="block px-3.5 py-3">
      <span className="block text-[11px] text-muted-foreground">
        {card.label}
        {card.usedBy.length > 0 && ` · in ${card.usedBy.length} ${card.usedBy.length === 1 ? "piece" : "pieces"} of copy`}
      </span>
      <span className="mt-1 block text-[15px] leading-snug font-medium text-foreground">{card.reads || "Not said yet"}</span>
    </span>
  );
}
