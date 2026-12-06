// What waits on you, for one product, most pressing first: the only list in Tract that asks for
// a click. The server decides what's on it (Workspace.waiting, the same count the product menu
// shows): a call on the bet, a bet to write, words to read or fix, a fact nothing proves,
// something someone said, a rule Claude proposes, what shipped, Claude's advice. Each row has
// its actions; the first row's main one is the screen's solid button. A row about a card shows it.

import { CircleDot, CircleHelp, FileText, GitPullRequest, Lightbulb, MessageSquareQuote, PenLine, Rocket, Settings2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { GateItem, GateKind } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn, messageOf } from "@/lib/utils";

export type GateActions = {
  // Bring the bet up to write it, or to make the call on it.
  bet: () => void;
  openAsset: (id: string) => void;
  ask: (instruction: string, asked: string) => void;
  ship: () => void;
  showCard: (id: string) => void;
};

const ICON: Record<GateKind, typeof CircleDot> = { call: CircleDot, bet: PenLine, copy: FileText, fact: CircleHelp, alert: TriangleAlert, ship: Rocket, find: MessageSquareQuote, proposal: GitPullRequest, advice: Lightbulb, setup: Settings2 };
const TONE: Partial<Record<GateKind, string>> = { alert: "text-destructive", call: "text-warning", fact: "text-warning" };

// Claude writes a reply to what someone said, as copy waiting for your yes. It never sends.
const replyAsk = (id: number): string =>
  [
    `Write a reply to what someone said (signal ${id}). Read it with get_signals and the facts with get_offer.`,
    `Then call suggest_asset with a new asset_id "reply-${id}", kind post (or email, with their address as to, if they gave one), and replies [${id}]. Plain and short, in their words where they fit, facts as worded, one ask. Don't send or post anything.`,
  ].join(" ");

// A fact whose proof left the code: Claude finds where the code does it now and proposes the fix,
// which comes back here as a proposal to accept or reject.
const proofAsk = (claim: string): string =>
  [
    `The fact "${claim}" (get_offer) has no proof in the code any more. Search the repo for where the code does this now.`,
    `Then call propose_fact_change for this fact with one of: a new proof (path#phrase, the phrase copied exactly from the code; pick words that name what the code does and survive small edits, like a function or constant name, a string the user sees, or a comment, never a slice of a regular expression), new wording if the code now does something a little different, or drop: true if the product no longer does this. Give a short rationale in plain words.`,
    `Don't change anything else.`,
  ].join(" ");

type Act = { label: string; run: () => void; quiet?: boolean };
type RowCtx = { product: string; actions: GateActions; run: (work: () => Promise<unknown>) => void };

const factActs = (t: GateItem, c: RowCtx): Act[] => {
  const claim = t.ref?.claim ?? "";
  const drop: Act = { label: "Drop it", run: () => c.run(() => api.dropClaim(c.product, claim)), quiet: true };
  if (t.id.startsWith("fact-lost-")) return [{ label: "Ask Claude to fix it", run: () => c.actions.ask(proofAsk(claim), "Fix this fact") }, drop];
  return [{ label: "It's true", run: () => c.run(() => api.confirmClaim(c.product, claim)) }, drop];
};

const findActs = (signal: number, c: RowCtx): Act[] => [
  { label: "Write a reply", run: () => c.actions.ask(replyAsk(signal), "Write a reply") },
  { label: "Not for us", run: () => c.run(() => api.dismiss([signal], "Not for us")), quiet: true },
];
const proposalActs = (id: number, c: RowCtx): Act[] => [
  { label: "Accept", run: () => c.run(() => api.decide(id, "accepted")) },
  { label: "Reject", run: () => c.run(() => api.decide(id, "rejected")), quiet: true },
];

const copyLabel = (t: GateItem): string => {
  if (t.kind === "alert") return "Fix the words";
  return t.title.startsWith("Read") ? "Read" : "Open";
};

// Each kind of thing that waits, and what you can do about it.
const assetActs = (t: GateItem, c: RowCtx): Act[] => (t.ref?.asset ? [{ label: copyLabel(t), run: () => c.actions.openAsset(t.ref?.asset ?? "") }] : []);
const ACTS: Record<GateKind, (t: GateItem, c: RowCtx) => Act[]> = {
  // The call itself is made on the bet card (keep and scale, test longer, kill it), with its keys.
  call: (_t, c) => [{ label: "Make the call", run: c.actions.bet }],
  bet: (_t, c) => [{ label: "Write it", run: c.actions.bet }],
  copy: assetActs,
  alert: assetActs,
  fact: (t, c) => (t.ref?.claim ? factActs(t, c) : []),
  ship: (_t, c) => [{ label: "Write it up", run: c.actions.ship }],
  find: (t, c) => (t.ref?.signal === undefined ? [] : findActs(t.ref.signal, c)),
  proposal: (t, c) => (t.ref?.proposal === undefined ? [] : proposalActs(t.ref.proposal, c)),
  setup: (_t, c) => [{ label: "Turn it on", run: () => c.run(() => api.commitCheck(c.product)) }],
  advice: (t, c) => {
    const dismiss = () => c.run(() => api.doneAdvice(c.product));
    return t.id === "advice-taken" ? [{ label: "Done", run: dismiss }] : [{ label: "Take it", run: () => c.run(() => api.adoptAdvice(c.product)) }, { label: "Dismiss", run: dismiss, quiet: true }];
  },
};

export function Gate({ product, items, actions, onChanged }: { product: string; items: GateItem[]; actions: GateActions; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    work()
      .then(onChanged, (e: unknown) => setError(messageOf(e)))
      .finally(() => setBusy(false));
  };
  const ctx: RowCtx = { product, actions, run };
  if (items.length === 0) return <p className="px-2 text-xs text-muted-foreground">Nothing waits on you.</p>;
  return (
    <div className="space-y-2">
      <ol className="space-y-1" aria-label="Waiting on you, most pressing first">
        {items.map((t, i) => (
          <li key={t.id} className="space-y-2 rounded-[10px] px-2 py-2 hover:bg-muted/40">
            <Title item={t} onShow={actions.showCard} />
            <div className="flex flex-wrap gap-1.5 pl-6">
              {ACTS[t.kind](t, ctx).map((a, j) => (
                <Button key={a.label} size="sm" variant={mainVariant(a, i + j)} disabled={busy} onClick={a.run}>
                  {a.label}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="px-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

const mainVariant = (a: Act, at: number): "default" | "outline" | "ghost" => {
  if (a.quiet) return "ghost";
  return at === 0 ? "default" : "outline";
};

function Title({ item: t, onShow }: { item: GateItem; onShow: (id: string) => void }) {
  const Icon = ICON[t.kind];
  const card = t.ref?.card;
  const text = (
    <span className="min-w-0 flex-1">
      <span className="block text-[13px] leading-snug font-medium break-words text-foreground">{t.title}</span>
      {t.sub && <span className="line-clamp-2 block text-xs text-muted-foreground">{t.sub}</span>}
    </span>
  );
  return (
    <div className="flex items-start gap-2">
      <Icon className={cn("mt-0.5 size-4 shrink-0", TONE[t.kind] ?? "text-muted-foreground")} aria-hidden="true" />
      {card ? (
        <button type="button" onClick={() => onShow(card)} className="min-w-0 flex-1 rounded-item text-left outline-none focus-visible:ring-2 focus-visible:ring-selection">
          {text}
        </button>
      ) : (
        text
      )}
    </div>
  );
}
