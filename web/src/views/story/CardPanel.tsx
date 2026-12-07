// What opens when you click a card: three questions (what is this, is it working, what
// should I do next) with one button that hands the next step to Claude, the facts that
// prove a promise, and the card's own fields. The conversation with Claude sits below
// (AgentThread).

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Claim, NodeStatus, Quote, Workspace } from "@core/types.ts";
import { unquote } from "@core/claimtext.ts";
import { sinceLine } from "@core/dates.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { amount, Sparkline, Trend } from "@/lib/arch";
import { cn } from "@/lib/utils";
import { cardResults, excerpt, hasStatus, isActivity, isWorking, proofWord, sourceOf, STATUS_IN_WORDS, writtenOnly, type NextStep } from "./plain";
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
}) {
  const { node: n } = card;
  const r = ws.readings[n.id]?.[0];
  const brief = ws.briefs[n.id];
  const working = isWorking(n, ws, proofs);
  const said = n.notes?.trim() || (n.perception ? `People should leave thinking “${n.perception}”` : "");

  return (
    <div className="space-y-6 pb-2">
      <section className="space-y-1.5">
        <Title card={card} fresh={fresh} edits={edits} />
        {!n.notes?.trim() && said && <p className="max-w-[65ch] text-sm text-foreground">{said}</p>}
        {brief?.text && <p className="max-w-[65ch] text-sm whitespace-pre-wrap text-muted-foreground">Claude's read: {brief.text}</p>}
      </section>

      <section className="space-y-1.5" aria-label="Is it working?">
        {r && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
            <span className="text-2xl font-medium tabular-nums">{amount(r.value)}</span>
            <span className="text-sm text-muted-foreground">
              {r.label.toLowerCase()} · {r.period} · from {r.source}
              {isActivity(r) && " · your own activity"}
            </span>
            <Trend r={r} className="text-xs" />
            <Sparkline values={r.history} className="ml-auto" />
          </div>
        )}
        {working && <p className="max-w-[65ch] text-sm text-muted-foreground">{working}</p>}
        {!r && !cardResults(n, ws) && n.status === "live" && (n.kind === "surface" || n.kind === "conversion" || n.kind === "loop") && (
          <Button variant="ghost" size="sm" className="-ml-3" onClick={onTools}>
            Connect a tool that counts it
          </Button>
        )}
      </section>

      {n.kind === "value" && proofs.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-medium">What proves it</h3>
          {proofs.map((c) => (
            <Proof key={c.id} claim={c} onConfirm={() => onConfirm(c.id)} />
          ))}
        </section>
      )}

      {/* Nothing to do next on a card that isn't on the board yet, or that Claude suggests removing. */}
      {next.text && (
        <section className="space-y-3" aria-label="What to do next">
          <p className="max-w-[65ch] text-sm text-foreground">{next.text}</p>
          <div className="flex flex-wrap gap-1.5">
            <Button disabled={busy} onClick={() => ask(next.primary.ask, next.primary.label)}>
              {next.primary.label}
            </Button>
            {next.more.map((a) => (
              <Button key={a.label} variant="ghost" disabled={busy} onClick={() => ask(a.ask, a.label)}>
                {a.label}
              </Button>
            ))}
          </div>
        </section>
      )}

      {(n.kind === "audience" || n.kind === "intent" || n.kind === "competitor" || n.kind === "value") && <Said quotes={ws.said[n.id] ?? []} edits={edits} />}

      {n.url && <LivePage url={n.url} ws={ws} onCheck={edits.checkLive} />}

      {copy}

      <Fields card={card} edits={edits} look={look} />
    </div>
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
  return (
    <section className="space-y-4 border-t border-border pt-5" aria-label="Edit this card">
      {(n.kind === "surface" || n.kind === "conversion" || n.kind === "loop") && <LinkField key={`url:${n.id}:${n.url ?? ""}`} url={n.url ?? ""} onSave={edits.setLink} onEnter={keys(n.url ?? "")} />}
      {hasStatus(n.kind) && (
        <div className="space-y-1.5">
          <span className="block text-sm text-muted-foreground">Status</span>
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
    <section aria-label="What they said" className="space-y-3">
      <h3 className="text-sm font-medium">What they said</h3>
      {quotes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet. Their exact words make copy that sounds like them.</p>
      ) : (
        <ul className="space-y-2">
          {quotes.map((q) => (
            <li key={q.id} className="group flex items-start gap-2">
              <blockquote className="min-w-0 flex-1 border-l-2 border-border pl-3 text-sm text-foreground">
                “{unquote(q.quote)}”
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {q.url ? (
                    <a href={q.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                      {q.source}
                    </a>
                  ) : (
                    q.source
                  )}
                </span>
              </blockquote>
              <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label="Take this quote off the card" onClick={() => void edits.removeSaid(q.id).catch((e: Error) => setState({ s: "error", message: e.message }))}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        <Textarea aria-label="What someone said, in their words" placeholder="Paste what someone said, word for word" value={quote} className="min-h-16" onChange={(e) => setQuote(e.target.value)} />
        <div className="flex gap-2">
          <Input aria-label="Where you heard it" placeholder="Where: a call with Dana, a support email…" value={source} onChange={(e) => setSource(e.target.value)} />
          <Button variant="outline" disabled={state.s === "saving" || !quote.trim()} onClick={add}>
            {state.s === "saving" ? "Saving…" : "Add"}
          </Button>
        </div>
      </div>
      {state.s === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
    </section>
  );
}

// Where the card lives on the web. A bare domain gets https://; anything that isn't a web
// address is refused in place instead of being saved.
function LinkField({ url, onSave, onEnter }: { url: string; onSave: (u: string | null) => void; onEnter: (e: React.KeyboardEvent<HTMLInputElement>) => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <label className="block space-y-1.5">
      <span className="text-sm text-muted-foreground">Link to it, live</span>
      <Input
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
        <span role="alert" className="block text-sm text-destructive">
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
    <section aria-label="The live page" className="space-y-2">
      {p && <h3 className="text-sm font-medium">What the live page says</h3>}
      {p ? (
        <figure className="space-y-2 rounded-panel bg-surface p-3 ring-1 ring-border">
          {p.image && <img src={p.image} alt="The page's share image" className="aspect-video w-full rounded-tile object-cover ring-1 ring-border" />}
          <figcaption className="space-y-0.5">
            <span className="block text-sm text-foreground">{p.title || "No title"}</span>
            <span className="block text-sm text-muted-foreground">{p.description || "No description: links to it show no summary."}</span>
          </figcaption>
        </figure>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={state.s === "checking"} onClick={check}>
          {state.s === "checking" ? "Checking…" : p ? "Check again" : "Check the live page"}
        </Button>
        <a href={url} target="_blank" rel="noreferrer" className="truncate text-sm text-muted-foreground underline-offset-4 hover:underline">
          {url}
        </a>
      </div>
      {state.s === "error" && (
        <p role="alert" className="text-sm text-destructive">
          Couldn't reach it: {state.message}
        </p>
      )}
    </section>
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
