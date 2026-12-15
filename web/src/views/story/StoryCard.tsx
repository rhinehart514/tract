// One card on the board, drawn as the thing it is: a person or company is a pill, a quote is
// a speech bubble, a page has its browser bar and screenshot, a number is the number. Nine
// shapes cover the whole go-to-market; which part of it a card belongs to (its area) is one
// pastel dot, the only colour on the card. A card Claude just added is dashed, and one it
// changed says so, until you keep the change. The selected card gets the selection blue.

import { Building2, Handshake, Radio, Shield, User, Users } from "lucide-react";
import type { ReactNode } from "react";
import { areaOf, faceName, shapeOf } from "@core/shapes.ts";
import type { Area, ArchNode, Claim, NodeKind, Workspace } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { amount, Trend } from "@/lib/arch";
import { cn } from "@/lib/utils";
import { BUILD_WORDS, kindWord, signalOf } from "./plain";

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
        <span className="text-2xl leading-tight font-medium tracking-tight tabular-nums">{amount(s.r.value)}</span>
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

// An area's dot: colour only. Its name ("Intelligence", "Revenue") is a word from the file, not one
// on screen, and it disagreed with the section the card sits in, so screen readers skip it.
export function AreaDot({ area, className }: { area: Area; className?: string }) {
  return <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", AREA_BG[area], className)} />;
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

export function StoryCard({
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
  // Its name for assistive tech: its name first, then what kind of thing, then the few words its face adds (its
  // stage, what Tract read, its news). The face's own text would run together ("PostPost · …").
  const s = signalOf(n, ws, proofs);
  const news = !s || (s.kind === "text" && !s.warn) ? null : s.kind === "number" ? `${amount(s.r.value)} ${s.r.label.toLowerCase()} · ${s.r.period}` : s.text;
  const status = shape === "bet" || shape === "stage" ? BUILD_WORDS[n.status] : null;
  const name = [`${n.label} (${(lane || kindWord(n.kind)).toLowerCase()})`, status, stats, news, changed && "changed by Claude"].filter(Boolean).join(", ");
  const wrap = (body: ReactNode, cls: string, label: string = name) => (
    // Keyboard focus rings the card itself, like a selection: a ring on the button inside was
    // clipped by the card's face and never showed.
    <div id={`card-${n.id}`} className={cn("has-[>button:focus-visible]:ring-2 has-[>button:focus-visible]:ring-selection", cls, ring)}>
      <button type="button" onClick={onOpen} aria-pressed={selected} aria-label={label} className={cn(FACE, "rounded-[inherit]")}>
        {body}
      </button>
    </div>
  );

  // A note Claude left is a comment in the margin: its words, the one thing it offers to do, and a
  // way to clear it. It's Claude talking, so it reads as Claude, not as paper.
  if (n.kind === "note" && n.by === "claude")
    return (
      <div id={`card-${n.id}`} role="group" aria-label={`Claude: ${n.label}`} className={cn("rounded-[14px_14px_14px_4px] bg-background px-3 py-2.5 shadow-card ring-1 ring-claude/30", ring)}>
        <button type="button" onClick={onOpen} aria-pressed={selected} className={cn(FACE, "text-sm leading-snug text-foreground")}>
          <span className="font-medium text-claude">Claude</span> · {n.label}
        </button>
        {(n.act || onDismiss) && (
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            {/* Quiet pills: the screen's one solid button is elsewhere. */}
            {n.act && onAct && (
              <Button size="sm" variant="outline" data-inner onClick={onAct} className="h-7 px-3 text-xs">
                {n.act}
              </Button>
            )}
            {onDismiss && (
              <Button size="sm" variant="ghost" data-inner onClick={onDismiss} className="h-7 px-3 text-xs">
                {n.act ? "Not now" : "Clear"}
              </Button>
            )}
          </span>
        )}
      </div>
    );

  // A sticky note is just its words, on warm paper.
  if (shape === "note") return wrap(<span className="block min-h-20 px-3.5 py-3 text-sm whitespace-pre-wrap text-(--note-ink)">{n.label}</span>, "rounded-[4px_4px_4px_14px] bg-(--note) shadow-card", `Note: ${n.label}`);

  if (shape === "entity") {
    const pic = n.image ?? picture;
    return wrap(
      <span className="block">
        <span className="flex items-center gap-2.5 py-1.5 pr-4 pl-1.5">
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-muted-foreground">
            {pic ? <img src={pic} alt="" className="size-full rounded-full object-cover object-top outline-1 -outline-offset-1 outline-black/10" /> : logo ? <img src={logo} alt="" className="size-4.5" /> : <Glyph node={n} className="size-4" />}
          </span>
          <span className="min-w-0 flex-1 space-y-0.5">
            <span className="block text-sm leading-snug font-medium text-foreground"><FaceText label={n.label} /></span>
            <Meta area={area} text={meta} changed={changed} />
          </span>
        </span>
        {/* What someone in it said, word for word: the card leads with their voice. */}
        {quote && <span className="mx-2 mb-2 line-clamp-3 block rounded-[14px_14px_14px_4px] bg-muted px-3 py-2 text-sm leading-snug text-foreground">“{quote}”</span>}
      </span>,
      quote ? "rounded-panel bg-background shadow-card" : "rounded-full bg-background shadow-card",
    );
  }

  if (shape === "quote")
    return (
      <div id={`card-${n.id}`} className="space-y-1.5">
        <div className={cn("rounded-[18px_18px_18px_5px] bg-background shadow-card", ring)}>
          <button type="button" onClick={onOpen} aria-pressed={selected} aria-label={name} className={cn(FACE, "rounded-[inherit] px-4 py-3 text-lede leading-snug text-foreground")}>
            <FaceText label={n.label} />
          </button>
        </div>
        {/* Said in the button's name already. */}
        <span aria-hidden="true" className="block space-y-1 px-1.5">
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
            <span className="ml-1.5 min-w-0 truncate font-mono text-xs text-muted-foreground">{shortUrl(n.url)}</span>
          </span>
        )}
        {img && <img src={img} alt="" className="block h-28 w-full object-cover outline-1 -outline-offset-1 outline-black/10" />}
        <span className={cn("block space-y-1 px-3 pb-3", n.url ? "pt-2" : "pt-3")}>
          <span className="block text-sm font-medium text-foreground"><FaceText label={n.label} /></span>
          <Meta area={area} text={meta} changed={changed} />
          {signal}
        </span>
      </span>,
      "rounded-panel bg-background shadow-card",
    );
  }

  if (shape === "metric") {
    const [num, rest] = splitNumber(n.label);
    return wrap(
      <span className="block space-y-1.5 px-4 py-3.5">
        <span className="block text-2xl leading-none font-medium tracking-tight text-foreground tabular-nums">{num}</span>
        <Meta area={area} text={rest || meta} changed={changed} />
        {signal}
      </span>,
      "rounded-panel bg-background shadow-card",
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
      "rounded-panel bg-background shadow-card",
    );
  }

  if (shape === "statement")
    return wrap(
      <span className="block space-y-2 px-4 py-3.5">
        <span className="line-clamp-3 block text-base leading-snug font-medium tracking-[-0.01em] text-foreground"><FaceText label={n.label} /></span>
        <Meta area={area} text={meta} changed={changed} />
        {signal}
      </span>,
      "rounded-panel bg-background shadow-card",
    );

  // Stages: where it's got to, as three steps; the one it's at is filled. Set it in the card's panel.
  if (shape === "stage") {
    const at = n.status === "live" ? 2 : n.status === "building" ? 1 : 0;
    return wrap(
      <span className="block space-y-2 px-3.5 py-3">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 text-sm font-medium text-foreground"><FaceText label={n.label} /></span>
          <span className="text-xs font-medium text-foreground">{BUILD_WORDS[n.status]}</span>
        </span>
        <span className="flex gap-1" aria-label={`Stage: ${BUILD_WORDS[n.status]}`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={cn("h-1 flex-1 rounded-full", i <= at ? "bg-foreground" : "bg-muted")} />
          ))}
        </span>
        <Meta area={area} text={meta} changed={changed} />
        {signal}
      </span>,
      "rounded-panel bg-background shadow-card",
    );
  }

  if (shape === "channel")
    return (
      <div id={`card-${n.id}`} className="flex flex-col items-center gap-2">
        <div className={cn("rounded-full", ring)}>
          <button type="button" onClick={onOpen} aria-pressed={selected} aria-label={name} className={cn(FACE, "grid size-16 place-items-center overflow-hidden rounded-full bg-background text-muted-foreground shadow-card")}>
            {n.image ? <img src={n.image} alt="" className="size-full rounded-full object-cover outline-1 -outline-offset-1 outline-black/10" /> : logo ? <img src={logo} alt="" className="size-7" /> : <Glyph node={n} className="size-6" />}
          </button>
        </div>
        {/* Said in the button's name already. */}
        <span aria-hidden="true" className="contents">
          <span className="max-w-full text-center text-sm font-medium text-foreground">{faceName(n.label)}</span>
          <Meta area={area} text={meta} changed={changed} />
        </span>
      </div>
    );

  // A group: a dashed region with its name, for a segment, market or campaign.
  return wrap(
    <span className="block space-y-1.5 p-3">
      <span className="block text-sm font-medium text-foreground"><FaceText label={n.label} /></span>
      <Meta area={area} text={meta} changed={changed} />
      {signal}
    </span>,
    "rounded-panel border border-dashed border-(--frame-line) bg-background/40",
  );
}
