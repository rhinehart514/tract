// What opens when you click a card: an inspector, after pen.dev's and Figma's. Fixed sections in
// the same order on every card, each a short label over property rows (a muted name on the left,
// the value on the right, edited where it sits); an empty value reads as its action. Top to
// bottom: what it is, the next move (run by Claude, live while it works), whether it's working,
// where it sits on the board, the buyers' own words, the facts that prove it, its copy, what
// people and agents did to it, and its properties folded at the foot. The conversation with
// Claude sits below (AgentThread).

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronRight, CornerDownLeft, Route, X } from "lucide-react";
import type { ActivityEntry, Area, Claim, NodeStatus, Quote, Workspace } from "@core/types.ts";
import { Tooltip } from "@/components/ui/tooltip";
import { agentColor } from "@/lib/faces";
import { ago } from "@/lib/api";
import { AREA_BG } from "./StoryCard";
import { unquote } from "@core/claimtext.ts";
import { sinceLine } from "@core/dates.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { amount, Sparkline, Trend } from "@/lib/arch";
import { leadOf } from "@core/noise.ts";
import { cn } from "@/lib/utils";
import { CAPABILITIES, cardResults, excerpt, hasStatus, isActivity, isWorking, powersFor, proofWord, sourceOf, STATUS_IN_WORDS, writtenOnly, type NextStep } from "./plain";
import type { Card } from "./StoryCard";

export type CardEdits = {
  rename: (label: string) => void;
  // The page or place this card is, live. null takes the link away.
  setLink: (url: string | null) => void;
  checkLive: (url: string) => Promise<void>;
  // Their exact words, pinned to this card.
  addSaid: (quote: string, source: string) => Promise<void>;
  removeSaid: (id: number) => Promise<void>;
  describe: (notes: string) => void;
  setStatus: (s: NodeStatus) => void;
  remove: () => void;
};

export function CardPanel({
  card,
  ws,
  proofs,
  next,
  ask,
  busy,
  fresh,
  edits,
  onTools,
  onConfirm,
  copy,
  look,
  flow = { into: [], out: [] },
  history = [],
  working = null,
  onOpenCard,
  onFollow,
  live = null,
  list = null,
  split,
}: {
  card: Card;
  ws: Workspace;
  proofs: Claim[];
  next: NextStep;
  ask: (instruction: string, asked?: string) => void;
  busy: boolean;
  fresh: boolean;
  edits: CardEdits;
  onTools: () => void;
  onConfirm: (claim: string) => Promise<void>;
  // The card's public copy, listed in its panel.
  copy?: React.ReactNode;
  // How the card looks (shape, area, picture), folded at the foot above Delete.
  look?: React.ReactNode;
  // Where it sits: the cards that lead into it and the ones it leads to, each with what the link
  // is and the share that got through.
  flow?: { into: FlowCard[]; out: FlowCard[] };
  // What people and agents did to it, newest first.
  history?: ActivityEntry[];
  // What Claude is doing on it right now, in a few words.
  working?: string | null;
  onOpenCard?: (id: string) => void;
  // Light this buyer's route to what they pay (audiences only).
  onFollow?: () => void;
  // What Tract read from its real page: the page with its facts, or a rival's changes.
  live?: React.ReactNode;
  // Its list: how many, what belongs on it, and whether Claude fills it (views/board/List.tsx).
  list?: React.ReactNode;
  // The card's window (CardWindow): the thing on the left, a narrow column on the right holding
  // what waits on you, its number, Claude (with the ask box and this card's conversation), its
  // list's rule, and its history and properties folded. Where it sits is the window's top bar.
  split?: { waiting?: React.ReactNode; ask?: React.ReactNode; talk?: React.ReactNode; table?: React.ReactNode };
}) {
  const { node: n } = card;
  const brief = ws.briefs[n.id];
  // Every number on the card, the one it leads with first.
  const r0 = leadOf(ws.readings[n.id]);
  const others = (ws.readings[n.id] ?? []).filter((x) => x !== r0);
  const results = cardResults(n, ws);
  const saidKinds = n.kind === "audience" || n.kind === "intent" || n.kind === "competitor" || n.kind === "value";
  // What it is (its name, Claude's read) and the thing itself, then the rest of the card.
  if (split)
    return (
      <div className="grid min-h-[380px] grid-cols-[minmax(0,1fr)_340px]">
        {/* The thing itself: the live page, the list, their words, the proof, the copy. */}
        <div className="max-h-[calc(min(780px,88vh)-44px)] overflow-y-auto pt-4 pb-6">
      <div className="space-y-1.5 px-4 pb-3">
        <Title card={card} fresh={fresh} edits={edits} />
        {brief?.text && <p className="max-w-[65ch] text-xs whitespace-pre-wrap text-muted-foreground">Claude's read: {brief.text}</p>}
      </div>
          {split.table}
      {live && (
        <Section title="Live" label="What Tract read from it">
          {live}
        </Section>
      )}
      {saidKinds && <Said quotes={ws.said[n.id] ?? []} edits={edits} />}
      {n.kind === "value" && proofs.length > 0 && (
        <Section title="Proof" label="What proves it">
          <div className="space-y-3">
            {proofs.map((c) => (
              <Proof key={c.id} claim={c} onConfirm={() => onConfirm(c.id)} />
            ))}
          </div>
        </Section>
      )}
      {n.url && !live && <LivePage url={n.url} ws={ws} onCheck={edits.checkLive} />}
      {copy && (
        <Section title="Copy" label="Copy for this card">
          {copy}
        </Section>
      )}
        </div>
        {/* Waiting on you, whether it works, Claude on it; history and properties folded. */}
        <div className="max-h-[calc(min(780px,88vh)-44px)] overflow-y-auto border-l border-border pb-4">
          {split.waiting && (
            <section aria-label="Waiting on you" className="px-4 pt-3 pb-3">
              <h3 className="flex h-6 items-center gap-1.5 text-xs font-medium text-foreground">
                <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
                Waiting on you
              </h3>
              <div className="pt-1">{split.waiting}</div>
            </section>
          )}
      {/* Sections with nothing in them stay out of the way; an empty one that has a next step says it. */}
      {(r0 || (!results && n.status === "live" && (n.kind === "surface" || n.kind === "conversion" || n.kind === "loop")) || isWorking(n, ws, proofs)) && (
        <Section title="Result" label="Is it working?">
          {r0 ? (
            <>
              <Row name="Number">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-base leading-none font-medium tabular-nums">{amount(r0.value)}</span>
                  <span className="truncate text-xs text-muted-foreground">{r0.label.toLowerCase()}</span>
                  <Trend r={r0} className="text-xs" />
                  <Sparkline values={r0.history} className="ml-auto h-4 w-14 text-muted-foreground" />
                </span>
              </Row>
              <Row name="From">
                <span className="text-xs text-muted-foreground">
                  {r0.source} · {r0.period}
                  {isActivity(r0) && " · your own activity"}
                </span>
              </Row>
              {others.map((x) => (
                <Row key={x.label} name="Also">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="text-sm font-medium tabular-nums">{amount(x.value)}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {x.label.toLowerCase()} · {x.source}
                    </span>
                    <Trend r={x} className="text-xs" />
                  </span>
                </Row>
              ))}
            </>
          ) : (
            <Row name="Number">
              {!results && n.status === "live" && (n.kind === "surface" || n.kind === "conversion" || n.kind === "loop") ? (
                <Action onClick={onTools}>Connect a tool that counts it</Action>
              ) : (
                <span className="text-xs text-muted-foreground">{working0(n, ws, proofs)}</span>
              )}
            </Row>
          )}
        </Section>
      )}

      {/* What Claude can do with it: the four capabilities every card has, and Claude's own advice
          when it gave some. Live here while it works. */}
      <Section
        title="Claude"
        label="What Claude can do"
        aside={
          working ? (
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-claude">
              <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-claude" aria-hidden="true" />
              <span className="truncate">{working}</span>
            </span>
          ) : null
        }
      >
        {next.primary.label === "Do this" && (
          <div className="space-y-2 pb-2">
            <p className="line-clamp-3 max-w-[65ch] text-[13px] leading-snug text-foreground">{next.text}</p>
            <Button size="sm" disabled={busy} onClick={() => ask(next.primary.ask, next.primary.label)} className="gap-1.5">
              Do this
              <CornerDownLeft className="size-3 opacity-60" aria-hidden="true" />
            </Button>
          </div>
        )}
        <div role="group" aria-label="Capabilities" className="grid grid-cols-4 gap-1">
          {CAPABILITIES.map((c) => {
            const p = powersFor(n)[c.id];
            return (
              <Button key={c.id} size="sm" variant="secondary" disabled={busy} onClick={() => ask(p.ask, p.label)} className="px-0">
                {c.label}
              </Button>
            );
          })}
        </div>
        {split?.ask}
        {split?.talk}
      </Section>
      {list && (
        // A card with nothing listed keeps its list folded: it's there to start one, not to read.
        <Section title={ws.lists[n.id]?.total ? "List" : "List · empty"} label="Its list" fold={!ws.lists[n.id]?.total && !n.find}>
          {list}
        </Section>
      )}
      {history.length > 0 && (
        <Section title={`Changes · ${history.length}`} label="What changed" fold>
          <ol className="space-y-px">
            {history.slice(0, 5).map((h) => (
              <li key={h.id} className="flex items-baseline gap-2 py-0.5 text-xs">
                <span className="size-1.5 shrink-0 translate-y-[-1px] rounded-full" style={{ background: agentColor(h.who) }} aria-hidden="true" />
                <span className="min-w-0 flex-1 text-muted-foreground">
                  <span className="font-medium text-foreground">{h.who === "you" ? "You" : h.who === "file" ? "The file" : h.who}</span> {h.said.charAt(0).toLowerCase() + h.said.slice(1)}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{ago(h.at) || ""}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}
      <Fields card={card} edits={edits} look={look} />
        </div>
      </div>
    );
  return (
    <div className="pb-2">
      <div className="space-y-1.5 px-4 pb-3">
        <Title card={card} fresh={fresh} edits={edits} />
        {brief?.text && <p className="max-w-[65ch] text-xs whitespace-pre-wrap text-muted-foreground">Claude's read: {brief.text}</p>}
      </div>

      {/* What Claude can do with it: the four capabilities every card has, and Claude's own advice
          when it gave some. Live here while it works. */}
      <Section
        title="Claude"
        label="What Claude can do"
        aside={
          working ? (
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-claude">
              <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-claude" aria-hidden="true" />
              <span className="truncate">{working}</span>
            </span>
          ) : null
        }
      >
        {next.primary.label === "Do this" && (
          <div className="space-y-2 pb-2">
            <p className="line-clamp-3 max-w-[65ch] text-[13px] leading-snug text-foreground">{next.text}</p>
            <Button size="sm" disabled={busy} onClick={() => ask(next.primary.ask, next.primary.label)} className="gap-1.5">
              Do this
              <CornerDownLeft className="size-3 opacity-60" aria-hidden="true" />
            </Button>
          </div>
        )}
        <div role="group" aria-label="Capabilities" className="grid grid-cols-4 gap-1">
          {CAPABILITIES.map((c) => {
            const p = powersFor(n)[c.id];
            return (
              <Button key={c.id} size="sm" variant="secondary" disabled={busy} onClick={() => ask(p.ask, p.label)} className="px-0">
                {c.label}
              </Button>
            );
          })}
        </div>
      </Section>

      {list && (
        <Section title="List" label="Its list">
          {list}
        </Section>
      )}

      {live && (
        <Section title="Live" label="What Tract read from it">
          {live}
        </Section>
      )}

      {/* Sections with nothing in them stay out of the way; an empty one that has a next step says it. */}
      {(r0 || (!results && n.status === "live" && (n.kind === "surface" || n.kind === "conversion" || n.kind === "loop")) || isWorking(n, ws, proofs)) && (
        <Section title="Result" label="Is it working?">
          {r0 ? (
            <>
              <Row name="Number">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-base leading-none font-medium tabular-nums">{amount(r0.value)}</span>
                  <span className="truncate text-xs text-muted-foreground">{r0.label.toLowerCase()}</span>
                  <Trend r={r0} className="text-xs" />
                  <Sparkline values={r0.history} className="ml-auto h-4 w-14 text-muted-foreground" />
                </span>
              </Row>
              <Row name="From">
                <span className="text-xs text-muted-foreground">
                  {r0.source} · {r0.period}
                  {isActivity(r0) && " · your own activity"}
                </span>
              </Row>
              {others.map((x) => (
                <Row key={x.label} name="Also">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="text-sm font-medium tabular-nums">{amount(x.value)}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {x.label.toLowerCase()} · {x.source}
                    </span>
                    <Trend r={x} className="text-xs" />
                  </span>
                </Row>
              ))}
            </>
          ) : (
            <Row name="Number">
              {!results && n.status === "live" && (n.kind === "surface" || n.kind === "conversion" || n.kind === "loop") ? (
                <Action onClick={onTools}>Connect a tool that counts it</Action>
              ) : (
                <span className="text-xs text-muted-foreground">{working0(n, ws, proofs)}</span>
              )}
            </Row>
          )}
        </Section>
      )}

      <Section
        title="On the board"
        label="Where it sits"
        aside={
          onFollow && n.kind === "audience" ? (
            <Tooltip label="Light their route to what they pay" keys="P">
              <button type="button" onClick={onFollow} className="flex items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
                <Route className="size-3.5" aria-hidden="true" /> Follow
              </button>
            </Tooltip>
          ) : null
        }
      >
        {flow.into.length > 0 && <Row name="Comes from"><FlowList cards={flow.into} onOpen={onOpenCard} /></Row>}
        {flow.out.length > 0 && <Row name="Leads to"><FlowList cards={flow.out} onOpen={onOpenCard} /></Row>}
        {!flow.into.length && !flow.out.length && <p className="text-xs text-muted-foreground">Not linked yet: drag from its edge dot to another card.</p>}
      </Section>

      {saidKinds && <Said quotes={ws.said[n.id] ?? []} edits={edits} />}

      {n.kind === "value" && proofs.length > 0 && (
        <Section title="Proof" label="What proves it">
          <div className="space-y-3">
            {proofs.map((c) => (
              <Proof key={c.id} claim={c} onConfirm={() => onConfirm(c.id)} />
            ))}
          </div>
        </Section>
      )}

      {n.url && !live && <LivePage url={n.url} ws={ws} onCheck={edits.checkLive} />}

      {copy && (
        <Section title="Copy" label="Copy for this card">
          {copy}
        </Section>
      )}

      {history.length > 0 && (
        <Section title="Changes" label="What changed">
          <ol className="space-y-px">
            {history.slice(0, 5).map((h) => (
              <li key={h.id} className="flex items-baseline gap-2 py-0.5 text-xs">
                <span className="size-1.5 shrink-0 translate-y-[-1px] rounded-full" style={{ background: agentColor(h.who) }} aria-hidden="true" />
                <span className="min-w-0 flex-1 text-muted-foreground">
                  <span className="font-medium text-foreground">{h.who === "you" ? "You" : h.who === "file" ? "The file" : h.who}</span> {h.said.charAt(0).toLowerCase() + h.said.slice(1)}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{ago(h.at) || ""}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Fields card={card} edits={edits} look={look} />
    </div>
  );
}

// What "is it working" says when there's no number: the plain line, or that nothing counts it.
const working0 = (n: Card["node"], ws: Workspace, proofs: Claim[]): string => isWorking(n, ws, proofs) || "Nothing counts it yet";

export type FlowCard = { id: string; label: string; area: Area | null; kind: string | null; share: string | null };

// One section of the inspector: a quiet label, an optional aside, its rows. Same order on every card.
function Section({ title, label, aside, fold = false, children }: { title: string; label?: string; aside?: React.ReactNode; fold?: boolean; children: React.ReactNode }) {
  if (fold)
    return (
      <section aria-label={label ?? title} className="border-t border-border px-4 pt-2.5 pb-3">
        <details className="group/fold">
          <summary className="flex h-6 cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-3.5 transition-transform duration-150 group-open/fold:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
            {title}
          </summary>
          <div className="pt-1">{children}</div>
        </details>
      </section>
    );
  return (
    <section aria-label={label ?? title} className="border-t border-border px-4 pt-2.5 pb-3">
      <div className="flex h-6 items-center justify-between gap-3">
        <h3 className="shrink-0 text-xs font-medium text-muted-foreground">{title}</h3>
        {aside}
      </div>
      <div className="pt-1">{children}</div>
    </section>
  );
}

// A property: its name on the left, its value on the right.
function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-7 grid-cols-[84px_minmax(0,1fr)] items-start gap-2">
      <span className="pt-1.5 text-xs text-muted-foreground">{name}</span>
      <div className="flex min-h-7 min-w-0 flex-col justify-center">{children}</div>
    </div>
  );
}

// An empty value, read as what to do about it.
function Action({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-1 text-xs text-selection outline-none hover:underline focus-visible:underline">
      {children}
      <ArrowUpRight className="size-3" aria-hidden="true" />
    </button>
  );
}

// The cards on one side of this one, each a row you can open.
function FlowList({ cards, onOpen }: { cards: FlowCard[]; onOpen?: (id: string) => void }) {
  return (
    <ul className="-my-0.5">
      {cards.slice(0, 4).map((c) => (
        <li key={c.id}>
          <button type="button" onClick={() => onOpen?.(c.id)} className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-2 rounded-item px-1.5 py-1 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
            <span className={cn("size-1.5 shrink-0 rounded-full", c.area ? AREA_BG[c.area] : "bg-border")} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-foreground">{c.label}</span>
            {c.kind && <span className="shrink-0 text-muted-foreground">{c.kind}</span>}
            {c.share && <span className="shrink-0 font-medium text-selection tabular-nums">{c.share}</span>}
          </button>
        </li>
      ))}
      {cards.length > 4 && <li className="py-0.5 text-xs text-muted-foreground">and {cards.length - 4} more</li>}
    </ul>
  );
}

const CLAIM_STATE: Record<Claim["status"], string> = {
  verified: "True today",
  stale: "Changed since you checked",
  removed: "No longer in the file",
  unverified: "Not checked yet",
};

function Proof({ claim, onConfirm }: { claim: Claim; onConfirm: () => Promise<void> }) {
  const [state, setState] = useState<{ s: "idle" } | { s: "saving" } | { s: "error"; message: string }>({ s: "idle" });
  const now = excerpt(claim.currentExcerpt);
  const then = excerpt(claim.confirmedExcerpt);
  const ok = claim.status === "verified";
  const confirm = () => {
    setState({ s: "saving" });
    onConfirm().then(
      () => setState({ s: "idle" }),
      (e: Error) => setState({ s: "error", message: e.message }),
    );
  };
  return (
    <figure className="space-y-1 border-l-2 border-border pl-3">
      <figcaption className="text-sm text-muted-foreground">
        {proofWord(claim)} <span className="text-foreground">{sourceOf(claim)}</span>
        {now ? ":" : ""}
      </figcaption>
      {now && <blockquote className="max-w-[65ch] text-sm text-foreground">“{now}”</blockquote>}
      {!ok && then && then !== now && <p className="max-w-[65ch] text-sm text-muted-foreground">When you last checked it said: “{then}”</p>}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <span className={cn("inline-flex items-center gap-1.5 text-sm", ok ? "text-muted-foreground" : "text-foreground")}>
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", ok ? "bg-success" : "bg-warning")} />
          {claim.status === "verified" && writtenOnly(claim) ? "You said it's true" : CLAIM_STATE[claim.status]}
        </span>
        {sinceLine(claim) && <span className="-ml-1 text-sm text-muted-foreground">· {sinceLine(claim)}</span>}
        {!ok && claim.status !== "removed" && (
          <ConfirmFact claim={claim} busy={state.s === "saving"} onConfirm={confirm} />
        )}
      </div>
      {claim.unchecked && (
        <p className="max-w-[65ch] text-sm text-muted-foreground">
          {claim.unchecked.charAt(0).toUpperCase() + claim.unchecked.slice(1)}.
        </p>
      )}
      {state.s === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
    </figure>
  );
}

// Keeps an uncontrolled field showing `value`, except while someone is typing in it.
function useSynced(ref: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>, value: string) {
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el) el.value = value;
  }, [ref, value]);
}

function Title({ card, fresh, edits }: { card: Card; fresh: boolean; edits: CardEdits }) {
  const n = card.node;
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!fresh) return;
    name.current?.focus();
    name.current?.select();
  }, [fresh]);

  const commit = (el: HTMLInputElement | HTMLTextAreaElement, was: string, save: (v: string) => void, required: boolean) => {
    const v = el.value.trim();
    if (required && !v) {
      el.value = was;
      return;
    }
    if (v !== was) save(v);
  };
  // Enter keeps what you typed (saving on the way out); Escape puts back what was there. Both leave the field.
  const keys = (was: string) => (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === "Escape") e.currentTarget.value = was;
    if (e.key === "Enter" || e.key === "Escape") {
      // One line: Enter never adds a second.
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.blur();
    }
  };
  const notes = useRef<HTMLTextAreaElement>(null);
  // A change from elsewhere (Claude, another window) shows in a field you aren't typing in;
  // what you're typing is never replaced.
  useSynced(name, n.label);
  useSynced(notes, n.notes ?? n.perception ?? "");

  return (
    <div className="space-y-0.5">
      <input
        key={`name:${n.id}`}
        ref={name}
        aria-label="Name"
        defaultValue={n.label}
        maxLength={80}
        onBlur={(e) => commit(e.currentTarget, n.label, edits.rename, true)}
        onKeyDown={keys(n.label)}
        className="-mx-2 block w-[calc(100%+1rem)] rounded-item bg-transparent px-2 py-1 text-base font-medium text-foreground outline-none hover:bg-muted/60 focus:bg-surface focus:ring-1 focus:ring-selection"
      />
      <textarea
        key={`notes:${n.id}`}
        ref={notes}
        rows={1}
        aria-label="One line about it"
        defaultValue={n.notes ?? n.perception ?? ""}
        maxLength={200}
        placeholder="Who it's for, or what it does"
        onBlur={(e) => commit(e.currentTarget, n.notes ?? n.perception ?? "", edits.describe, false)}
        onKeyDown={keys(n.notes ?? n.perception ?? "")}
        className="-mx-2 block w-[calc(100%+1rem)] resize-none rounded-item bg-transparent px-2 py-1 text-sm text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground hover:bg-muted/60 focus:bg-surface focus:ring-1 focus:ring-selection"
      />
    </div>
  );
}

function Fields({ card, edits, look }: { card: Card; edits: CardEdits; look?: React.ReactNode }) {
  const n = card.node;
  // Enter keeps what you typed (saving on the way out); Escape puts back what was there. Both leave the field.
  const keys = (was: string) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") e.currentTarget.value = was;
    if (e.key === "Enter" || e.key === "Escape") {
      e.stopPropagation();
      e.currentTarget.blur();
    }
  };
  // Set once and left alone, so folded at the foot like a design tool's less-used properties.
  return (
    <section className="border-t border-border px-4 pt-2.5 pb-3" aria-label="Edit this card">
      <details className="group/props">
        <summary className="flex h-6 cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 transition-transform duration-150 group-open/props:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
          Properties
          <span className="truncate font-normal">· {[n.url ? "link" : null, hasStatus(n.kind) ? STATUS_IN_WORDS[n.kind][n.status].toLowerCase() : null, "look"].filter(Boolean).join(", ")}</span>
        </summary>
        <div className="space-y-3 pt-2.5">
          {(n.kind === "surface" || n.kind === "conversion" || n.kind === "loop") && <LinkField key={`url:${n.id}:${n.url ?? ""}`} url={n.url ?? ""} onSave={edits.setLink} onEnter={keys(n.url ?? "")} />}
          {hasStatus(n.kind) && (
            <div className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2">
              <span className="text-xs text-muted-foreground">Status</span>
              <SegmentedControl
                label="Status"
                value={n.status}
                onValueChange={edits.setStatus}
                options={(["live", "building", "idea"] as const).map((s) => ({ value: s, label: STATUS_IN_WORDS[n.kind][s] }))}
              />
            </div>
          )}
          {look}
          <Button variant="ghost" size="sm" className="-ml-3 text-destructive hover:text-destructive" onClick={edits.remove}>
            Delete this card
          </Button>
        </div>
      </details>
    </section>
  );
}

// What people said, in their words: the raw material for copy that sounds like them.
function Said({ quotes, edits }: { quotes: Quote[]; edits: CardEdits }) {
  const [quote, setQuote] = useState("");
  const [source, setSource] = useState("");
  const [state, setState] = useState<{ s: "idle" } | { s: "saving" } | { s: "error"; message: string }>({ s: "idle" });
  const add = () => {
    if (quote.trim().length < 3) return setState({ s: "error", message: "Paste what they said, in their words." });
    setState({ s: "saving" });
    edits.addSaid(quote.trim(), source.trim()).then(
      () => {
        setQuote("");
        setSource("");
        setState({ s: "idle" });
      },
      (e: Error) => setState({ s: "error", message: e.message }),
    );
  };
  return (
    <Section title={quotes.length ? `Their words · ${quotes.length}` : "Their words"} label="What they said">
      {quotes.length > 0 && (
        <ul className="space-y-2 pb-2">
          {quotes.map((q) => (
            <li key={q.id} className="group/q flex items-start gap-1">
              <blockquote className="min-w-0 flex-1 border-l-2 border-border pl-2.5 text-[13px] leading-snug text-foreground">
                “{unquote(q.quote)}”
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  {q.url ? (
                    <a href={q.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                      {q.source}
                    </a>
                  ) : (
                    q.source
                  )}
                </span>
              </blockquote>
              <Button variant="ghost" size="icon" className="size-6 shrink-0 opacity-0 group-hover/q:opacity-100 focus-visible:opacity-100" aria-label="Take this quote off the card" onClick={() => void edits.removeSaid(q.id).catch((e: Error) => setState({ s: "error", message: e.message }))}>
                <X className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {/* One line until you paste: then where you heard it, and Add. */}
      <Textarea
        aria-label="What someone said, in their words"
        placeholder={quotes.length ? "Paste another, word for word" : "Paste what someone said, word for word"}
        value={quote}
        rows={1}
        className="min-h-8 resize-none py-1.5 text-[13px] [field-sizing:content]"
        onChange={(e) => setQuote(e.target.value)}
      />
      {quote.trim() && (
        <div className="flex gap-1.5 pt-1.5">
          <Input aria-label="Where you heard it" placeholder="Where: a call with Dana, a support email…" value={source} className="h-8 text-[13px]" onChange={(e) => setSource(e.target.value)} />
          <Button size="sm" disabled={state.s === "saving"} onClick={add}>
            {state.s === "saving" ? "Saving…" : "Add"}
          </Button>
        </div>
      )}
      {state.s === "error" && (
        <p role="alert" className="pt-1 text-xs text-destructive">
          {state.message}
        </p>
      )}
    </Section>
  );
}

// Where the card lives on the web. A bare domain gets https://; anything that isn't a web
// address is refused in place instead of being saved.
function LinkField({ url, onSave, onEnter }: { url: string; onSave: (u: string | null) => void; onEnter: (e: React.KeyboardEvent<HTMLInputElement>) => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <label className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2">
      <span className="text-xs text-muted-foreground">Link</span>
      <Input
        aria-label="Link to it, live"
        className="h-8 font-mono text-xs"
        defaultValue={url}
        inputMode="url"
        placeholder="https://yoursite.com/pricing"
        aria-invalid={Boolean(error) || undefined}
        onKeyDown={onEnter}
        onBlur={(e) => {
          const raw = e.currentTarget.value.trim();
          if (raw === url) return setError(null);
          if (!raw) return (setError(null), onSave(null));
          const v = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
          try {
            const u = new URL(v);
            // A real host: letters, digits, dots and dashes, with a dot somewhere.
            if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) || /\s/.test(raw)) throw new Error("not a host");
            setError(null);
            onSave(u.toString());
          } catch {
            setError("That isn't a web address. Try yoursite.com/pricing.");
          }
        }}
      />
      {error && (
        <span role="alert" className="col-start-2 block text-xs text-destructive">
          {error}
        </span>
      )}
    </label>
  );
}

// What the live page says right now: its title, description and share image, as anyone
// who meets the link sees them. Copy that promises more than this is ahead of the product.
function LivePage({ url, ws, onCheck }: { url: string; ws: Workspace; onCheck: (url: string) => Promise<void> }) {
  const [state, setState] = useState<{ s: "idle" } | { s: "checking" } | { s: "error"; message: string }>({ s: "idle" });
  const p = ws.previews.find((x) => x.url === url) ?? null;
  const check = () => {
    setState({ s: "checking" });
    onCheck(url).then(
      () => setState({ s: "idle" }),
      (e: Error) => setState({ s: "error", message: e.message }),
    );
  };
  return (
    <Section
      title="Live page"
      label="The live page"
      aside={
        <button type="button" disabled={state.s === "checking"} onClick={check} className="text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline disabled:opacity-60">
          {state.s === "checking" ? "Checking…" : p ? "Check again" : "Check the live page"}
        </button>
      }
    >
      <Row name="Address">
        <a href={url} target="_blank" rel="noreferrer" className="block truncate font-mono text-xs text-foreground underline-offset-4 hover:underline">
          {url.replace(/^https?:\/\/(www\.)?/, "")}
        </a>
      </Row>
      {p && (
        <>
          <Row name="Title">
            <span className="block truncate text-xs text-foreground">{p.title || "No title"}</span>
          </Row>
          <Row name="Says">
            <span className="line-clamp-2 block text-xs text-muted-foreground">{p.description || "No description: links to it show no summary."}</span>
          </Row>
          {p.image && <img src={p.image} alt="The page's share image" className="mt-2 aspect-video w-full rounded-tile object-cover object-top ring-1 ring-border" />}
        </>
      )}
      {state.s === "error" && (
        <p role="alert" className="pt-1 text-xs text-destructive">
          Couldn't reach it: {state.message}
        </p>
      )}
    </Section>
  );
}

// Confirming a fact. One your docs state but no code shows takes a second click that says
// what you're vouching for: that the product really does it, not just that the README says so.
export function ConfirmFact({ claim, busy, onConfirm, variant = "outline" }: { claim: Claim; busy: boolean; onConfirm: () => void; variant?: "outline" | "default" }) {
  const [asking, setAsking] = useState(false);
  const paper = writtenOnly(claim);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {asking && <span className="text-sm text-muted-foreground">Only your docs say this.</span>}
      <Button
        variant={asking ? "default" : variant}
        size="sm"
        disabled={busy}
        onBlur={() => setAsking(false)}
        onClick={() => {
          if (paper && !asking) return setAsking(true);
          setAsking(false);
          onConfirm();
        }}
      >
        {busy ? "Saving…" : asking ? "Yes, the product really does this" : "Still true"}
      </Button>
    </span>
  );
}
