// What Tract reads from the real world for a product, and how it shows: the product's pages (their
// picture, and every sentence that states a fact with its proof), its rivals' pages and what changed
// on them. The board's cards lead with this at a glance; the inspector shows the detail of one.
//
// In the detail, picking a sentence opens its proof under it: where it's said, what proves it, and
// your one action (It's true, Fix wording, Drop). Claude's new words for a fact show in place as a
// tracked change with Keep and Undo.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { diffLines } from "@core/diff.ts";
import { proofOf, type Proof, type ThingPage, type ThingRival, type Things } from "@core/things.ts";
import type { Claim, Offer, Workspace } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const claimRef = (id: string) => `claim:${id}`;

const day = (iso: string) => new Date(iso.length > 10 ? iso : `${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// The real things of a product: read again shortly while a page is being read or its picture taken.
export function useThings(product: string) {
  return useQuery({
    queryKey: keys.things(product),
    queryFn: () => api.things(product),
    refetchInterval: (q) => {
      const t = q.state.data;
      const pending = t && [...t.pages, ...t.rivals].some((p) => p.url && ((!p.snapshot && !p.error) || (p.snapshot && !p.shot && p.shotNote === "Taking the page's picture.")));
      return pending ? 4000 : false;
    },
  });
}

// A page's facts, counted: how many it states, how many are proven, how many wait on you.
export const factsOn = (p: ThingPage, claims: Claim[]): { all: number; proven: number; open: number } => {
  const facts = [...new Set(p.sentences.flatMap((s) => s.claims))].flatMap((id) => claims.filter((c) => c.id === id));
  const proven = facts.filter((c) => {
    const pr = proofOf(c);
    return pr.confirmed && (pr.state === "code" || pr.state === "page");
  }).length;
  return { all: facts.length, proven, open: facts.length - proven };
};

// The picture Tract took of a page, else its share image.
export const pictureOfPage = (p: { shot: ThingPage["shot"]; url: string | null }, ws: Workspace): string | null =>
  p.shot ? api.shotUrl(p.shot.id) : p.url ? (ws.previews.find((x) => x.url === p.url)?.image ?? null) : null;

// Claude's edit in place, word by word: struck words go, words in the selection blue come in.
export function Tracked({ from, to, className }: { from: string; to: string; className?: string }) {
  const parts = diffLines(from.trim().split(/\s+/).join("\n"), to.trim().split(/\s+/).join("\n")).lines;
  const runs: { op: string; text: string }[] = [];
  for (const p of parts) {
    const last = runs.at(-1);
    if (last && last.op === p.op) last.text += ` ${p.text}`;
    else runs.push({ op: p.op, text: p.text });
  }
  return (
    <span className={className}>
      {runs.map((r, i) => (
        <span key={i}>
          {i > 0 && " "}
          {r.op === "del" ? <del className="text-muted-foreground decoration-muted-foreground/70">{r.text}</del> : r.op === "add" ? <ins className="text-selection-ink no-underline">{r.text}</ins> : r.text}
        </span>
      ))}
    </span>
  );
}

const RULE: Record<Proof["state"], string> = { code: "border-success", page: "border-success", docs: "border-warning", stale: "border-warning", removed: "border-destructive", unchecked: "border-border", none: "border-border" };
const DOT: Record<Proof["state"], string> = { code: "bg-success", page: "bg-success", docs: "bg-warning", stale: "bg-warning", removed: "bg-destructive", unchecked: "bg-muted-foreground/50", none: "bg-muted-foreground/50" };
const TONE: Record<Proof["state"], string> = { code: "text-muted-foreground", page: "text-muted-foreground", docs: "text-warning-ink", stale: "text-warning-ink", removed: "text-destructive", unchecked: "text-muted-foreground", none: "text-muted-foreground" };

// The proof under a sentence: where, what it said, and its state.
export function ProofLine({ claim, compact = false }: { claim: Claim; compact?: boolean }) {
  const p = proofOf(claim);
  const quote = p.state === "code" || p.state === "page" ? (claim.confirmedExcerpt ?? claim.currentExcerpt) : null;
  const steady = p.confirmed && (p.state === "code" || p.state === "page") && claim.confirmedExcerpt && claim.currentExcerpt === claim.confirmedExcerpt;
  return (
    <div className={cn("mt-1.5 border-l-2 pl-3", RULE[p.state])}>
      {p.where && <p className="truncate font-mono text-xs text-muted-foreground">{p.where}</p>}
      {quote && !compact && <p className="line-clamp-2 text-xs text-muted-foreground">“{quote}”</p>}
      <p className={cn("flex items-center gap-1.5 text-xs", TONE[p.state])}>
        <span className={cn("size-1.5 shrink-0 rounded-full", DOT[p.state])} aria-hidden="true" />
        {p.says}
        {steady ? " · unchanged since" : ""}
      </p>
    </div>
  );
}

// A page in the inspector: its picture, then each sentence that states a fact. Pick one for its proof.
export function PageDetail({ ws, offer, page, things, onAsk, onReload }: { ws: Workspace; offer: Offer | null; page: ThingPage; things: Things; onAsk: (ids: string[], instruction: string, asked: string) => Promise<unknown>; onReload: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const claims = offer?.claims ?? [];
  const claimOf = (id: string) => claims.find((c) => c.id === id);
  const editOf = (id: string) => things.edits.find((e) => e.claim === id);
  const picture = pictureOfPage(page, ws);
  const run = (what: string, p: Promise<unknown>, done: string) => {
    setBusy(what);
    void p
      .then(
        () => {
          toast.show(done);
          void qc.invalidateQueries({ queryKey: keys.things(ws.product) });
          void qc.invalidateQueries({ queryKey: keys.offer(ws.product) });
          onReload();
        },
        (e: Error) => toast.show(e.message),
      )
      .finally(() => setBusy(null));
  };
  const proof = (c: Claim, sentence: string) => {
    const p = proofOf(c);
    const edit = editOf(c.id);
    const yes = p.state === "docs" || p.state === "stale" || ((p.state === "code" || p.state === "page") && !p.confirmed);
    const fix = () =>
      void onAsk(
        [claimRef(c.id), page.card],
        `Fix the wording of this sentence on ${page.url}: “${sentence}”. It states the fact "${c.id}" (“${c.text}”). Make it say only what the proof backs, in the product's own voice. Find where the sentence lives in the repo and say which file and line; if the fact's own words should change, call propose_claim_change. Don't publish anything.`,
        "Fix wording",
      ).then(() => toast.show("Claude: fix wording"));
    return (
      <div className="mt-2 space-y-2 rounded-tile bg-surface p-3 ring-1 ring-border">
        <p className="text-sm text-foreground">{edit ? <Tracked from={c.text} to={edit.text} /> : c.text}</p>
        {p.where ? <p className="font-mono text-xs break-all text-muted-foreground">{p.where}</p> : <p className="text-xs text-muted-foreground">No proof</p>}
        {(c.currentExcerpt ?? c.confirmedExcerpt) && <p className={cn("border-l-2 pl-2.5 text-xs text-muted-foreground", RULE[p.state])}>“{c.currentExcerpt ?? c.confirmedExcerpt}”</p>}
        {edit && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-selection" aria-hidden="true" />
            Claude suggests new words
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          {edit ? (
            <>
              <Button size="sm" disabled={busy !== null} onClick={() => run(`edit-${edit.proposal}`, api.decide(edit.proposal, "accepted"), "Kept Claude's words")}>
                Keep edit
              </Button>
              <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => run(`edit-${edit.proposal}`, api.decide(edit.proposal, "rejected"), "Undid Claude's words")}>
                Undo
              </Button>
            </>
          ) : (
            yes && (
              <Button size="sm" disabled={busy !== null} onClick={() => run(`yes-${c.id}`, api.confirmClaim(ws.product, c.id), "Confirmed")}>
                {p.state === "stale" ? "Confirm new proof" : "It's true"}
              </Button>
            )
          )}
          <Button size="sm" variant="secondary" disabled={busy !== null} onClick={fix}>
            Fix wording
          </Button>
          {!edit && (
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => run(`drop-${c.id}`, api.dropClaim(ws.product, c.id), "Dropped. It's kept in the file's history.")}>
              Drop
            </Button>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="space-y-3">
      {picture && <img src={picture} alt={`${page.label}, as it looks`} draggable={false} className="block aspect-[16/10] w-full rounded-tile object-cover object-top outline-1 -outline-offset-1 outline-black/10" />}
      {page.error ? (
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {`Couldn't read it${page.checkedAt ? ` ${day(page.checkedAt)}` : ""}.`}
          <Button size="sm" variant="ghost" className="-ml-1.5 h-7 px-2 text-xs" disabled={busy !== null} onClick={() => run("reread", api.preview(page.url), "Read it again")}>
            {busy === "reread" ? "Checking…" : "Check again"}
          </Button>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">{page.snapshot ? `Read ${day(page.snapshot.at)}` : "Reading…"}</p>
      )}
      {page.sentences.length > 0 ? (
        <ul className="space-y-1">
          {page.sentences.map((s) => {
            const first = s.claims.map(claimOf).find((c): c is Claim => Boolean(c));
            const on = open === s.text;
            return (
              <li key={s.text}>
                <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : s.text)} className={cn("-mx-2 block w-[calc(100%+1rem)] rounded-tile px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection", on ? "bg-selection/5" : "hover:bg-muted/60")}>
                  <span className="block text-sm text-foreground">{s.text}</span>
                  {first && <ProofLine claim={first} compact />}
                </button>
                {on && first && proof(first, s.text)}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No fact on it</p>
      )}
    </div>
  );
}

// A rival in the inspector: its picture, and what its page gained and lost since the last snapshot.
export function RivalDetail({ ws, rival }: { ws: Workspace; rival: ThingRival }) {
  const picture = pictureOfPage(rival, ws);
  return (
    <div className="space-y-3">
      {picture && <img src={picture} alt={`${rival.name}, as it looks`} draggable={false} className="block aspect-[16/10] w-full rounded-tile object-cover object-top outline-1 -outline-offset-1 outline-black/10" />}
      {rival.changed ? (
        <div className="space-y-1 text-sm">
          <p className="text-xs text-muted-foreground">Changed since {day(rival.changed.since)}</p>
          {rival.changed.added.map((l) => (
            <p key={`+${l}`} className="line-clamp-2 text-foreground">
              <span className="text-success-ink">+ </span>
              {l}
            </p>
          ))}
          {rival.changed.removed.map((l) => (
            <p key={`-${l}`} className="line-clamp-2 text-muted-foreground line-through">
              {l}
            </p>
          ))}
          {!rival.changed.added.length && !rival.changed.removed.length && <p className="text-muted-foreground">Small changes</p>}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{rival.snapshot ? `First read ${day(rival.snapshot.at)}` : rival.error ? "Couldn't read it" : "Reading…"}</p>
      )}
    </div>
  );
}
