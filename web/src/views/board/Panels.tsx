// The board's layers, after pen.dev: cards grouped by the frame they sit in. What waits on you is the
// one list in views/Decisions.tsx.

import { Frame } from "lucide-react";
import { frameOf } from "@core/cards.ts";
import type { ArchNode, Architecture } from "@core/types.ts";
import { cn } from "@/lib/utils";

const ROW = "flex h-7 w-full items-center gap-2 rounded-item px-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-selection";

function Heading({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between pr-1 pl-2">
      <h2 className="text-xs font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

// The board's layers: each frame with the cards inside it, then the cards in no frame.
export function LayersList({ arch, nameOf, selected, onSelect }: { arch: Architecture; nameOf: (n: ArchNode) => string; selected: string[]; onSelect: (ids: string[]) => void }) {
  const frames = arch.frames ?? [];
  const groups = new Map<string | null, ArchNode[]>();
  for (const n of arch.nodes) {
    const f = n.at ? (frameOf({ frames }, n.at)?.id ?? null) : null;
    groups.set(f, [...(groups.get(f) ?? []), n]);
  }
  const row = (n: ArchNode, indent: boolean) => {
    const on = selected.includes(n.id);
    const name = nameOf(n);
    return (
      <li key={n.id}>
        <button type="button" aria-pressed={on} aria-label={`Layer: ${name}`} onClick={(e) => onSelect(e.shiftKey ? (on ? selected.filter((x) => x !== n.id) : [...selected, n.id]) : [n.id])} className={cn(ROW, indent && "pl-6", on ? "bg-selection/12 text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
          <span className="size-1.5 shrink-0 rounded-full bg-border" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
        </button>
      </li>
    );
  };
  const loose = groups.get(null) ?? [];
  return (
    <section aria-label="Layers" className="px-2 pt-2 pb-3">
      <Heading>Layers</Heading>
      {arch.nodes.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">Nothing on the board yet.</p>
      ) : (
        <ul className="space-y-px">
          {frames.map((f) => (
            <li key={f.id}>
              <span className={cn(ROW, "font-medium text-foreground")}>
                <Frame className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{f.label}</span>
              </span>
              <ul className="space-y-px">{(groups.get(f.id) ?? []).map((n) => row(n, true))}</ul>
            </li>
          ))}
          {loose.map((n) => row(n, false))}
        </ul>
      )}
    </section>
  );
}
