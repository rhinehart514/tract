import type { Card } from "@core/types.ts";
import { Badge } from "@/components/ui/badge";
import { ago } from "@/lib/api";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<Card["kind"], string> = { signal: "Signal", surface: "Surface", gap: "Gap", tool: "Tool", reply: "Reply" };

// One row per card: kind, title, and at most two meta items (source and age).
export function CardRow({
  card,
  selected,
  stale,
  showProduct,
  onSelect,
}: {
  card: Card;
  selected: boolean;
  stale: boolean;
  showProduct: boolean;
  onSelect: () => void;
}) {
  // Fit counts double: a perfect buyer next week beats a weak one today.
  const score = Math.round((card.fit * 2 + card.urgency) / 3);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "group flex w-full min-w-0 items-start gap-3 border-l-2 border-transparent px-4 py-3 text-left transition-colors duration-150 outline-none hover:bg-muted/60 focus-visible:bg-muted",
        selected && "border-l-primary bg-muted",
      )}
    >
      <span
        className={cn(
          "mt-0.5 w-8 shrink-0 font-mono text-sm tabular-nums",
          score >= 70 ? "text-primary" : score >= 50 ? "text-foreground" : "text-muted-foreground",
        )}
        aria-label={`Score ${score}`}
      >
        {score}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-foreground">{card.title}</span>
        <span className="mt-1 flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <Badge variant={card.kind === "signal" ? "outline" : "accent"}>{KIND_LABEL[card.kind]}</Badge>
          <span className="truncate">{showProduct ? `${card.product} · ${card.sourceName}` : card.sourceName}</span>
          <span className="shrink-0 font-mono tabular-nums">{ago(card.createdAt)}</span>
          {stale && (
            <span className="shrink-0 text-warning" title="Built from an older gtm/ version">
              stale
            </span>
          )}
        </span>
      </span>
    </button>
  );
}
