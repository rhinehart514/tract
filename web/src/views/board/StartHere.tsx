// Where to start, as one widget: what waits on you, in order, a few words a row, each with its one
// action right there. The first row carries the screen's one solid button. The full wording and the
// rest of the list stay in the Inbox; a row's name opens its detail.
import { useState } from "react";
import { localDay } from "@core/dates.ts";
import type { CountProposal } from "@core/binding.ts";
import type { Bet, GateItem } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { holdDecision, saidOf } from "@/lib/held";
import { cn } from "@/lib/utils";
import { Gate, mainOf, shortOf, type GateActions, type MainAction } from "../Gate";
import { GATE_ICON } from "./Panels";

const SHOWN = 4;

type Row = { id: string; kind: GateItem["kind"]; label: string; act: MainAction | null; covers: number };

export function StartHere({ product, items, bet, proposal, actions, onChanged, onOpen, onInbox }: { product: string; items: GateItem[]; bet: Bet | null; proposal: CountProposal | null; actions: GateActions; onChanged: () => void; onOpen: (id: string) => void; onInbox: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // `said`: a decision, held a few seconds with Undo in the toast before it's sent.
  const run = (id: string, work: () => Promise<unknown>, said?: string) => {
    setError(null);
    if (said) return holdDecision(product, id, said, work, onChanged, (e) => setError(e.message));
    setBusy(id);
    work()
      .then(onChanged, (e: Error) => setError(e.message))
      .finally(() => setBusy(null));
  };
  const first = items[0];
  if (!first) return null;
  // Keep or kill has three answers: it keeps its own full row.
  if (first.kind === "call")
    return (
      <section aria-label="Start here" className="space-y-3 rounded-panel bg-background p-4 shadow-card ring-1 ring-border/60">
        <p className="text-xs text-muted-foreground">Start here</p>
        <Gate flat product={product} items={[first]} bet={bet} onChanged={onChanged} actions={actions} />
      </section>
    );
  // Facts to vouch for are one row however many there are: each needs reading, not a blind yes.
  const facts = items.slice(1).filter((t) => t.kind === "fact" && !t.id.startsWith("fact-lost-"));
  const rows: Row[] = [];
  for (const t of items.slice(1)) {
    if (facts.length > 1 && facts.includes(t)) {
      if (t === facts[0]) rows.push({ id: t.id, kind: "fact", label: `${facts.length} facts to check`, act: { label: "Check", open: () => onOpen(t.id) }, covers: facts.length });
      continue;
    }
    rows.push({ id: t.id, kind: t.kind, label: shortOf(t, bet), act: mainOf(t, product, bet), covers: 1 });
  }
  const rest = rows.slice(0, SHOWN - 1);
  const more = items.length - 1 - rest.reduce((n, r) => n + r.covers, 0);
  // Counting with nothing chosen yet: the tool Tract found, one click, or by hand.
  const binding = first.kind === "count" && first.ref?.change === undefined && bet && proposal && !bet.binding ? proposal.binding : null;
  const choose = (b: NonNullable<Bet["binding"]>) => bet && run(first.id, () => api.setBet(product, { ...bet, binding: { ...b, on: localDay() } }));
  const main = mainOf(first, product, bet);
  const Icon = GATE_ICON[first.kind];

  return (
    <section aria-label="Start here" className="rounded-panel bg-background shadow-card ring-1 ring-border/60">
      {/* No count here: the pill in the top bar is the one count of what waits. */}
      <p className="px-4 pt-3 text-xs text-muted-foreground">Start here</p>
      <div className="space-y-2.5 px-4 pt-2 pb-3.5">
        <button type="button" onClick={() => onOpen(first.id)} className="flex w-full items-start gap-2 text-left outline-none focus-visible:underline">
          <Icon className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-base leading-snug font-medium text-foreground">{binding && proposal?.step ? proposal.step : shortOf(first, bet)}</span>
        </button>
        <div className="flex flex-wrap gap-1.5">
          {binding ? (
            <>
              <Button size="sm" disabled={busy !== null} onClick={() => choose(binding)}>
                {binding.from && binding.from !== "you" ? `Count from ${binding.from}` : "Use this"}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => choose({ ...binding, from: "you" })}>
                By hand
              </Button>
            </>
          ) : (
            <>
              {main && (
                <Button size="sm" disabled={busy !== null} onClick={() => (main.run ? run(first.id, main.run, main.hold ? saidOf(main.label) : undefined) : main.open?.(actions))}>
                  {main.label === "Prepare the pull request" ? "Prepare the PR" : main.label}
                </Button>
              )}
              {first.kind === "count" && first.ref?.change !== undefined && (
                <Button size="sm" variant="ghost" onClick={actions.count}>
                  By hand
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      {rest.length > 0 && (
        <ol aria-label="Then" className="border-t border-border px-2 py-1.5">
          {rest.map((t, i) => {
            const RowIcon = GATE_ICON[t.kind];
            const act = t.act;
            return (
              <li key={t.id} className="group flex items-center gap-1 rounded-[10px] hover:bg-muted/60">
                <button type="button" onClick={() => onOpen(t.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left outline-none focus-visible:underline">
                  <span className="w-2.5 shrink-0 text-[11px] text-muted-foreground tabular-nums">{i + 2}</span>
                  <RowIcon className={cn("size-3.5 shrink-0", t.kind === "fact" ? "text-warning" : "text-muted-foreground")} aria-hidden="true" />
                  <span className="truncate text-[12.5px] text-foreground">{t.label}</span>
                </button>
                {act && (
                  <button type="button" disabled={busy !== null} onClick={() => (act.run ? run(t.id, act.run, act.hold ? saidOf(act.label) : undefined) : act.open?.(actions))} className="mr-1 h-6 shrink-0 rounded-full px-2 text-[11.5px] font-medium text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
                    {busy === t.id ? "…" : act.label}
                  </button>
                )}
              </li>
            );
          })}
          {more > 0 && (
            <li>
              <button type="button" onClick={onInbox} className="px-2 py-1 pl-[1.6rem] text-[11.5px] text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
                +{more} in the Inbox
              </button>
            </li>
          )}
        </ol>
      )}
      {error && (
        <p role="alert" className="px-4 pb-3 text-xs text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
