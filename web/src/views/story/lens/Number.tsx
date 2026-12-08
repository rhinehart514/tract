import type { NumberCard } from "@core/cards.ts";
import { amount } from "@/lib/arch";

// One number beside what produced it. Nothing measuring it yet says so; never a sample.
export function NumberFace({ card }: { card: NumberCard }) {
  return (
    <span className="block px-3.5 py-3">
      <span className="block text-[11px] text-muted-foreground">{card.label}</span>
      {card.value === null ? (
        <span className="mt-1 block text-[13px] text-muted-foreground">Nothing measures it yet</span>
      ) : (
        <span className="mt-0.5 block text-2xl leading-tight font-medium tracking-tight text-foreground tabular-nums">{amount(card.value)}</span>
      )}
      {card.period && <span className="block text-[11px] text-muted-foreground">{card.period}</span>}
    </span>
  );
}
