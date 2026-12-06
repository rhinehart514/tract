// One card on the board, drawn as the thing it is: a person or company is a pill, a quote is a
// speech bubble, a page has its browser bar and screenshot, a number is the number. Which part
// of the go-to-market a card belongs to (its area) is one pastel dot, the only colour on the
// card. A card Claude just added is dashed, and one it changed says so, until you keep the
// change. The selected card gets the selection blue.

import { Building2, Handshake, Radio, Shield, User, Users } from "lucide-react";
import type { ReactNode } from "react";
import { unquote } from "@core/claimtext.ts";
import { AREA_LABEL, SHAPE_LABEL, areaOf, shapeOf } from "@core/shapes.ts";
import type { Area, ArchNode, Claim, Shape, Workspace } from "@core/types.ts";
import { Tooltip } from "@/components/ui/tooltip";
import { amount, Trend } from "@/lib/arch";
import { cn } from "@/lib/utils";
import { BUILD_WORDS, cardTag, sentence, signalOf } from "./plain";

// Claude added or changed this card in a change you haven't kept yet.
export type Fresh = "added" | "changed" | null;

// An area's pastel, as a background (tags and dots only).
export const AREA_BG: Record<Area, string> = {
  portfolio: "bg-(--area-portfolio)",
  intelligence: "bg-(--area-intelligence)",
  strategy: "bg-(--area-strategy)",
  distribution: "bg-(--area-distribution)",
  creative: "bg-(--area-creative)",
  revenue: "bg-(--area-revenue)",
  customer: "bg-(--area-customer)",
  experiments: "bg-(--area-experiments)",
  operations: "bg-(--area-operations)",
};

// A card's glyph when it has no picture: a group of people, a rival, a partner, a company, a place.
function Glyph({ node, className }: { node: ArchNode; className: string }) {
  const p = { className, "aria-hidden": true } as const;
  if (node.kind === "audience") return <Users {...p} />;
  if (node.kind === "competitor") return <Shield {...p} />;
  if (node.kind === "partner") return <Handshake {...p} />;
  if (/\b(inc|llc|co|company|franchise)\b/i.test(node.label)) return <Building2 {...p} />;
  return node.kind === "surface" ? <Radio {...p} /> : <User {...p} />;
}

function Picture({ node, className }: { node: ArchNode; className: string }) {
  return <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-muted-foreground", className)}>{node.image ? <img src={node.image} alt="" className="size-full object-cover" /> : <Glyph node={node} className="size-1/2" />}</span>;
}

function SignalLine({ node, ws, proofs }: { node: ArchNode; ws: Workspace; proofs: Claim[] }) {
  const s = signalOf(node, ws, proofs);
  // Only what has news earns a line on the card: a number, or something that needs you.
  if (!s || (s.kind === "text" && !s.warn)) return null;
  if (s.kind === "number")
    return (
      <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-foreground">
        <span className="tabular-nums">{amount(s.r.value)}</span>
        <span>{s.r.label.toLowerCase()}</span>
        <span className="text-muted-foreground">· {s.r.period}</span>
        <Trend r={s.r} className="text-xs" />
        {s.activity && <span className="basis-full text-muted-foreground">Your own activity, not visitors</span>}
      </span>
    );
  return (
    <span className="flex items-center gap-2 text-xs text-foreground">
      <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
      {s.text}
    </span>
  );
}

// The quiet line under a card: its area's dot and one short thing about it.
function Meta({ area, text, changed }: { area: Area | null; text: string; changed: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {area && (
        <Tooltip label={AREA_LABEL[area]}>
          <span role="img" className={cn("size-1.5 shrink-0 rounded-full", AREA_BG[area])} aria-label={AREA_LABEL[area]} />
        </Tooltip>
      )}
      <span className="min-w-0 truncate">{text}</span>
      {changed && <span className="ml-auto shrink-0 rounded-full px-1.5 ring-1 ring-border">Changed</span>}
    </span>
  );
}

// The number a metric card leads with, and the words after it.
const splitNumber = (label: string): [string, string] => {
  const m = /^([+-]?[$€£]?\d[\d,.]*\s*(?:k|m|%|\/\s*mo)?)\s*[·:-]?\s*(.*)$/i.exec(label.trim());
  return m ? [m[1] ?? label, m[2] ?? ""] : [label, ""];
};
const shortUrl = (url: string): string => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
const STAGE_AT: Record<ArchNode["status"], number> = { idea: 0, building: 1, live: 2 };

type Face = { n: ArchNode; ws: Workspace; meta: ReactNode; signal: ReactNode };
type Look = { body: (f: Face) => ReactNode; frame: string; label?: (n: ArchNode) => string };

const TITLE = "block text-sm font-medium text-foreground";
const PANEL = "rounded-[14px] bg-background shadow-card";

// Each shape: what goes on the face, and the frame around it.
const LOOKS: Record<Shape, Look> = {
  note: { frame: "rounded-[4px_4px_4px_14px] bg-(--note) shadow-card", label: (n) => `Note: ${n.label}`, body: ({ n }) => <span className="block min-h-20 px-3.5 py-3 text-sm whitespace-pre-wrap text-(--note-ink)">{n.label}</span> },
  entity: {
    frame: "rounded-[26px] bg-background shadow-card",
    body: ({ n, meta }) => (
      <span className="flex items-center gap-2.5 py-1.5 pr-4 pl-1.5">
        <Picture node={n} className="size-9" />
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="block text-sm leading-snug font-medium text-foreground">{n.label}</span>
          {meta}
        </span>
      </span>
    ),
  },
  quote: {
    frame: "rounded-[18px_18px_18px_5px] bg-background shadow-card",
    body: ({ n, meta, signal }) => (
      <span className="block space-y-1.5 px-4 py-3">
        <span className="block text-[15px] leading-snug text-foreground">“{unquote(n.label)}”</span>
        {meta}
        {signal}
      </span>
    ),
  },
  page: {
    frame: "overflow-hidden rounded-xl bg-background shadow-card",
    body: ({ n, ws, meta, signal }) => {
      const img = n.image ?? (n.url ? ws.previews.find((p) => p.url === n.url)?.image : null);
      return (
        <span className="block">
          {n.url && (
            <span aria-hidden="true" className="flex h-7 items-center gap-1 px-2.5">
              <span className="size-1.5 rounded-full bg-border" />
              <span className="size-1.5 rounded-full bg-border" />
              <span className="ml-1.5 min-w-0 truncate font-mono text-[10px] text-muted-foreground">{shortUrl(n.url)}</span>
            </span>
          )}
          {img && <img src={img} alt="" className="block h-28 w-full object-cover" />}
          <span className="block space-y-1 p-3">
            <span className={TITLE}>{n.label}</span>
            {meta}
            {signal}
          </span>
        </span>
      );
    },
  },
  metric: {
    frame: PANEL,
    body: ({ n, meta, signal }) => (
      <span className="block space-y-1.5 px-4 py-3.5">
        <span className="block text-[34px] leading-none font-medium tracking-[-0.04em] text-foreground tabular-nums">{splitNumber(n.label)[0]}</span>
        {meta}
        {signal}
      </span>
    ),
  },
  bet: {
    frame: PANEL,
    body: ({ n, meta }) => (
      <span className="block space-y-2.5 p-3.5">
        <span className={TITLE}>
          {n.label}
          <span className="sr-only">, bet, {BUILD_WORDS[n.status]}</span>
        </span>
        <span className="block h-[3px] rounded-full bg-muted" aria-hidden="true">
          <span className="block h-full rounded-full bg-foreground" style={{ width: `${(STAGE_AT[n.status] + 0.3) * 43}%` }} />
        </span>
        {meta}
      </span>
    ),
  },
  statement: {
    frame: PANEL,
    body: ({ n, meta, signal }) => (
      <span className="block space-y-2 px-4 py-3.5">
        <span className="block text-[17px] leading-snug font-medium tracking-[-0.01em] text-foreground">{n.label}</span>
        {meta}
        {signal}
      </span>
    ),
  },
  // Stages: where it's got to, as three steps; the one it's at is filled.
  stage: {
    frame: PANEL,
    body: ({ n, meta, signal }) => (
      <span className="block space-y-2 px-3.5 py-3">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{n.label}</span>
          <span className="text-[11px] font-medium text-foreground">{BUILD_WORDS[n.status]}</span>
        </span>
        <span className="flex gap-1" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={cn("h-1 flex-1 rounded-full", i <= STAGE_AT[n.status] ? "bg-foreground" : "bg-muted")} />
          ))}
        </span>
        {meta}
        {signal}
      </span>
    ),
  },
  channel: {
    frame: "rounded-[26px]",
    body: ({ n, meta }) => (
      <span className="flex flex-col items-center gap-2 py-1">
        <Picture node={n} className="size-16 bg-background shadow-card" />
        <span className="max-w-full text-center text-sm font-medium text-foreground">{n.label}</span>
        {meta}
      </span>
    ),
  },
  // A group: a dashed region with its name, for a segment, market or campaign.
  container: {
    frame: "rounded-[14px] border border-dashed border-(--frame-line) bg-background/40",
    body: ({ n, meta, signal }) => (
      <span className="block space-y-1.5 p-3">
        <span className={TITLE}>{n.label}</span>
        {meta}
        {signal}
      </span>
    ),
  },
};

export function StoryCard({ node: n, fresh, ws, proofs, selected, onOpen }: { node: ArchNode; fresh: Fresh; ws: Workspace; proofs: Claim[]; selected: boolean; onOpen: () => void }) {
  const shape = shapeOf(n);
  const area = areaOf(n);
  const metaText = shape === "metric" ? splitNumber(n.label)[1] : "";
  const fallback = area ? AREA_LABEL[area] : SHAPE_LABEL[shape];
  const meta = <Meta area={area} text={metaText || sentence(n) || cardTag(n.kind) || fallback} changed={fresh === "changed"} />;
  const look = LOOKS[shape];
  return (
    <div id={`card-${n.id}`} className={cn("transition-shadow duration-150 ease-out", look.frame, selected && "ring-2 ring-selection", fresh === "added" && !selected && "outline-1 -outline-offset-1 outline-muted-foreground/60 outline-dashed")}>
      <button type="button" onClick={onOpen} aria-pressed={selected} aria-label={look.label?.(n)} className="block w-full rounded-[inherit] text-left outline-none focus-visible:ring-2 focus-visible:ring-selection">
        {look.body({ n, ws, meta, signal: <SignalLine node={n} ws={ws} proofs={proofs} /> })}
      </button>
    </div>
  );
}
