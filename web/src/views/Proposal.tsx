// An agent's proposal on the map itself: one strip that says what it is and
// settles it in one click, and a card for each change you select.

import { ArrowLeft, ArrowRight, Bot, Check, ChevronRight, GitCompare, X } from "lucide-react";
import type { Ghost } from "@core/architecture.ts";
import type { ArchNode, Architecture } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import type { Proposal } from "@/hooks/useProposal";
import { kindLine, NodeGlyph } from "@/lib/arch";

const count = (p: Proposal) => {
  const v = Object.values(p.ghosts);
  const n = (g: Ghost) => v.filter((x) => x === g).length;
  const links = p.ghostEdges.size;
  return [n("new") && `${n("new")} new`, n("changed") && `${n("changed")} changed`, n("removed") && `${n("removed")} removed`, links && `${links} link${links === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
};

export function ProposalStrip({ p, error, onKeepAll, onDiscard, onCompare, onStep }: { p: Proposal; error: string | null; onKeepAll: () => void; onDiscard: () => void; onCompare: () => void; onStep: () => void }) {
  const summary = count(p);
  return (
    <div className="pointer-events-auto flex max-w-full min-w-0 items-center gap-1 rounded-full bg-surface py-1 pr-1 pl-1.5 shadow-float ring-1 ring-primary/40" role="region" aria-label="Agent proposal" title={p.branch.description}>
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
        <Bot className="size-3.5" />
      </span>
      <span className="min-w-0 truncate px-1.5 text-sm">
        <span className="font-medium text-foreground">{p.branch.createdBy}</span> <span className="text-muted-foreground">{error ?? (summary || "nothing left to review")}</span>
      </span>
      {p.count > 1 && (
        <Button size="sm" variant="ghost" className="h-7 px-2" onClick={onStep} aria-label="Next proposal">
          <span className="font-mono text-xs tabular-nums">
            {p.index + 1}/{p.count}
          </span>
          <ChevronRight />
        </Button>
      )}
      <Button size="sm" variant="ghost" className="h-7 px-2.5 max-sm:hidden lg:max-2xl:hidden" onClick={onCompare}>
        <GitCompare /> Compare
      </Button>
      <Button size="sm" variant="ghost" className="h-7 px-2.5" onClick={onDiscard}>
        {summary ? "Discard" : "Close"}
      </Button>
      {summary && (
        <Button size="sm" className="h-7 px-3" onClick={onKeepAll}>
          <Check /> Keep all
        </Button>
      )}
    </div>
  );
}

// What the agent said, for the properties rail when nothing is selected.
export function ProposalNote({ p }: { p: Proposal }) {
  return (
    <div className="mx-4 mt-4 rounded-xl bg-primary/10 p-3 text-sm">
      <p className="font-medium text-primary">{p.branch.createdBy} proposes</p>
      {p.branch.description && <p className="mt-1 max-w-[65ch] text-foreground">{p.branch.description}</p>}
      <p className="mt-2 text-muted-foreground">Select a dashed change to keep or skip it, or keep all at the top.</p>
    </div>
  );
}

export function GhostCard({ node, ghost, p, prod, onKeep, onSkip, onSelect }: { node: ArchNode; ghost: Ghost; p: Proposal; prod: Architecture; onKeep: () => void; onSkip: () => void; onSelect: (ids: string[]) => void }) {
  const theirs = p.next.nodes.find((n) => n.id === node.id);
  const mine = prod.nodes.find((n) => n.id === node.id);
  const src = ghost === "removed" ? prod : p.next;
  const label = (id: string) => src.nodes.find((n) => n.id === id)?.label ?? id;
  const from = src.edges.filter((e) => e.to === node.id);
  const to = src.edges.filter((e) => e.from === node.id);
  const changes =
    ghost === "changed" && theirs && mine
      ? (["label", "status", "surface", "url", "audience", "perception", "agentReadable"] as const).filter((f) => JSON.stringify(theirs[f] ?? null) !== JSON.stringify(mine[f] ?? null))
      : [];
  const shown = theirs ?? node;
  return (
    <div className="space-y-5 p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
          <NodeGlyph node={shown} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-primary">
            {ghost === "new" ? `${p.branch.createdBy} proposes adding` : ghost === "removed" ? `${p.branch.createdBy} proposes removing` : `${p.branch.createdBy} proposes changing`}
          </p>
          <p className="mt-0.5 text-base font-medium text-foreground">{shown.label}</p>
          <p className="text-sm text-muted-foreground">{kindLine(shown)}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={() => onSelect([])}>
          <X />
        </Button>
      </div>

      {shown.perception && ghost !== "changed" && <p className="max-w-[65ch] rounded-xl bg-muted px-3 py-2.5 text-sm text-foreground">“{shown.perception}”</p>}

      {changes.length > 0 && (
        <dl className="divide-y divide-border rounded-xl bg-surface text-sm ring-1 ring-border">
          {changes.map((f) => (
            <div key={f} className="space-y-0.5 px-3 py-2">
              <dt className="text-muted-foreground">{f === "agentReadable" ? "Agents can use" : f}</dt>
              <dd className="text-muted-foreground line-through">{String(mine?.[f] ?? "–")}</dd>
              <dd className="text-foreground">{String(theirs?.[f] ?? "–")}</dd>
            </div>
          ))}
        </dl>
      )}

      {(from.length > 0 || to.length > 0) && (
        <ul className="space-y-1 text-sm">
          {from.map((e) => (
            <li key={`f-${e.from}`} className="flex items-center gap-2 text-muted-foreground">
              <ArrowLeft className="size-3.5" /> <span className="truncate text-foreground">{label(e.from)}</span>
              {e.label && <span className="truncate">· {e.label}</span>}
            </li>
          ))}
          {to.map((e) => (
            <li key={`t-${e.to}`} className="flex items-center gap-2 text-muted-foreground">
              <ArrowRight className="size-3.5" /> <span className="truncate text-foreground">{label(e.to)}</span>
              {e.label && <span className="truncate">· {e.label}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <Button className="flex-1" onClick={onKeep}>
          <Check /> {ghost === "removed" ? "Remove it" : "Keep"}
        </Button>
        <Button className="flex-1" variant="outline" onClick={onSkip}>
          {ghost === "removed" ? "Keep it" : "Skip"}
        </Button>
      </div>
    </div>
  );
}
