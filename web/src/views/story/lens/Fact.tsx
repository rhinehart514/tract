import type { FactCard } from "@core/cards.ts";

const STATUS: Record<FactCard["status"], string> = { verified: "Backed", stale: "Code changed", removed: "Proof gone", unverified: "Not checked yet" };

// A fact and the line of code behind it, as it reads now.
export function FactFace({ card }: { card: FactCard }) {
  return (
    <span className="block px-3.5 py-3">
      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={card.status === "verified" ? "size-1.5 rounded-full bg-success" : "size-1.5 rounded-full bg-warning"} aria-hidden="true" />
        {STATUS[card.status]}
      </span>
      <span className="mt-1 block text-[13px] leading-snug text-foreground">{card.text}</span>
      {card.excerpt && <span className="mt-1.5 line-clamp-2 block font-mono text-[11px] text-muted-foreground">{card.excerpt}</span>}
    </span>
  );
}
