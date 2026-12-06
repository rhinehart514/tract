// The inspector: whatever is selected, in full, with your conversation with Claude about it and
// the box to ask the next thing. A card (what it is, whether it's working, the next step, its
// proof, its copy), a note, several cards, a piece of copy, or with nothing selected the GTM
// itself: its bet. The right panel on wide screens; a sheet on a phone.

import type { RefObject } from "react";
import { useState } from "react";
import { unquote } from "@core/claimtext.ts";
import { suggestBet } from "@core/dates.ts";
import { shortLine } from "@core/outcomes.ts";
import type { AgentRequest, ArchNode, Asset, AssetKind, Bet, Claim, Offer, Workspace } from "@core/types.ts";
import { BetCard } from "@/components/patterns/Bet";
import { ResultsPull } from "@/components/patterns/ResultsPull";
import type { CanvasHandle } from "@/components/signature/FreeCanvas";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn, dateOf, messageOf, plural } from "@/lib/utils";
import { AskBox, Conversation } from "../Conversation";
import { AddCopy } from "../board/parts";
import { ADD_KINDS, AssetChip, AssetPanel, KIND_LABEL } from "../story/AssetPanel";
import { BetSentence } from "../story/BetSentence";
import { CardPanel, type CardEdits } from "../story/CardPanel";
import { NEW_LABEL, nextFor } from "../story/plain";
import { idsOf, NONE, type AgentChange, type Board, type Sel } from "./hooks";

// Everything a product page's panels need, built once by ProductView.
export type Ctx = {
  ws: Workspace;
  offer: Offer | null;
  bet: Bet | null;
  gtm: string;
  proofs: Map<string, Claim[]>;
  board: Board;
  agent: AgentChange;
  sel: Sel;
  select: (s: Sel) => void;
  // Ask Claude about these cards: `asked` is what you see, the instruction what Claude is told.
  ask: (cards: string[], instruction: string, asked: string) => Promise<void>;
  busy: boolean;
  // Copy an open alert says carries a fact that's no longer true.
  untrue: ReadonlySet<string>;
  startCopy: (kind: AssetKind, card: string | null) => void;
  reload: () => void;
  fail: (m: string) => void;
  onTools: () => void;
  canvas: RefObject<CanvasHandle | null>;
};

const nodeOf = (c: Ctx, id: string | undefined): ArchNode | undefined => c.ws.architecture.nodes.find((n) => n.id === id);
const assetOf = (c: Ctx): Asset | undefined => {
  const sel = c.sel;
  return sel.kind === "copy" ? c.ws.assets.find((a) => a.id === sel.id) : undefined;
};

// What the panel is about, in a few words: its tab and its name for screen readers.
export const titleOf = (c: Ctx): { tab: string; name: string } => {
  const ids = idsOf(c.sel);
  const one = ids.length === 1 ? nodeOf(c, ids[0]) : undefined;
  const asset = assetOf(c);
  if (asset) return { tab: "Copy", name: asset.title || KIND_LABEL[asset.kind] };
  if (one?.kind === "note") return { tab: "Note", name: "Note" };
  if (one) return { tab: "Card", name: one.label };
  return ids.length > 1 ? { tab: `${ids.length} cards`, name: plural(ids.length, "card") } : { tab: "GTM", name: c.gtm };
};

// What a conversation is about: the whole GTM, one card, several together, or one piece of copy.
const talkOf = (c: Ctx): AgentRequest[] => {
  const asset = assetOf(c);
  if (asset) return c.ws.requests.filter((r) => r.instruction.includes(`"${asset.id}"`));
  const ids = idsOf(c.sel);
  if (ids.length === 0) return c.ws.requests.filter((r) => r.selection.length === 0);
  if (ids.length === 1) return c.ws.requests.filter((r) => r.selection.includes(ids[0] ?? ""));
  return c.ws.requests.filter((r) => r.selection.length > 1 && r.selection.every((id) => ids.includes(id)));
};

export function Inspector({ c, className }: { c: Ctx; className?: string }) {
  const asset = assetOf(c);
  const ids = idsOf(c.sel);
  const placeholder = c.sel.kind === "none" ? `Ask about ${c.gtm}` : `Ask about ${titleOf(c).name}`;
  const onAsk = (text: string) => (asset ? c.ask(asset.card ? [asset.card] : [], `About the copy "${asset.id}" (get_assets): ${text}`, text) : c.ask(ids, text, text));
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4" data-scroll>
        <Body c={c} />
        <Conversation requests={talkOf(c)} nodes={c.ws.architecture.nodes} runner={c.ws.runner} onChanged={c.reload} onError={c.fail} />
      </div>
      <AskBox placeholder={placeholder} working={c.busy} onAsk={onAsk} />
    </div>
  );
}

function Body({ c }: { c: Ctx }) {
  const ids = idsOf(c.sel);
  const asset = assetOf(c);
  if (asset) return <CopyBody c={c} asset={asset} />;
  if (ids.length > 1) return <ManyBody c={c} ids={ids} />;
  const node = nodeOf(c, ids[0]);
  if (!node)
    return (
      <>
        <GtmBody c={c} />
        <LooseCopy c={c} />
      </>
    );
  return node.kind === "note" ? <NoteBody c={c} node={node} /> : <CardBody c={c} node={node} />;
}

// What came back by ref for a piece of copy, in one quiet line ("31 visits · $98"); null when nothing did.
const shortOf = (c: Ctx, id: string): string | null => {
  const r = c.ws.results[id];
  return r ? shortLine(r.totals) : null;
};

// Copy chips: each opens its copy in this panel; what came back by ref shows on it.
export function Chips({ c, assets }: { c: Ctx; assets: Asset[] }) {
  if (!assets.length) return null;
  const open = c.sel.kind === "copy" ? c.sel.id : null;
  return (
    <ul className="space-y-1.5">
      {assets.map((a) => (
        <li key={a.id}>
          <AssetChip asset={a} open={open === a.id} untrue={c.untrue.has(a.id)} results={shortOf(c, a.id)} onOpen={() => c.select(open === a.id ? NONE : { kind: "copy", id: a.id })} />
        </li>
      ))}
    </ul>
  );
}

function CopyBody({ c, asset }: { c: Ctx; asset: Asset }) {
  const card = nodeOf(c, asset.card ?? undefined);
  const pv = card?.url ? c.ws.previews.find((x) => x.url === card.url) : undefined;
  return <AssetPanel key={asset.id} product={c.ws.product} asset={asset} cardLabel={card?.label ?? null} live={card?.url && pv ? { url: card.url, title: pv.title, description: pv.description } : null} untrue={c.untrue.has(asset.id)} results={c.ws.results[asset.id]?.line ?? null} requests={c.ws.requests} onAsk={(i, asked) => void c.ask(asset.card ? [asset.card] : [], i, asked)} onChanged={c.reload} onDeleted={() => c.select(NONE)} />;
}

function CardBody({ c, node: n }: { c: Ctx; node: ArchNode }) {
  const proofs = c.proofs.get(n.id) ?? [];
  const p = c.ws.product;
  const name = unquote(n.label);
  const edits: CardEdits = {
    edit: () => c.select({ kind: "edit", id: n.id }),
    setStatus: (status) => c.board.patch(n.id, { status }, `Status of “${name}”`),
    setLink: (url) => {
      c.board.patch(n.id, { url: url ?? undefined }, url ? `Linked “${name}” to its page` : `Took the link off “${name}”`);
      if (url) api.preview(url).then(c.reload, (e: unknown) => c.fail(`Saved the link, but couldn't reach the page: ${messageOf(e)}`));
    },
    checkLive: (url) => api.preview(url).then(c.reload),
    addSaid: (quote, source) => api.addSaid(p, { card: n.id, quote, source }).then(c.reload),
    removeSaid: (id) => api.removeSaid(p, id, n.id).then(c.reload),
    confirm: (claim) => api.confirmClaim(p, claim).then(c.reload),
    remove: () => {
      c.board.remove([n.id]);
      c.select(NONE);
    },
  };
  const copy = (
    <section aria-label="Copy for this card" className="space-y-2">
      <Chips c={c} assets={c.ws.assets.filter((a) => a.card === n.id)} />
      <AddCopy kinds={ADD_KINDS} onAdd={(k) => c.startCopy(k, n.id)} />
    </section>
  );
  return <CardPanel key={n.id} node={n} ws={c.ws} proofs={proofs} next={nextFor(n, c.ws, c.bet, proofs)} ask={(i, asked) => void c.ask([n.id], i, asked)} busy={c.busy} edits={edits} onTools={c.onTools} copy={copy} />;
}

// A sticky note: its words, and one button that hands them to Claude.
function NoteBody({ c, node: n }: { c: Ctx; node: ArchNode }) {
  const empty = n.label === NEW_LABEL.note;
  return (
    <div className="space-y-3">
      <p className={cn("text-sm whitespace-pre-wrap", empty ? "text-muted-foreground" : "text-foreground")}>{empty ? "Empty note" : n.label}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={c.busy || empty} onClick={() => void c.ask([n.id], `A note on the board says: "${n.label}". Do what it asks, or answer it, using the board, the facts and the code. Change the board or suggest copy if that's what it takes.`, n.label)}>
          Send to Claude
        </Button>
        <Button size="sm" variant="ghost" onClick={() => c.select({ kind: "edit", id: n.id })}>
          Edit
        </Button>
        <Button size="sm" variant="ghost" onClick={() => c.board.remove([n.id])}>
          Delete
        </Button>
      </div>
    </div>
  );
}

function ManyBody({ c, ids }: { c: Ctx; ids: string[] }) {
  return (
    <section className="space-y-3">
      <ul className="flex flex-wrap gap-1.5">
        {ids.map((id) => (
          <li key={id} className="max-w-[150px] truncate rounded-[6px] bg-selection/10 px-2 py-0.5 text-xs text-foreground">
            {nodeOf(c, id)?.label ?? id}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => c.canvas.current?.frame()}>
          Frame them
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          onClick={() => {
            c.board.remove(ids);
            c.select(NONE);
          }}
        >
          Delete {ids.length}
        </Button>
      </div>
    </section>
  );
}

// Results can come back once copy went out, or once they did: then the bet card offers to pull them.
const pulledOnce = (ws: Workspace): boolean => Boolean(ws.pulls.last || ws.betCount || ws.assets.some((a) => a.published || a.delivered));

// With nothing selected: the GTM's bet. Written as one sentence (with a starting bet from the
// file's buyer and price to accept), then the card that counts it and makes the call.
function GtmBody({ c }: { c: Ctx }) {
  const [editing, setEditing] = useState(false);
  const [now] = useState(() => new Date());
  const bet = c.bet;
  // Every number a connected tool reports, once per label: what a bet can count itself from.
  const counters = [...new Map(Object.values(c.ws.readings).flat().map((r) => [r.label.toLowerCase(), { label: r.label, value: r.value, source: r.source }])).values()];
  if (bet && !editing && (bet.says || bet.test?.pass))
    return (
      <BetCard key={`${c.ws.product}/${c.ws.page}`} product={c.ws.product} bet={bet} gtm={c.gtm} onChanged={c.reload} onEdit={() => setEditing(true)} counters={counters} byRef={c.ws.betCount}>
        {pulledOnce(c.ws) ? <ResultsPull product={c.ws.product} pulls={c.ws.pulls} onPulled={c.reload} /> : null}
      </BetCard>
    );
  const suggested = c.offer && !bet?.says ? suggestBet(c.offer, now) : null;
  return (
    <section aria-label="Write the bet" className="space-y-2 rounded-[18px] bg-background p-4 shadow-card ring-1 ring-border/60">
      <h3 className="text-sm font-semibold">{bet?.says ? "Change the bet" : `What is ${c.gtm} betting on?`}</h3>
      {suggested && (
        <div className="space-y-2.5 rounded-tile bg-surface p-3 ring-1 ring-border">
          <p className="text-xs text-muted-foreground">From your file</p>
          <p className="text-sm text-foreground">
            {suggested.says}. Stop if fewer than {suggested.test.pass} by {dateOf(suggested.test.by)}.
          </p>
          <Button size="sm" onClick={() => void api.setBet(c.ws.product, { stage: "testing", says: suggested.says, test: suggested.test, primary: "", log: [] }).then(c.reload, (e: unknown) => c.fail(messageOf(e)))}>
            Use this bet
          </Button>
        </div>
      )}
      <BetSentence key={`${c.ws.product}/${c.ws.page}`} product={c.ws.product} bet={bet} onSaved={c.reload} />
      {editing && (
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          Done
        </Button>
      )}
    </section>
  );
}

// Copy that belongs to no card on this GTM, and starting new copy.
function LooseCopy({ c }: { c: Ctx }) {
  const nodes = c.ws.architecture.nodes;
  return (
    <section aria-label="Copy" className="space-y-2">
      <h3 className="text-xs font-medium text-muted-foreground">Copy</h3>
      <Chips c={c} assets={c.ws.assets.filter((a) => !a.card || !nodes.some((n) => n.id === a.card))} />
      <AddCopy kinds={ADD_KINDS} onAdd={(k) => c.startCopy(k, null)} />
    </section>
  );
}
