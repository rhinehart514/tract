// The visual vocabulary of the distribution architecture: plain names for kinds
// and surface types, one glyph each, and the status mark. Icons carry meaning only.

import { ArrowDownRight, ArrowUpRight, Bot, Building2, Compass, Flag, Globe, Handshake, Layers, Megaphone, Mic, Puzzle, Repeat, Sparkles, Swords, Target, Users, Wand2 } from "lucide-react";
import type { ArchNode, NodeKind, NodeStatus, Reading, SurfaceType } from "@core/types.ts";
import { cn } from "@/lib/utils";

export const KIND_LABEL: Record<NodeKind, string> = {
  audience: "Who",
  intent: "Need",
  surface: "Surface",
  value: "Promise",
  conversion: "Sign-up",
  loop: "Loop",
  partner: "Partner",
  competitor: "Rival",
};

export const SURFACE_LABEL: Record<SurfaceType, string> = {
  owned: "Your site",
  programmatic: "Pages at scale",
  external: "Someone else's site",
  machine: "For agents",
  embedded: "Inside the product",
  generated: "Made per person",
  human: "People",
  emergent: "Word of mouth",
};

export const STATUS_LABEL: Record<NodeStatus, string> = { live: "Live", building: "Building", idea: "Idea" };

export function NodeGlyph({ node, className }: { node: Pick<ArchNode, "kind" | "surface">; className?: string }) {
  const c = cn("size-3.5", className);
  if (node.kind === "surface") {
    switch (node.surface) {
      case "owned":
        return <Globe className={c} aria-hidden="true" />;
      case "programmatic":
        return <Layers className={c} aria-hidden="true" />;
      case "external":
        return <Building2 className={c} aria-hidden="true" />;
      case "machine":
        return <Bot className={c} aria-hidden="true" />;
      case "embedded":
        return <Puzzle className={c} aria-hidden="true" />;
      case "generated":
        return <Wand2 className={c} aria-hidden="true" />;
      case "human":
        return <Mic className={c} aria-hidden="true" />;
      default:
        return <Megaphone className={c} aria-hidden="true" />;
    }
  }
  switch (node.kind) {
    case "audience":
      return <Users className={c} aria-hidden="true" />;
    case "intent":
      return <Compass className={c} aria-hidden="true" />;
    case "value":
      return <Sparkles className={c} aria-hidden="true" />;
    case "conversion":
      return <Target className={c} aria-hidden="true" />;
    case "loop":
      return <Repeat className={c} aria-hidden="true" />;
    case "partner":
      return <Handshake className={c} aria-hidden="true" />;
    case "competitor":
      return <Swords className={c} aria-hidden="true" />;
    default:
      return <Flag className={c} aria-hidden="true" />;
  }
}

// Live is a filled dot, building a half ring, idea an empty ring.
export function StatusMark({ status, className }: { status: NodeStatus; className?: string }) {
  return (
    <span
      role="img"
      aria-label={STATUS_LABEL[status]}
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        status === "live" && "bg-success",
        status === "building" && "bg-warning/30 ring-1 ring-warning",
        status === "idea" && "ring-1 ring-muted-foreground",
        className,
      )}
    />
  );
}

export const kindLine = (n: ArchNode): string => (n.kind === "surface" && n.surface ? SURFACE_LABEL[n.surface] : KIND_LABEL[n.kind]);


// A connected tool's number, short: 1,204 or 12.4k.
export const amount = (v: number): string => new Intl.NumberFormat("en", { notation: Math.abs(v) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);

// Which way a number moved since the reading before. Neutral: up isn't always good.
export function Trend({ r, className }: { r: Reading; className?: string }) {
  if (r.before === null || r.before === r.value) return null;
  const Icon = r.value > r.before ? ArrowUpRight : ArrowDownRight;
  const pct = r.before === 0 ? null : Math.round(((r.value - r.before) / Math.abs(r.before)) * 100);
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-mono text-muted-foreground tabular-nums", className)} title={`Was ${amount(r.before)}`}>
      <Icon className="size-3" aria-hidden="true" />
      {pct === null ? amount(r.value - r.before) : `${Math.abs(pct)}%`}
    </span>
  );
}
