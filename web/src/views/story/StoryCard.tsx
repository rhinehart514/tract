// One card on the board, drawn as the thing it is: a person or company is a pill, a quote is
// a speech bubble, a page has its browser bar and screenshot, a number is the number. Nine
// shapes cover the whole go-to-market; which part of it a card belongs to (its area) is one
// pastel dot, the only colour on the card. A card Claude just added is dashed, and one it
// changed says so, until you keep the change. The selected card gets the selection blue.

import { Building2, Handshake, Radio, Shield, User, Users } from "lucide-react";
import type { ReactNode } from "react";
import { AREA_LABEL, areaOf, faceName, shapeOf } from "@core/shapes.ts";
import type { BoardCard } from "@core/cards.ts";
import { isRefKind, type Area, type ArchNode, type Claim, type NodeKind, type Workspace } from "@core/types.ts";
import { LensFace, lensLabel } from "./lens";
import { FlagBadge } from "../board/Flags";
import { Tooltip } from "@/components/ui/tooltip";
import { amount, Trend } from "@/lib/arch";
import { cn } from "@/lib/utils";
import { BUILD_WORDS, signalOf } from "./plain";

// A card on the board. `fresh`: Claude added or changed it in its last change.
export type Card = { node: ArchNode; fresh: "added" | "changed" | null };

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
  const k: NodeKind = node.kind;
  if (k === "audience") return <Users {...p} />;
  if (k === "competitor") return <Shield {...p} />;
  if (k === "partner") return <Handshake {...p} />;
  if (/\b(inc|llc|co|company|franchise)\b/i.test(node.label)) return <Building2 {...p} />;
  return k === "surface" ? <Radio {...p} /> : <User {...p} />;
}

// Where a page lives, short: the host and path, no scheme.
const shortUrl = (url: string): string => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

// The number a metric card leads with, and the words after it.
// The short name on the face; the full words stay for screen readers and in the card's panel.
export const FaceText = ({ label }: { label: string }) => {
  const short = faceName(label);
  if (short === label) return <>{label}</>;
  return (
    <>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{label}</span>
    </>
  );
};

const splitNumber = (label: string): [string, string] => {
  const m = /^([+-]?[$€£]?\d[\d,.]*\s*(?:k|m|%|\/\s*mo)?)\s*[·:-]?\s*(.*)$/i.exec(label.trim());
  return m ? [m[1] ?? label, m[2] ?? ""] : [label, ""];
};

export function SignalLine({ node, ws, proofs }: { node: ArchNode; ws: Workspace; proofs: Claim[] }) {
  const s = signalOf(node, ws, proofs);
  // Only what has news earns a line on the card: a number, or something that needs you. "Nothing yet" stays off.
  if (!s || (s.kind === "text" && !s.warn)) return null;
  if (s.kind === "number")
    return (
      <span className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-foreground">
        <span className="text-xl leading-tight font-medium tracking-tight tabular-nums">{amount(s.r.value)}</span>
        <span>{s.r.label.toLowerCase()}</span>
        <span className="text-muted-foreground">· {s.r.period}</span>
        <Trend r={s.r} className="text-xs" />
        {s.activity && <span className="basis-full text-muted-foreground">Your own activity, not visitors</span>}
      </span>
    );
  return (
    <span className={cn("flex items-center gap-2 text-xs", s.warn ? "text-foreground" : "text-muted-foreground")}>
      {s.warn && <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
      {s.text}
    </span>
  );
}

// An area's dot, named for screen readers and on hover.
export function AreaDot({ area, className }: { area: Area; className?: string }) {
  return (
    <Tooltip label={AREA_LABEL[area]}>
      <span role="img" className={cn("size-1.5 shrink-0 rounded-full", AREA_BG[area], className)} aria-label={AREA_LABEL[area]} />
    </Tooltip>
  );
}

// The quiet line under a card: its area's dot and one short thing about it.
function Meta({ area, text, changed }: { area: Area | null; text: string; changed: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {area && <AreaDot area={area} />}
      <span className="min-w-0 truncate">{text}</span>
      {changed && (
        <Tooltip label="Claude changed this in its last change. Keep or undo it above the bar.">
          <span className="ml-auto shrink-0 rounded-full px-1.5 ring-1 ring-border">Changed</span>
        </Tooltip>
      )}
    </span>
  );
}

const FACE = "block w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-selection";

function StoryFace({
  card,
  ws,
  proofs,
  lane,
  selected,
  onOpen,
  picture = null,
  logo = null,
  quote = null,
  stats = null,
  onAct,
  onDismiss,
  think = false,
  foot,
}: {
  card: Card;
  ws: Workspace;
  proofs: Claim[];
  lane: string;
  selected: boolean;
  onOpen: () => void;
  // Its picture (a page's screenshot, a site's share image), the logo of the channel or tool it
  // names, and what a buyer in it said: so it's recognised before it's read.
  picture?: string | null;
  logo?: string | null;
  quote?: string | null;
  // What Tract read from its real page, in a few words ("2 facts · 2 to check", "3 changes").
  stats?: string | null;
  // A comment Claude left: do the one thing it offers, or clear it away.
  onAct?: () => void;
  onDismiss?: () => void;
  // Thinking, not running: a card that's still an idea shows as a dashed outline.
  think?: boolean;
  // Under a lens card's face, outside its button: the person's actions on it (a stale fact's, an empty number's Measure).
  foot?: (lens: BoardCard) => ReactNode;
}) {
  const { node: n, fresh } = card;
  const shape = shapeOf(n);
  const area = areaOf(n);
  // A glance, not a sentence: what Tract read from it, else its tag, else nothing but its name. The
  // section it sits in says what it is; its own line is in its panel.
  const meta = stats || lane || "";
  const changed = fresh === "changed";
  const signal = <SignalLine node={n} ws={ws} proofs={proofs} />;
  const sketch = think && n.kind !== "note" && n.status === "idea";
  const ring = cn(selected && "ring-2 ring-selection", fresh === "added" && !selected && "outline-1 -outline-offset-1 outline-dashed outline-muted-foreground/60", sketch && !selected && "bg-background/70! shadow-none! outline-[1.5px] -outline-offset-1 outline-dashed outline-muted-foreground/50");
  const wrap = (body: ReactNode, cls: string, label?: string, below?: ReactNode) => (
    <div id={`card-${n.id}`} className={cn("transition-shadow duration-150 ease-out", cls, ring)}>
      <button type="button" onClick={onOpen} aria-pressed={selected} aria-label={label} className={cn(FACE, "rounded-[inherit]")}>
        {body}
      </button>
      {below}
    </div>
  );

  // A note Claude left is a comment in the margin: its words, the one thing it offers to do, and a
  // way to clear it. It's Claude talking, so it reads as Claude, not as paper.
  if (n.kind === "note" && n.by === "claude")
    return (
      <div id={`card-${n.id}`} role="group" aria-label={`Claude: ${n.label}`} className={cn("rounded-[14px_14px_14px_4px] bg-background px-3 py-2.5 shadow-card ring-1 ring-claude/30", ring)}>
        <button type="button" onClick={onOpen} aria-pressed={selected} className={cn(FACE, "text-[13px] leading-snug text-foreground")}>
          <span className="font-medium text-claude">Claude</span> · {n.label}
        </button>
        {(n.act || onDismiss) && (
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            {n.act && onAct && (
              <button type="button" onClick={onAct} className="rounded-md bg-foreground px-2 py-1 text-[12px] font-medium text-background hover:bg-foreground/85">
                {n.act}
              </button>
            )}
            {onDismiss && (
              <button type="button" onClick={onDismiss} className="rounded-md px-2 py-1 text-[12px] text-muted-foreground ring-1 ring-border hover:text-foreground">
                {n.act ? "Not now" : "Clear"}
              </button>
            )}
          </span>
        )}
      </div>
    );

  // A card that shows a kernel object: its face comes from the object (core/cards.ts).
  if (isRefKind(n.kind)) {
    const lens = ws.cards.find((c) => c.id === n.id);
    // A value card edits its words in place, so its face holds its own buttons and field, not one button.
    if (lens?.kind === "named")
      return (
        <div id={`card-${n.id}`} role="group" aria-label={lensLabel(lens)} className={cn("rounded-xl bg-background shadow-card transition-shadow duration-150 ease-out", ring)}>
          <LensFace card={lens} onOpen={onOpen} />
          {foot?.(lens)}
        </div>
      );
    if (lens) return wrap(<LensFace card={lens} />, "rounded-xl bg-background shadow-card", lensLabel(lens), foot?.(lens));
    // Just placed: the board has the pointer, and the words arrive with the next read.
    return wrap(<span className="block px-3.5 py-3 text-[13px] text-muted-foreground">Reading it…</span>, "rounded-xl bg-background shadow-card", "A card being placed");
  }

  // A sticky note is just its words, on warm paper.
  if (shape === "note") return wrap(<span className="block min-h-20 px-3.5 py-3 text-sm whitespace-pre-wrap text-(--note-ink)">{n.label}</span>, "rounded-[4px_4px_4px_14px] bg-(--note) shadow-card", `Note: ${n.label}`);

  if (shape === "entity") {
    const pic = n.image ?? picture;
    return wrap(
      <span className="block">
        <span className="flex items-center gap-2.5 py-1.5 pr-4 pl-1.5">
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-muted-foreground">
            {pic ? <img src={pic} alt="" className="size-full object-cover object-top" /> : logo ? <img src={logo} alt="" className="size-4.5" /> : <Glyph node={n} className="size-4" />}
          </span>
          <span className="min-w-0 flex-1 space-y-0.5">
            <span className="block text-sm leading-snug font-medium text-foreground"><FaceText label={n.label} /></span>
            <Meta area={area} text={meta} changed={changed} />
          </span>
        </span>
        {/* What someone in it said, word for word: the card leads with their voice. */}
        {quote && <span className="mx-2 mb-2 line-clamp-3 block rounded-[14px_14px_14px_4px] bg-muted px-3 py-2 text-[13px] leading-snug text-foreground">“{quote}”</span>}
      </span>,
      quote ? "rounded-[20px] bg-background shadow-card" : "rounded-[26px] bg-background shadow-card",
    );
  }

  if (shape === "quote")
    return (
      <div id={`card-${n.id}`} className="space-y-1.5">
        <div className={cn("rounded-[18px_18px_18px_5px] bg-background shadow-card", ring)}>
          <button type="button" onClick={onOpen} aria-pressed={selected} className={cn(FACE, "rounded-[inherit] px-4 py-3 text-[15px] leading-snug text-foreground")}>
            <FaceText label={n.label} />
          </button>
        </div>
        <span className="block space-y-1 px-1.5">
          <Meta area={area} text={meta} changed={changed} />
          {signal}
        </span>
      </div>
    );

  if (shape === "page") {
    const pv = n.url ? ws.previews.find((p) => p.url === n.url) : undefined;
    const img = n.image ?? pv?.image ?? picture;
    return wrap(
      <span className="block overflow-hidden rounded-[inherit]">
        {/* The browser bar is decoration for the eye; the link is in the card's editor. */}
        {n.url && (
          <span aria-hidden="true" className="flex h-7 items-center gap-1 px-2.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1.5 rounded-full bg-border" aria-hidden="true" />
            ))}
            <span className="ml-1.5 min-w-0 truncate font-mono text-[10px] text-muted-foreground">{shortUrl(n.url)}</span>
          </span>
        )}
        {img && <img src={img} alt="" className="block h-28 w-full object-cover" />}
        <span className={cn("block space-y-1 px-3 pb-3", n.url ? "pt-2" : "pt-3")}>
          <span className="block text-sm font-medium text-foreground"><FaceText label={n.label} /></span>
          <Meta area={area} text={meta} changed={changed} />
          {signal}
        </span>
      </span>,
      "rounded-xl bg-background shadow-card",
    );
  }

  if (shape === "metric") {
    const [num, rest] = splitNumber(n.label);
    return wrap(
      <span className="block space-y-1.5 px-4 py-3.5">
        <span className="block text-[34px] leading-none font-medium tracking-[-0.04em] text-foreground tabular-nums">{num}</span>
        <Meta area={area} text={rest || meta} changed={changed} />
        {signal}
      </span>,
      "rounded-[14px] bg-background shadow-card",
    );
  }

  if (shape === "bet") {
    const done = n.status === "live" ? 1 : n.status === "building" ? 0.5 : 0.15;
    return wrap(
      <span className="block space-y-2.5 p-3.5">
        <span aria-hidden="true" className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Bet</span>
          <span className="font-medium text-foreground">{BUILD_WORDS[n.status]}</span>
        </span>
        <span className="block text-sm font-medium text-foreground">
          <FaceText label={n.label} />
          <span className="sr-only">, bet, {BUILD_WORDS[n.status]}</span>
        </span>
        <span className="block h-[3px] rounded-full bg-muted" aria-hidden="true">
          <span className="block h-full rounded-full bg-foreground" style={{ width: `${done * 100}%` }} />
        </span>
        <Meta area={area} text={meta} changed={changed} />
      </span>,
      "rounded-[14px] bg-background shadow-card",
    );
  }

  if (shape === "statement")
    return wrap(
      <span className="block space-y-2 px-4 py-3.5">
        <span className="line-clamp-3 block text-[17px] leading-snug font-medium tracking-[-0.01em] text-foreground"><FaceText label={n.label} /></span>
        <Meta area={area} text={meta} changed={changed} />
        {signal}
      </span>,
      "rounded-[14px] bg-background shadow-card",
    );

  // Stages: where it's got to, as three steps; the one it's at is filled. Set it in the card's panel.
  if (shape === "stage") {
    const at = n.status === "live" ? 2 : n.status === "building" ? 1 : 0;
    return wrap(
      <span className="block space-y-2 px-3.5 py-3">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 text-sm font-medium text-foreground"><FaceText label={n.label} /></span>
          <span className="text-[11px] font-medium text-foreground">{BUILD_WORDS[n.status]}</span>
        </span>
        <span className="flex gap-1" aria-label={`Stage: ${BUILD_WORDS[n.status]}`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={cn("h-1 flex-1 rounded-full", i <= at ? "bg-foreground" : "bg-muted")} />
          ))}
        </span>
        <Meta area={area} text={meta} changed={changed} />
        {signal}
      </span>,
      "rounded-[14px] bg-background shadow-card",
    );
  }

  if (shape === "channel")
    return (
      <div id={`card-${n.id}`} className="flex flex-col items-center gap-2">
        <div className={cn("rounded-full", ring)}>
          <button type="button" onClick={onOpen} aria-pressed={selected} aria-label={n.label} className={cn(FACE, "grid size-16 place-items-center overflow-hidden rounded-full bg-background text-muted-foreground shadow-card")}>
            {n.image ? <img src={n.image} alt="" className="size-full object-cover" /> : logo ? <img src={logo} alt="" className="size-7" /> : <Glyph node={n} className="size-6" />}
          </button>
        </div>
        <span className="max-w-full text-center text-sm font-medium text-foreground"><FaceText label={n.label} /></span>
        <Meta area={area} text={meta} changed={changed} />
      </div>
    );

  // A group: a dashed region with its name, for a segment, market or campaign.
  return wrap(
    <span className="block space-y-1.5 p-3">
      <span className="block text-sm font-medium text-foreground"><FaceText label={n.label} /></span>
      <Meta area={area} text={meta} changed={changed} />
      {signal}
    </span>,
    "rounded-[14px] border border-dashed border-(--frame-line) bg-background/40",
  );
}

// A card on the board, with what a check found pinned to its corner (views/board/Flags.tsx).
export function StoryCard(props: Parameters<typeof StoryFace>[0]) {
  return (
    <div className="relative">
      <StoryFace {...props} />
      <FlagBadge card={props.card.node.id} ws={props.ws} />
    </div>
  );
}
