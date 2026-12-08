// The panels around the canvas, after pen.dev: the Inbox, and the board's layers, cards grouped by the
// frame they sit in.

import { CircleDot, CircleHelp, FileText, Frame, GitBranch, GitPullRequest, Hash, Lightbulb, MessageSquareQuote, PenLine, Rocket, Settings2, TriangleAlert, Users } from "lucide-react";
import { frameOf } from "@core/cards.ts";
import type { ArchNode, Architecture, Bet, GateItem, GateKind } from "@core/types.ts";
import { cn } from "@/lib/utils";
import { shortOf } from "../Gate";

const ROW = "flex h-7 w-full items-center gap-2 rounded-item px-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-selection";

function Heading({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between pr-1 pl-2">
      <h2 className="text-xs font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

export const GATE_ICON: Record<GateKind, typeof CircleDot> = { call: CircleDot, bet: PenLine, count: Hash, copy: FileText, fact: CircleHelp, alert: TriangleAlert, ship: Rocket, asked: Users, find: MessageSquareQuote, proposal: GitPullRequest, change: GitBranch, advice: Lightbulb, setup: Settings2 };

// What waits on you, each in a few words, pointing at what it's about. Opening one shows it in the right panel.
export function InboxList({ items, bet, open, onOpen }: { items: GateItem[]; bet: Bet | null; open: string | null; onOpen: (item: GateItem) => void }) {
  return (
    <section aria-label="Inbox" className="px-2 pt-2 pb-3">
      <Heading>{`Inbox${items.length ? ` · ${items.length}` : ""}`}</Heading>
      {items.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">Nothing waits on you.</p>
      ) : (
        <ul className="space-y-px">
          {items.map((t) => {
            const Icon = GATE_ICON[t.kind];
            const on = open === t.id;
            return (
              <li key={t.id}>
                <button type="button" aria-pressed={on} onClick={() => onOpen(t)} className={cn("flex w-full items-start gap-2.5 rounded-[10px] px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection", on ? "bg-selection/10" : "hover:bg-muted/60")}>
                  <Icon className={cn("mt-0.5 size-3.5 shrink-0", t.kind === "alert" || (t.kind === "fact" && !/^Is this true/.test(t.title)) ? "text-destructive" : t.kind === "call" || t.kind === "fact" ? "text-warning" : "text-muted-foreground")} aria-hidden="true" />
                  {/* A few words a row; the full wording and its detail open in the panel. */}
                  <span className="min-w-0 flex-1 truncate text-[12.5px] leading-snug text-foreground">{shortOf(t, bet)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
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
