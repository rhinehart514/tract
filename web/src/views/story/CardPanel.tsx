// What opens when you click a card: what it is, whether it's working, what to do next (one
// button hands it to Claude), the facts that prove a promise, what people said, its live page,
// its copy, and its own fields.

import { X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { hasStatus } from "@core/architecture.ts";
import { excerpt, unquote, writtenOnly } from "@core/claimtext.ts";
import { sinceLine } from "@core/dates.ts";
import { NODE_STATUSES, type ArchNode, type Claim, type NodeStatus, type Quote, type Workspace } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { amount, Sparkline, Trend } from "@/lib/arch";
import { cn, messageOf } from "@/lib/utils";
import { isActivity, isWorking, proofWord, sourceOf, STATUS_IN_WORDS, upperFirst, type NextStep } from "./plain";

export type CardEdits = {
  // Edit its name and one line where it sits on the board.
  edit: () => void;
  setStatus: (s: NodeStatus) => void;
  // The page or place this card is, live. null takes the link away.
  setLink: (url: string | null) => void;
  checkLive: (url: string) => Promise<void>;
  addSaid: (quote: string, source: string) => Promise<void>;
  removeSaid: (id: number) => Promise<void>;
  confirm: (claim: string) => Promise<void>;
  remove: () => void;
};

// A small async action's state, for the button that runs it and the error under it.
type Run = { s: "idle" } | { s: "busy" } | { s: "error"; message: string };
const useRun = () => {
  const [state, setState] = useState<Run>({ s: "idle" });
  const run = (work: () => Promise<void>, after?: () => void) => {
    setState({ s: "busy" });
    work().then(
      () => {
        setState({ s: "idle" });
        after?.();
      },
      (e: unknown) => setState({ s: "error", message: messageOf(e) }),
    );
  };
  return { state, run, busy: state.s === "busy", error: state.s === "error" ? state.message : null };
};

const Alert = ({ text }: { text: string | null }) =>
  text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;

const BUILT = new Set(["surface", "conversion", "loop"]);
const SAID = new Set(["audience", "intent", "competitor", "value"]);

export function CardPanel({ node: n, ws, proofs, next, ask, busy, edits, onTools, copy }: { node: ArchNode; ws: Workspace; proofs: Claim[]; next: NextStep; ask: (instruction: string, asked: string) => void; busy: boolean; edits: CardEdits; onTools: () => void; copy: ReactNode }) {
  const brief = ws.briefs[n.id]?.text;
  const said = n.notes?.trim() || (n.perception ? `People should leave thinking “${n.perception}”` : "");
  return (
    <div className="space-y-6 pb-2">
      {(said || brief) && (
        <section className="space-y-1.5">
          {said && <p className="max-w-[65ch] text-sm text-foreground">{said}</p>}
          {brief && <p className="max-w-[65ch] text-sm whitespace-pre-wrap text-muted-foreground">Claude's read: {brief}</p>}
        </section>
      )}
      <Working node={n} ws={ws} proofs={proofs} onTools={onTools} />
      {n.kind === "value" && proofs.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-medium">What proves it</h3>
          {proofs.map((c) => (
            <Proof key={c.id} claim={c} onConfirm={() => edits.confirm(c.id)} />
          ))}
        </section>
      )}
      {next.text && (
        <section className="space-y-3" aria-label="What to do next">
          <p className="max-w-[65ch] text-sm text-foreground">{next.text}</p>
          <div className="flex flex-wrap gap-1.5">
            {[next.primary, ...next.more].map((a, i) => (
              <Button key={a.label} variant={i === 0 ? "default" : "ghost"} disabled={busy} onClick={() => ask(a.ask, a.label)}>
                {a.label}
              </Button>
            ))}
          </div>
        </section>
      )}
      {SAID.has(n.kind) && <Said quotes={ws.said[n.id] ?? []} edits={edits} />}
      {n.url && <LivePage url={n.url} ws={ws} onCheck={edits.checkLive} />}
      {copy}
      <Fields node={n} edits={edits} />
    </div>
  );
}

// Is it working: its number, which way it moved, and in words.
function Working({ node: n, ws, proofs, onTools }: { node: ArchNode; ws: Workspace; proofs: Claim[]; onTools: () => void }) {
  const r = ws.readings[n.id]?.[0];
  return (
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
        <p className="max-w-[65ch] text-sm text-muted-foreground">{isWorking(n, ws, proofs)}</p>
        {!r && n.status === "live" && BUILT.has(n.kind) && (
          <Button variant="ghost" size="sm" className="-ml-3" onClick={onTools}>
            Connect a tool that counts it
          </Button>
        )}
      </section>
  );
}

const CLAIM_STATE: Record<Claim["status"], string> = { verified: "True today", stale: "Changed since you checked", removed: "No longer in the file", unverified: "Not checked yet" };

// A fact under the promise it proves. One your docs state but no code shows takes a second click
// that says what you're vouching for: that the product really does it.
function Proof({ claim, onConfirm }: { claim: Claim; onConfirm: () => Promise<void> }) {
  const r = useRun();
  const [vouching, setVouching] = useState(false);
  const now = excerpt(claim.currentExcerpt);
  const then = excerpt(claim.confirmedExcerpt);
  const ok = claim.status === "verified";
  const paper = writtenOnly(claim);
  const confirm = () => {
    setVouching(paper && !vouching);
    if (paper && !vouching) return;
    r.run(onConfirm);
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
          {ok && paper ? "You said it's true" : CLAIM_STATE[claim.status]}
        </span>
        <Since claim={claim} />
        {!ok && claim.status !== "removed" && (
          <Button variant={vouching ? "default" : "outline"} size="sm" disabled={r.busy} onBlur={() => setVouching(false)} onClick={confirm}>
            {vouching ? "Yes, the product really does this" : "Still true"}
          </Button>
        )}
      </div>
      <Alert text={r.error} />
    </figure>
  );
}

// Since when it's been true, and by whom; and what nobody has checked about it.
function Since({ claim }: { claim: Claim }) {
  const since = sinceLine(claim);
  return (
    <>
      {since && <span className="-ml-1 text-sm text-muted-foreground">· {since}</span>}
      {claim.unchecked && <span className="block w-full max-w-[65ch] text-sm text-muted-foreground">{upperFirst(claim.unchecked)}.</span>}
    </>
  );
}

function Fields({ node: n, edits }: { node: ArchNode; edits: CardEdits }) {
  return (
    <section className="space-y-4 border-t border-border pt-5" aria-label="Edit this card">
      {BUILT.has(n.kind) && <LinkField key={`url:${n.id}:${n.url ?? ""}`} url={n.url ?? ""} onSave={edits.setLink} />}
      {hasStatus(n.kind) && (
        <div role="radiogroup" aria-label="Status" className="inline-flex items-center gap-0.5 rounded-full bg-muted p-0.5">
          {NODE_STATUSES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={n.status === s} onClick={() => edits.setStatus(s)} className={cn("h-7 rounded-full px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/60", n.status === s ? "bg-background text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
              {STATUS_IN_WORDS[n.kind][s]}
            </button>
          ))}
        </div>
      )}
      <div className="-ml-3 flex gap-1">
        <Button variant="ghost" size="sm" onClick={edits.edit}>
          Edit its name and line
        </Button>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={edits.remove}>
          Delete this card
        </Button>
      </div>
    </section>
  );
}

// What people said, in their words: the raw material for copy that sounds like them.
function Said({ quotes, edits }: { quotes: Quote[]; edits: CardEdits }) {
  const [quote, setQuote] = useState("");
  const [source, setSource] = useState("");
  const r = useRun();
  const add = () =>
    r.run(
      () => edits.addSaid(quote.trim(), source.trim()),
      () => {
        setQuote("");
        setSource("");
      },
    );
  return (
    <section aria-label="What they said" className="space-y-3">
      <h3 className="text-sm font-medium">What they said</h3>
      {quotes.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet. Their exact words make copy that sounds like them.</p>}
      <ul className="space-y-2">
        {quotes.map((q) => (
          <li key={q.id} className="flex items-start gap-2">
            <blockquote className="min-w-0 flex-1 border-l-2 border-border pl-3 text-sm text-foreground">
              “{unquote(q.quote)}”
              <span className="mt-0.5 block text-xs text-muted-foreground">{q.url ? <a href={q.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">{q.source}</a> : q.source}</span>
            </blockquote>
            <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label="Take this quote off the card" onClick={() => r.run(() => edits.removeSaid(q.id))}>
              <X />
            </Button>
          </li>
        ))}
      </ul>
      <Textarea aria-label="What someone said, in their words" placeholder="Paste what someone said, word for word" value={quote} className="min-h-16" onChange={(e) => setQuote(e.target.value)} />
      <div className="flex gap-2">
        <Input aria-label="Where you heard it" placeholder="Where: a call with Dana, a support email…" value={source} onChange={(e) => setSource(e.target.value)} />
        <Button variant="outline" disabled={r.busy || quote.trim().length < 3} onClick={add}>
          {r.busy ? "Saving…" : "Add"}
        </Button>
      </div>
      <Alert text={r.error} />
    </section>
  );
}

// A bare domain gets https://; anything that isn't a web address is refused in place.
const webAddress = (raw: string): string | null => {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) && !/\s/.test(raw) ? u.toString() : null;
  } catch {
    return null;
  }
};

function LinkField({ url, onSave }: { url: string; onSave: (u: string | null) => void }) {
  const [error, setError] = useState<string | null>(null);
  const save = (raw: string) => {
    const v = raw ? webAddress(raw) : null;
    setError(raw && !v ? "That isn't a web address. Try yoursite.com/pricing." : null);
    if (raw !== url && (v || !raw)) onSave(v);
  };
  return (
    <label className="block space-y-1.5">
      <span className="text-sm text-muted-foreground">Link to it, live</span>
      <Input defaultValue={url} inputMode="url" placeholder="https://yoursite.com/pricing" aria-invalid={Boolean(error) || undefined} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} onBlur={(e) => save(e.currentTarget.value.trim())} />
      <Alert text={error} />
    </label>
  );
}

// What the live page says right now: its title, description and share image.
function LivePage({ url, ws, onCheck }: { url: string; ws: Workspace; onCheck: (url: string) => Promise<void> }) {
  const r = useRun();
  const p = ws.previews.find((x) => x.url === url) ?? null;
  return (
    <section aria-label="The live page" className="space-y-2">
      {p && (
        <figure className="space-y-2 rounded-panel bg-surface p-3 ring-1 ring-border">
          {p.image && <img src={p.image} alt="The page's share image" className="aspect-video w-full rounded-tile object-cover ring-1 ring-border" />}
          <figcaption className="space-y-0.5">
            <span className="block text-sm text-foreground">{p.title || "No title"}</span>
            <span className="block text-sm text-muted-foreground">{p.description || "No description: links to it show no summary."}</span>
          </figcaption>
        </figure>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={r.busy} onClick={() => r.run(() => onCheck(url))}>
          {p ? "Check again" : "Check the live page"}
        </Button>
        <a href={url} target="_blank" rel="noreferrer" className="truncate text-sm text-muted-foreground underline-offset-4 hover:underline">
          {url}
        </a>
      </div>
      <Alert text={r.error && `Couldn't reach it: ${r.error}`} />
    </section>
  );
}
