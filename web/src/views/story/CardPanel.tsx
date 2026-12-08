// What opens when you click a card: an inspector, after pen.dev's and Figma's. Fixed sections in
// the same order on every card, each a short label over property rows (a muted name on the left,
// the value on the right). Top to bottom: what it is, what Claude can do with it (live while it
// works), its number, what it's wired to and the comments on it, the buyers' own words, the facts
// that prove it, its copy, what people and agents did to it, and Delete folded at the foot. A card's
// words come from what it points at; only a comment's words are its own, edited in place.

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronRight, CornerDownLeft, X } from "lucide-react";
import type { ActivityEntry, Claim, Quote, Workspace } from "@core/types.ts";
import { names, priceProofOf, type BoardCard, type FactCard, type NamedCard } from "@core/cards.ts";
import { FRAME_SPECS } from "@core/distribution.ts";
import { SUBJECT_KIND_WORD } from "@core/types.ts";
import { Tracked } from "../things/Live";
import { FactActions, factStatusWord, isProse, plainText, proofShort } from "./lens/Fact";
import { NamedFace } from "./lens/Named";
import { useRipple } from "./lens/ripple";
import { agentColor } from "@/lib/faces";

import { unquote } from "@core/claimtext.ts";
import { sinceLine } from "@core/dates.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { amount, Sparkline, Trend } from "@/lib/arch";
import { leadOf } from "@core/noise.ts";
import { kindWords, moneyWords, ORIGIN_WORDS, originOf, shortLine, type Outcome } from "@core/outcomes.ts";
import { ago, api } from "@/lib/api";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { CAPABILITIES, cardResults, excerpt, isActivity, powersFor, proofWord, sourceOf, writtenOnly, type NextStep } from "./plain";
import type { Card } from "./StoryCard";

export type CardEdits = {
  // A comment's words.
  rename: (label: string) => void;
  // Their exact words, pinned to this card.
  addSaid: (quote: string, source: string) => Promise<void>;
  removeSaid: (id: number) => Promise<void>;
  remove: () => void;
};

// A card on one side of this one: a wire it's on, or a comment on it.
export type FlowCard = { id: string; label: string; kind: string | null };

export function CardPanel({
  card,
  name,
  ws,
  proofs,
  next,
  ask,
  busy,
  fresh,
  edits,
  onConfirm,
  copy,
  flow = { into: [], out: [] },
  comments = [],
  history = [],
  working = null,
  onOpenCard,
  live = null,
  onShowNumber,
  claims = [],
  dir = "",
  onChanged = () => {},
}: {
  card: Card;
  // The card's name as the board shows it.
  name: string;
  ws: Workspace;
  proofs: Claim[];
  next: NextStep;
  ask: (instruction: string, asked?: string) => void;
  busy: boolean;
  fresh: boolean;
  edits: CardEdits;
  onConfirm: (claim: string) => Promise<void>;
  // The card's public copy, listed in its panel.
  copy?: React.ReactNode;
  // The wires into it and out of it (core/cards.ts wiresOf), each with what it says.
  flow?: { into: FlowCard[]; out: FlowCard[] };
  // The comments on it.
  comments?: FlowCard[];
  // What people and agents did to it, newest first.
  history?: ActivityEntry[];
  // What Claude is doing on it right now, in a few words.
  working?: string | null;
  onOpenCard?: (id: string) => void;
  // What Tract read from its real page: the page with its facts, or a rival's changes.
  live?: React.ReactNode;
  // Put its number on the board beside it (a number card), when something on it is countable.
  onShowNumber?: () => void;
  // Every fact, for a price value's Stripe proof.
  claims?: Claim[];
  // The product's repo folder, for a proof's open-in-editor link.
  dir?: string;
  // Something changed through the panel's own actions (a fact confirmed or dropped).
  onChanged?: () => void;
}) {
  const { node: n } = card;
  // A fact and a value each have their own panel: what they are, not the generic sections.
  const lens = ws.cards.find((c) => c.id === n.id);
  const common = { ws, ask, comments, history, edits, onOpenCard, live, busy };
  if (lens?.kind === "fact") return <FactPanel card={lens} {...common} proofs={proofs} dir={dir} onChanged={onChanged} onConfirm={onConfirm} />;
  // A subject (the buyer, a rival) is still something Claude works on and copy is written for.
  if (lens?.kind === "named") return <ValuePanel card={lens} {...common} claims={claims} named={{ ...n, label: name }} copy={copy} />;
  const brief = ws.briefs[n.id];
  // Every number on the card, the one it leads with first.
  const r0 = leadOf(ws.readings[n.id]);
  const others = (ws.readings[n.id] ?? []).filter((x) => x !== r0);
  const results = cardResults(n, ws);
  const named = { ...n, label: name };
  return (
    <div className="pb-2">
      <div className="space-y-1.5 px-4 pb-3">
        {n.kind === "note" ? <Title card={card} fresh={fresh} edits={edits} /> : <h2 className="text-base font-medium text-foreground">{name}</h2>}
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
            const p = powersFor(named)[c.id];
            return (
              <Button key={c.id} size="sm" variant="secondary" disabled={busy} onClick={() => ask(p.ask, p.label)} className="px-0">
                {c.label}
              </Button>
            );
          })}
        </div>
      </Section>

      {live && (
        <Section title="Live" label="What Tract read from it">
          {live}
        </Section>
      )}

      {(r0 || results) && (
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
          ) : results ? (
            <>
              <Row name="By ref">
                <span className="text-xs text-muted-foreground">{shortLine(results)}</span>
              </Row>
              <ResultList ws={ws} cardId={n.id} onChanged={onChanged} />
            </>
          ) : null}
        </Section>
      )}

      {(flow.into.length > 0 || flow.out.length > 0 || comments.length > 0 || onShowNumber) && (
        <Section title="On the board" label="Where it sits">
          {flow.into.length > 0 && <Row name="Comes from"><FlowList cards={flow.into} onOpen={onOpenCard} /></Row>}
          {flow.out.length > 0 && <Row name="Leads to"><FlowList cards={flow.out} onOpen={onOpenCard} /></Row>}
          {comments.length > 0 && <Row name="Comments"><FlowList cards={comments} onOpen={onOpenCard} /></Row>}
          {onShowNumber && (
            <div className="pt-1.5">
              <Action onClick={onShowNumber}>Show its number</Action>
            </div>
          )}
        </Section>
      )}

      {n.kind === "named" && n.value?.startsWith("subject:") && <Said quotes={ws.said[n.id] ?? []} edits={edits} />}

      {(n.kind === "named" || n.kind === "fact") && proofs.length > 0 && (
        <Section title="Proof" label="What proves it">
          <div className="space-y-3">
            {proofs.map((c) => (
              <Proof key={c.id} claim={c} onConfirm={() => onConfirm(c.id)} />
            ))}
          </div>
        </Section>
      )}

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

      <Fields edits={edits} />
    </div>
  );
}

// One section of the inspector: a quiet label, an optional aside, its rows. Same order on every card.
function Section({ title, label, aside, children }: { title: string; label?: string; aside?: React.ReactNode; children: React.ReactNode }) {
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

// Each result that came back on the card's copy, newest first, with where it came from (a tool Tract
// pulled, an agent's own word, a person), and Not real to stop one counting. Undo is in the toast.
function ResultList({ ws, cardId, onChanged }: { ws: Workspace; cardId: string; onChanged: () => void }) {
  const mine = new Set(ws.assets.filter((a) => a.card === cardId).map((a) => a.id));
  const list = ws.recentResults.filter((o) => o.asset && mine.has(o.asset)).slice(-5).reverse();
  if (!list.length) return null;
  const notReal = async (o: Outcome) => {
    await api.notReal(ws.product, o.id);
    onChanged();
    toast.show("Marked not real: it no longer counts", {
      label: "Undo",
      run: () => void api.real(ws.product, o.id).then(onChanged),
    });
  };
  return (
    <Row name="Came back">
      <ul className="-my-0.5" aria-label="Results on this copy">
        {list.map((o) => (
          <li key={o.id} className="group flex items-baseline gap-2 py-0.5 text-xs">
            <span className="shrink-0 font-medium text-foreground tabular-nums">{o.currency ? moneyWords(o.currency, o.value) : kindWords(o.kind, o.value)}</span>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {o.source} · {ORIGIN_WORDS[originOf(o)]}
            </span>
            <button type="button" onClick={() => void notReal(o)} className="shrink-0 text-muted-foreground opacity-0 outline-none group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:underline" aria-label={`Not real: ${o.value} ${o.kind} from ${o.source}`}>
              Not real
            </button>
          </li>
        ))}
      </ul>
    </Row>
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
            <span className="size-1.5 shrink-0 rounded-full bg-border" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-foreground">{c.label}</span>
            {c.kind && <span className="shrink-0 text-muted-foreground">{c.kind}</span>}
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

// A comment's words, edited where they sit.
function Title({ card, fresh, edits }: { card: Card; fresh: boolean; edits: CardEdits }) {
  const n = card.node;
  const name = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!fresh) return;
    name.current?.focus();
    name.current?.select();
  }, [fresh]);
  // A change from elsewhere (Claude, another window) shows in a field you aren't typing in.
  useSynced(name, n.label);
  return (
    <textarea
      key={`name:${n.id}`}
      ref={name}
      rows={1}
      aria-label="Comment"
      defaultValue={n.label}
      maxLength={2000}
      onBlur={(e) => {
        const v = e.currentTarget.value.trim();
        if (!v) e.currentTarget.value = n.label;
        else if (v !== n.label) edits.rename(v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") e.currentTarget.value = n.label;
        if ((e.key === "Enter" && !e.shiftKey) || e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.blur();
        }
      }}
      className="-mx-2 block w-[calc(100%+1rem)] resize-none rounded-item bg-transparent px-2 py-1 text-base text-foreground outline-none [field-sizing:content] hover:bg-muted/60 focus:bg-surface focus:ring-1 focus:ring-selection"
    />
  );
}

// Delete, folded at the foot: rarely what you came for.
function Fields({ edits }: { edits: CardEdits }) {
  return (
    <section className="border-t border-border px-4 pt-2.5 pb-3" aria-label="Edit this card">
      <details className="group/props">
        <summary className="flex h-6 cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 transition-transform duration-150 group-open/props:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
          Properties
        </summary>
        <div className="space-y-3 pt-2.5">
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
        placeholder={quotes.length ? "Paste another" : "Paste their words"}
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

// ------------------------------------------------------------------ fact and value panels

type PanelCommon = { ws: Workspace; ask: (instruction: string, asked?: string) => void; comments: FlowCard[]; history: ActivityEntry[]; edits: CardEdits; onOpenCard?: (id: string) => void; live: React.ReactNode; busy: boolean };

// Where a proof opens: the file in the person's editor at its line, the page, or the price in Stripe.
const openProof = (a: NonNullable<FactCard["proof"]>, dir: string): { href: string; says: string } | null => {
  const file = (path: string, line?: number) => (dir && path ? { href: `vscode://file/${dir.replace(/\/$/, "")}/${path.replace(/^\//, "")}${line ? `:${line}` : ""}`, says: "Open in editor" } : null);
  switch (a.kind) {
    case "url":
      return { href: a.url, says: "Open the page" };
    case "stripe":
      return { href: `https://dashboard.stripe.com/prices/${a.price}`, says: "Open in Stripe" };
    case "lines":
      return file(a.path, a.from);
    case "route":
    case "event":
      return a.file ? file(a.file) : null;
    default:
      return file(a.path);
  }
};

// Copy whose words name a value, each a row that opens its card on the board (or says it's off the board).
function CopyList({ ws, ids, onOpenCard, none }: { ws: Workspace; ids: string[]; onOpenCard?: (id: string) => void; none: string }) {
  if (!ids.length) return <p className="text-xs text-muted-foreground">{none}</p>;
  const cards = ws.cards.filter((c): c is Extract<BoardCard, { kind: "copy" }> => c.kind === "copy");
  return (
    <FlowList
      cards={ids.map((id) => {
        const a = ws.assets.find((x) => x.id === id);
        const on = cards.find((c) => c.asset === id);
        return { id: on?.id ?? "", label: a?.title || a?.body.slice(0, 60) || id, kind: on ? `${FRAME_SPECS[on.frame].label}${on.race ? ` · ${on.race.arm}` : ""}` : "not on the board" };
      })}
      onOpen={(id) => id && onOpenCard?.(id)}
    />
  );
}

// The foot every card keeps: the comments on it, what changed, and Delete.
function PanelFoot({ comments, history, edits, onOpenCard }: Pick<PanelCommon, "comments" | "history" | "edits" | "onOpenCard">) {
  return (
    <>
      {comments.length > 0 && (
        <Section title="Comments" label="Comments on it">
          <FlowList cards={comments} onOpen={onOpenCard} />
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
      <Fields edits={edits} />
    </>
  );
}

const FACT_DOT: Record<FactCard["status"], string> = { verified: "bg-success", stale: "bg-warning", removed: "bg-destructive", unverified: "bg-muted-foreground/40" };

// A fact: the claim, its status, where its proof is (and a way to open it), the whole excerpt, what
// changed when it's stale, the person's actions on a changed fact, and the copy that cites it.
function FactPanel({ card, ws, ask, comments, history, edits, onOpenCard, live, proofs, dir, onChanged, onConfirm }: PanelCommon & { card: FactCard; proofs: Claim[]; dir: string; onChanged: () => void; onConfirm: (claim: string) => Promise<void> }) {
  const claim = proofs.find((c) => c.id === card.claim) ?? null;
  const open = card.proof ? openProof(card.proof, dir) : null;
  const changed = card.status === "stale" && card.was && card.excerpt && card.was !== card.excerpt;
  const cites = ws.assets.filter((a) => names(`${a.title}\n${a.body}`, `fact:${card.claim}`)).map((a) => a.id);
  const [confirming, setConfirming] = useState(false);
  // Prose proofs read as plain words; code reads as itself.
  const shown = (t: string) => (isProse(card.proof) ? plainText(t) : t.trim());
  const code = isProse(card.proof) ? "" : "font-mono text-[12px]";
  return (
    <div className="pb-2" aria-label={`Fact: ${card.text}`}>
      <div className="space-y-2 px-4 pb-3">
        <h2 className="text-base leading-snug font-medium text-foreground">{card.text}</h2>
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", FACT_DOT[card.status])} />
          <span className="text-foreground">{factStatusWord(card)}</span>
          {claim && sinceLine(claim) && <span>· {sinceLine(claim)}</span>}
          <span className="font-mono">· {`{${card.claim}}`}</span>
        </p>
        {(card.status === "stale" || card.status === "removed") && (
          <div className="-mx-3">
            <FactActions card={card} product={ws.product} onFix={(instruction, asked) => ask(instruction, asked)} onChanged={onChanged} />
          </div>
        )}
        {card.status === "unverified" && claim && (
          <ConfirmFact
            claim={claim}
            busy={confirming}
            onConfirm={() => {
              setConfirming(true);
              void onConfirm(claim.id).finally(() => setConfirming(false));
            }}
          />
        )}
      </div>

      <Section title="Proof" label="What proves it">
        {card.proof ? (
          <Row name="Where">
            <span className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 truncate font-mono text-xs text-foreground">{proofShort(card.proof)}</span>
              {open && (
                <a href={open.href} target={open.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="flex shrink-0 items-center gap-0.5 text-xs text-selection outline-none hover:underline focus-visible:underline">
                  {open.says}
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                </a>
              )}
            </span>
          </Row>
        ) : (
          <p className="text-xs text-muted-foreground">Nothing proves it yet: only your words say it.</p>
        )}
        {changed && card.was && card.excerpt ? (
          <div className="pt-2">
            <p className="pb-1 text-xs text-muted-foreground">What changed since you last checked it</p>
            <p className={cn("max-h-56 overflow-y-auto rounded-item bg-muted/50 px-2.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap", code, "text-foreground")}>
              <Tracked from={shown(card.was)} to={shown(card.excerpt)} />
            </p>
          </div>
        ) : card.status === "removed" && card.was ? (
          <div className="pt-2">
            <p className="pb-1 text-xs text-muted-foreground">It said, before it went</p>
            <p className={cn("max-h-56 overflow-y-auto rounded-item bg-muted/50 px-2.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap", code, "text-muted-foreground line-through decoration-muted-foreground/40")}>{shown(card.was)}</p>
          </div>
        ) : (
          card.excerpt && (
            <div className="pt-2">
              <p className="pb-1 text-xs text-muted-foreground">It says</p>
              <p className={cn("max-h-56 overflow-y-auto rounded-item bg-muted/50 px-2.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap", code, "text-foreground")}>{shown(card.excerpt)}</p>
            </div>
          )
        )}
        {card.unchecked && <p className="pt-2 text-xs text-muted-foreground">{card.unchecked.charAt(0).toUpperCase() + card.unchecked.slice(1)}.</p>}
      </Section>

      {/* A page that proves it: every sentence on it, with its proof under it. */}
      {live && (
        <Section title="Live" label="What Tract read from it">
          {live}
        </Section>
      )}

      <Section title={cites.length ? `Copy that cites it · ${cites.length}` : "Copy that cites it"} label="Copy that cites it">
        <CopyList ws={ws} ids={cites} onOpenCard={onOpenCard} none={`No copy names {${card.claim}} yet.`} />
      </Section>

      <PanelFoot comments={comments} history={history} edits={edits} onOpenCard={onOpenCard} />
    </div>
  );
}

// A value: what it says, changed in place with the ripple live under it, the copy that uses it, and
// what backs it: a price against Stripe, a fact's proof, or a subject's details and their words.
function ValuePanel({ card, ws, ask, busy, comments, history, edits, onOpenCard, live, claims, named, copy }: PanelCommon & { card: NamedCard; claims: Claim[]; named: Parameters<typeof powersFor>[0]; copy: React.ReactNode }) {
  const r = useRipple();
  const subject = card.value.startsWith("subject:") ? (ws.subjects.find((x) => x.id === card.value.slice(8) || x.mergedFrom?.some((m) => m.id === card.value.slice(8))) ?? null) : null;
  const typing = r.draft?.card === card.id ? r.live : null;
  const stripe = card.value === "price" ? priceProofOf(card.reads, claims) : null;
  const fact = card.value.startsWith("fact:") ? (claims.find((c) => c.id.toLowerCase() === card.value.slice(5).toLowerCase()) ?? null) : null;
  const priceFlags = card.flags.filter((f) => f.check === "price");
  const factCard = (id: string) => ws.cards.find((c) => c.kind === "fact" && c.claim === id)?.id;
  return (
    <div className="pb-2" aria-label={`Value: ${card.label}`}>
      <div className="px-4 pb-3">
        {subject ? (
          <>
            <h2 className="text-xs text-muted-foreground">
              {SUBJECT_KIND_WORD[subject.kind].charAt(0).toUpperCase() + SUBJECT_KIND_WORD[subject.kind].slice(1)}
              <span className="font-mono"> · {`{${card.value.slice(8)}}`}</span>
            </h2>
            <p className="pt-1 text-base leading-snug font-medium text-foreground">{subject.name}</p>
            {subject.about && <p className="pt-0.5 text-sm text-muted-foreground">{subject.about}</p>}
          </>
        ) : (
          // The value itself, changed in place: the copy below re-reads as you type.
          <div className="-mx-3.5 -mt-3">
            <h2 className="sr-only">{card.label}</h2>
            <NamedFace card={card} onOpen={() => {}} />
          </div>
        )}
      </div>

      {subject && (subject.url || subject.domain || subject.claims.length > 0) && (
        <Section title="Details" label="About them">
          {(subject.url || subject.domain) && (
            <Row name="Site">
              <a href={subject.url ?? `https://${subject.domain}`} target="_blank" rel="noreferrer" className="truncate text-xs text-selection outline-none hover:underline focus-visible:underline">
                {subject.domain ?? subject.url}
              </a>
            </Row>
          )}
          {subject.claims.length > 0 && (
            <Row name="Facts">
              <span className="text-xs text-foreground">{subject.claims.join(", ")}</span>
            </Row>
          )}
        </Section>
      )}
      {subject && live && (
        <Section title="Live" label="What Tract read from it">
          {live}
        </Section>
      )}
      {subject && <Said quotes={ws.said[card.id] ?? []} edits={edits} />}
      {subject && (
        <Section title="Claude" label="What Claude can do">
          <div role="group" aria-label="Capabilities" className="grid grid-cols-4 gap-1">
            {CAPABILITIES.map((c) => {
              const p = powersFor(named)[c.id];
              return (
                <Button key={c.id} size="sm" variant="secondary" disabled={busy} onClick={() => ask(p.ask, p.label)} className="px-0">
                  {c.label}
                </Button>
              );
            })}
          </div>
        </Section>
      )}
      {subject && copy && (
        <Section title="Copy" label="Copy for this card">
          {copy}
        </Section>
      )}

      {card.value === "price" && (
        <Section title="Stripe" label="The price against Stripe">
          {stripe ? (
            <>
              <Row name="Charges">
                <span className="flex min-w-0 items-center gap-1.5 text-xs">
                  <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", FACT_DOT[stripe.status])} />
                  <span className="truncate text-foreground">{stripe.currentExcerpt ?? stripe.confirmedExcerpt ?? "Not read yet"}</span>
                </span>
              </Row>
              <Row name="Proven by">
                <button type="button" disabled={!factCard(stripe.id)} onClick={() => factCard(stripe.id) && onOpenCard?.(factCard(stripe.id) ?? "")} className="truncate text-left font-mono text-xs text-foreground outline-none enabled:hover:underline focus-visible:underline">
                  {stripe.anchor ? proofShort(stripe.anchor) : stripe.id}
                </button>
              </Row>
              {priceFlags.map((f) => (
                <p key={f.id} className="pt-1 text-xs text-warning">
                  {f.says}
                </p>
              ))}
              {stripe.unchecked && <p className="pt-1 text-xs text-muted-foreground">{stripe.unchecked.charAt(0).toUpperCase() + stripe.unchecked.slice(1)}.</p>}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">No Stripe price backs it yet. A fact proven by stripe:price_… whose words name this amount does.</p>
          )}
        </Section>
      )}

      {fact && (
        <Section title="Proof" label="What proves it">
          <Row name="Where">
            <button type="button" disabled={!factCard(fact.id)} onClick={() => factCard(fact.id) && onOpenCard?.(factCard(fact.id) ?? "")} className="flex min-w-0 items-center gap-1.5 text-left text-xs outline-none enabled:hover:underline focus-visible:underline">
              <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", FACT_DOT[fact.status])} />
              <span className="truncate font-mono text-foreground">{fact.anchor ? proofShort(fact.anchor) : "your words only"}</span>
            </button>
          </Row>
        </Section>
      )}

      {!subject && (
        <Section title={typing ? `As you type · ${typing.copy.length}` : card.usedBy.length ? `Copy that uses it · ${card.usedBy.length}` : "Copy that uses it"} label="Copy that uses it">
          {typing ? (
            typing.copy.length ? (
              <ul className="space-y-2.5" aria-live="polite">
                {typing.copy.map((c) => (
                  <li key={`${c.asset}-${c.card ?? "off"}`} className="space-y-0.5">
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="truncate">{FRAME_SPECS[c.frame].label}</span>
                      {c.fit.cut.some((x) => x.over) && <span className="shrink-0 text-warning">· over its limit</span>}
                      {c.lapses && <span className="shrink-0 text-warning">· approval lapses</span>}
                    </p>
                    <p className="line-clamp-3 text-[13px] leading-snug text-foreground">
                      <Tracked from={`${c.was.title} ${c.was.body}`.trim()} to={`${c.now.title} ${c.now.body}`.trim()} />
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No copy names it yet.</p>
            )
          ) : (
            <CopyList ws={ws} ids={card.usedBy} onOpenCard={onOpenCard} none={`No copy names {${card.value.startsWith("fact:") ? card.value.slice(5) : card.value}} yet.`} />
          )}
        </Section>
      )}

      <PanelFoot comments={comments} history={history} edits={edits} onOpenCard={onOpenCard} />
    </div>
  );
}
