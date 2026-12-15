// The board's own widgets, beside the cards: the bet, the sources Tract reads, the facts, what
// shipped and the drafts waiting. Each is a glance (a number or two, a few words) and Claude's verbs
// on it. A click does the widget's main thing; the detail lives in the panel. Where you put one is
// kept by its id, like any card.

import type { ReactNode } from "react";
import { perOf, startOf, targetOf } from "@core/bet.ts";
import { countsItself } from "@core/binding.ts";
import { proofOf } from "@core/things.ts";
import type { Claim, Connector, Workspace } from "@core/types.ts";
import { BetLine, daysTo } from "@/components/patterns/Bet";
import { cn } from "@/lib/utils";

export const WIDGET = { bet: "w:bet", sources: "w:sources", facts: "w:facts", shipped: "w:shipped", drafts: "w:drafts" } as const;
export const isWidget = (id: string) => id.startsWith("w:");

// A verb on a widget: an ask of Claude, or a step you take yourself.
export type Verb = { label: string; run: () => void };

function Verbs({ verbs }: { verbs: Verb[] }) {
  if (!verbs.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {verbs.map((v) => (
        <button
          key={v.label}
          type="button"
          data-inner
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            v.run();
          }}
          className="h-6 rounded-full bg-muted px-2.5 text-xs font-medium text-foreground outline-none hover:bg-foreground hover:text-background focus-visible:ring-2 focus-visible:ring-selection"
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

// The frame every widget shares: a small tag, the glance, the verbs.
export function Widget({ tag, warn = false, selected = false, children, verbs = [], className }: { tag: string; warn?: boolean; selected?: boolean; children: ReactNode; verbs?: Verb[]; className?: string }) {
  return (
    <div className={cn("cursor-pointer space-y-2.5 rounded-panel bg-background p-3.5 shadow-card", selected ? "ring-2 ring-selection" : "ring-1 ring-border/60", className)}>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="truncate">{tag}</span>
        {warn && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
      </p>
      {children}
      <Verbs verbs={verbs} />
    </div>
  );
}

const Big = ({ n, unit }: { n: ReactNode; unit?: string }) => (
  <p className="leading-none">
    <span className="text-2xl font-medium tracking-tight text-foreground tabular-nums">{n}</span>
    {unit && <span className="ml-1.5 text-xs text-muted-foreground">{unit}</span>}
  </p>
);

// One line per source: what it is, and whether Tract can read it.
function SourceRow({ name, ok, note }: { name: string; ok: boolean; note: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <span className={cn("size-1.5 shrink-0 rounded-full", ok ? "bg-success" : "bg-warning")} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-foreground">{name}</span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{note}</span>
    </li>
  );
}

export function BetWidget({ ws, selected, verbs }: { ws: Workspace; selected: boolean; verbs: Verb[] }) {
  const bet = ws.bet;
  if (!bet?.says) return <Widget tag="Bet" warn selected={selected} verbs={verbs}><Big n="No bet" /></Widget>;
  const of = targetOf(bet.test?.pass);
  const self = countsItself(ws.countProposal, bet.binding);
  const count = ws.betCount?.n ?? bet.count?.n ?? (self ? 0 : null);
  const uncounted = ws.waiting.some((x) => x.id === "count") || count === null;
  const left = daysTo(bet.test?.by ?? "");
  const weekly = perOf({ pass: bet.test?.pass, primary: bet.primary, binding: bet.binding }).per === "week";
  // One status word with the bet's card on the board: "not counted" until a count comes in.
  return (
    <Widget tag={uncounted ? "Bet · not counted" : `Bet · ${bet.stage === "testing" ? "counting" : bet.stage}`} warn={uncounted} selected={selected} verbs={verbs}>
      <p className="line-clamp-2 text-sm font-medium text-foreground">{bet.says}</p>
      <div className="flex items-baseline gap-2">
        <Big n={uncounted ? "—" : count} unit={of ? `/ ${of}${weekly ? " a week" : ""}` : undefined} />
        {left !== null && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{left < 0 ? `${-left}d over` : `${left}d left`}</span>}
      </div>
      <BetLine tally={ws.betCount?.tally ?? bet.tally ?? []} n={count ?? 0} of={of} start={startOf(bet)} by={bet.test?.by ?? ""} height={24} />
    </Widget>
  );
}

// What Tract reads for this product, and what it can't: the code, the live pages, where the bet's
// number would come from, the tools granted, and people's own words.
export function SourcesWidget({ ws, pages, connectors, selected, verbs }: { ws: Workspace; pages: { read: number; failed: number }; connectors: Connector[] | null; selected: boolean; verbs: Verb[] }) {
  const granted = connectors?.filter((c) => c.on).length ?? 0;
  const quotes = Object.values(ws.said).flat().length;
  const from = ws.bet?.binding?.from ?? ws.countProposal?.binding.from ?? null;
  const counted = Boolean(ws.betCount || ws.bet?.count || Object.values(ws.readings).flat().length);
  const countNote = counted ? (from && from !== "you" ? from : "by hand") : from && from !== "you" ? `${from} · not yet` : "nothing";
  return (
    <Widget tag="Sources" warn={!counted || pages.failed > 0} selected={selected} verbs={verbs}>
      <ul className="space-y-1.5">
        <SourceRow name="Code" ok note={ws.file} />
        <SourceRow name="Live pages" ok={pages.read > 0 && pages.failed === 0} note={pages.failed ? `${pages.read} read · ${pages.failed} failed` : `${pages.read} read`} />
        <SourceRow name="Counts the bet" ok={counted} note={countNote} />
        <SourceRow name="Tools" ok={granted > 0} note={connectors ? `${granted} of ${connectors.length} on` : "…"} />
        <SourceRow name="Their words" ok={quotes > 0} note={`${quotes} quotes`} />
      </ul>
    </Widget>
  );
}

export function FactsWidget({ claims, selected, verbs }: { claims: Claim[]; selected: boolean; verbs: Verb[] }) {
  const proven = claims.filter((c) => {
    const p = proofOf(c);
    return p.confirmed && (p.state === "code" || p.state === "page");
  }).length;
  const open = claims.filter((c) => c.status !== "verified").length;
  return (
    <Widget tag="Facts" warn={open > 0} selected={selected} verbs={verbs}>
      <Big n={claims.length} unit={claims.length === 1 ? "fact" : "facts"} />
      <p className="flex gap-2.5 text-sm tabular-nums">
        <span className="text-success-ink">
          {proven} <span className="text-muted-foreground">proven</span>
        </span>
        {open > 0 && (
          <span className="text-warning-ink">
            {open} <span className="text-muted-foreground">to check</span>
          </span>
        )}
      </p>
    </Widget>
  );
}

export function ShippedWidget({ ws, selected, verbs }: { ws: Workspace; selected: boolean; verbs: Verb[] }) {
  const n = ws.unshipped.commits.length;
  return (
    <Widget tag="Shipped" warn={n > 0} selected={selected} verbs={verbs}>
      <Big n={n >= 50 ? "50+" : n} unit="not announced" />
      {ws.unshipped.commits[0] && <p className="truncate text-xs text-muted-foreground">{ws.unshipped.commits[0].subject}</p>}
    </Widget>
  );
}

export function DraftsWidget({ ws, selected, verbs }: { ws: Workspace; selected: boolean; verbs: Verb[] }) {
  const drafts = ws.assets.filter((a) => !a.delivered && !a.published && (a.suggested || a.body.trim()));
  const claude = drafts.filter((a) => a.suggested).length;
  return (
    <Widget tag="Drafts" warn={claude > 0} selected={selected} verbs={verbs}>
      <Big n={drafts.length} unit={drafts.length === 1 ? "draft" : "drafts"} />
      {drafts.length > 0 && (
        <ul className="space-y-0.5">
          {drafts.slice(0, 3).map((a) => (
            <li key={a.id} className="truncate text-sm text-foreground">
              {a.title || a.kind}
            </li>
          ))}
        </ul>
      )}
    </Widget>
  );
}
