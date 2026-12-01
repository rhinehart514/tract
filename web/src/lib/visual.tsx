// The visual vocabulary for signals and moves: one icon per kind and channel,
// a monogram per entity, and a ring for strength. Icons carry meaning, never decoration.

import {
  AtSign,
  CalendarDays,
  FileText,
  PanelTop,
  FolderGit2,
  Inbox,
  LayoutList,
  Megaphone,
  MessageSquare,
  NotebookPen,
  Search,
  TrendingUp,
  User,
  Wrench,
} from "lucide-react";
import type { ChannelId, Entity, Signal, SignalKind } from "@core/types.ts";
import { cn } from "./utils";

// The mark for where a signal came from: GitHub repos get their own, everything else its kind.
export function SourceGlyph({ signal, className }: { signal: Signal; className?: string }) {
  if (signal.sourceName === "GitHub") return <FolderGit2 className={className} aria-hidden="true" />;
  return <KindGlyph kind={signal.kind} className={className} />;
}

export function KindGlyph({ kind, className }: { kind: SignalKind; className?: string }) {
  const props = { className, "aria-hidden": true } as const;
  switch (kind) {
    case "person":
      return <User {...props} />;
    case "inbound":
      return <Inbox {...props} />;
    case "product":
    case "market":
      return <TrendingUp {...props} />;
    case "search":
      return <Search {...props} />;
    case "community":
      return <MessageSquare {...props} />;
    case "calendar":
      return <CalendarDays {...props} />;
    case "surface":
      return <LayoutList {...props} />;
    case "tool":
      return <Wrench {...props} />;
  }
}

export function ChannelGlyph({ channel, className }: { channel: ChannelId; className?: string }) {
  const props = { className, "aria-hidden": true } as const;
  switch (channel) {
    case "email":
      return <AtSign {...props} />;
    case "post":
      return <Megaphone {...props} />;
    case "page":
      return <FileText {...props} />;
    case "listing":
      return <LayoutList {...props} />;
    case "hero":
      return <PanelTop {...props} />;
    case "note":
      return <NotebookPen {...props} />;
  }
}

const initials = (name: string): string => {
  const parts = name.replace(/[^\p{L}\p{N}\s_-]/gu, " ").split(/[\s_-]+/).filter(Boolean);
  const two = parts.length > 1 ? `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}` : (parts[0] ?? "?").slice(0, 2);
  return two.toUpperCase();
};

// A person is a circle with initials, a company a rounded square, anything else
// its kind's icon. Selected turns it into the accent.
export function Monogram({ entity, signal, selected, small, className }: { entity?: Entity; signal: Signal; selected?: boolean; small?: boolean; className?: string }) {
  const base = cn("grid size-7 shrink-0 place-items-center text-xs font-medium transition-colors duration-150", selected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground", className);
  if (entity && (entity.kind === "person" || entity.kind === "company")) {
    return <span className={cn(base, entity.kind === "person" ? "rounded-full" : "rounded-xl")}>{small ? initials(entity.name).slice(0, 1) : initials(entity.name)}</span>;
  }
  return (
    <span className={cn(base, "rounded-xl")}>
      <SourceGlyph signal={signal} className="size-3.5" />
    </span>
  );
}

export function StrengthRing({ value, size = 20 }: { value: number; size?: number }) {
  const r = size / 2 - 2.5;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Strength ${value}`} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={2.5} className="stroke-muted" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeDasharray={`${(c * value) / 100} ${c}`}
        className={value >= 70 ? "stroke-primary" : value >= 40 ? "stroke-foreground" : "stroke-muted-foreground"}
      />
    </svg>
  );
}

// One short fact that tells you what kind of thing this is at a glance.
export const factOf = (s: Signal): { text: string; tone: "warning" | "success" | "outline" } | null => {
  if (s.kind === "surface") return /^not listed/i.test(s.title) ? { text: "Not listed", tone: "warning" } : { text: "Listed", tone: "success" };
  const stars = /(\d+) stars/.exec(s.whyNow);
  if (stars) return { text: `★ ${stars[1]}`, tone: "outline" };
  if (s.kind === "search") return { text: "Missing from answer", tone: "warning" };
  if (s.kind === "calendar") return { text: new Date(s.observedAt.replace(" ", "T")).toLocaleDateString(undefined, { month: "short", day: "numeric" }), tone: "outline" };
  return null;
};

export const decode = (t: string): string => t.replace(/&#x2F;/g, "/").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
