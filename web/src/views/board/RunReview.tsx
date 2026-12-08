// One run, reviewed as one (docs/explorations/visual-canvas.md, section 3): what it changed on the board
// with the words before and after, the proposals it filed with their ripple through the copy that names
// the value, the copy it suggested drawn in its frame, and the code changes it proposed with their pull
// request. Keep and Undo for the whole run sit at the foot. Approving copy, accepting a proposal and
// merging stay where they are: each row links there.

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import type { CopyCard } from "@core/cards.ts";
import { FRAME_SIZE } from "@core/cards.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { agoWords, api, type RunReview } from "@/lib/api";

// How long ago the run last wrote; against a fixed clock in the gallery.
const since = (at: string, now?: number): string => {
  if (now === undefined) return agoWords(at);
  const m = Math.max(0, Math.round((now - Date.parse(at)) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
};
import { cn } from "@/lib/utils";
import { LensFace } from "../story/lens";

type Actions = {
  // Jump to a card on the board.
  onCard: (id: string) => void;
  // Open a waiting item in the Inbox: where copy is approved, a proposal decided, a change started.
  onInbox: (id: string) => void;
  onKeep: () => void;
  onUndo: () => void;
  busy: boolean;
};

const STATUS_WORDS: Record<string, string> = { open: "Waiting on you", accepted: "Accepted", rejected: "Rejected", proposed: "Waiting on you to start it", running: "Being prepared", waiting: "Waiting on your merge", merged: "Merged", failed: "Couldn't prepare", closed: "Closed without merging", dismissed: "Let go" };

function Part({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (!count) return null;
  return (
    <section aria-label={title} className="space-y-2.5">
      <h3 className="flex items-baseline gap-2 text-sm text-muted-foreground">
        {title}
        <span className="text-xs tabular-nums">{count}</span>
      </h3>
      {children}
    </section>
  );
}

// Words before and after, line by line: a line that went is struck through, a new one is in ink, and a
// line both say stays quiet, said once.
function Words({ was, now }: { was: string | null; now: string | null }) {
  const before = was === null || was === "" ? [] : was.split("\n");
  const after = now === null || now === "" ? [] : now.split("\n");
  if (!before.length && !after.length) return null;
  const kept = new Set(before.filter((l) => after.includes(l)));
  const gone = before.filter((l) => !kept.has(l));
  return (
    <div className="space-y-0.5 text-[13px] leading-snug whitespace-pre-wrap">
      {gone.map((l, i) => (
        <p key={`was-${i}`} className={cn("text-muted-foreground", now !== null && "line-through decoration-muted-foreground/50")}>
          {l || "(no words)"}
        </p>
      ))}
      {after.map((l, i) => (
        <p key={`now-${i}`} className={kept.has(l) && was !== null ? "text-muted-foreground" : "text-foreground"}>
          {l || "(no words)"}
        </p>
      ))}
    </div>
  );
}

// Words without their first line when that line is the card's name.
const beyond = (words: string, name: string): string => {
  const [head, ...rest] = words.split("\n");
  return head === name ? rest.join("\n") : words;
};

const VERB = { added: ["Added", "bg-success"], changed: ["Changed", "bg-selection"], removed: ["Removed", "bg-destructive"] } as const;

function Board({ review, onCard }: { review: RunReview; onCard: (id: string) => void }) {
  const b = review.board;
  const rows = (["added", "changed", "removed"] as const).flatMap((k) => b[k].map((c) => ({ k, c })));
  const count = rows.length + b.moved.length + b.lines.length;
  return (
    <Part title="On the board" count={count}>
      <ul className="divide-y divide-border rounded-tile ring-1 ring-border">
        {rows.map(({ k, c }) => (
          <li key={`${k}-${c.id}`} className="space-y-1.5 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <span className={cn("size-1.5 shrink-0 rounded-full", VERB[k][1])} aria-hidden="true" />
              <span className="text-muted-foreground">{VERB[k][0]}</span>
              <button type="button" disabled={k === "removed"} onClick={() => onCard(c.id)} className="min-w-0 truncate font-medium text-foreground outline-none hover:underline focus-visible:underline disabled:no-underline">
                {c.label}
              </button>
            </div>
            {/* The name is already said above: the words show what's beyond it, or what it was. */}
            <Words was={c.was === null ? null : beyond(c.was, c.label)} now={c.now === null ? null : beyond(c.now, c.label)} />
          </li>
        ))}
        {b.moved.length > 0 && (
          <li className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
            <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40" aria-hidden="true" />
            Moved {b.moved.length === 1 ? "" : `${b.moved.length} cards: `}
            {b.moved.slice(0, 4).map((m, i) => (
              <button key={m.id} type="button" onClick={() => onCard(m.id)} className="truncate text-foreground outline-none hover:underline focus-visible:underline">
                {m.label}
                {i < Math.min(b.moved.length, 4) - 1 ? "," : ""}
              </button>
            ))}
            {b.moved.length > 4 && <span>+{b.moved.length - 4}</span>}
          </li>
        )}
        {b.lines.map((l) => (
          <li key={`${l.from}-${l.to}-${l.drawn}`} className="space-y-1 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-1.5 text-xs">
              <span className={cn("size-1.5 shrink-0 rounded-full", l.drawn ? (l.label === "conflicts" ? "bg-destructive" : l.label === "opening" ? "bg-success" : "bg-selection") : "bg-muted-foreground/40")} aria-hidden="true" />
              <span className="text-muted-foreground">{l.drawn ? (l.label ? `Line, ${l.label}` : "Link") : "Took away a line"}</span>
              <button type="button" onClick={() => onCard(l.from)} className="min-w-0 truncate text-foreground outline-none hover:underline focus-visible:underline">
                {l.fromLabel}
              </button>
              <ArrowRight className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              <button type="button" onClick={() => onCard(l.to)} className="min-w-0 truncate text-foreground outline-none hover:underline focus-visible:underline">
                {l.toLabel}
              </button>
            </div>
            {l.says && <p className="text-[13px] text-foreground">“{l.says}”</p>}
          </li>
        ))}
      </ul>
    </Part>
  );
}

function Proposals({ review, onInbox }: { review: RunReview; onInbox: (id: string) => void }) {
  return (
    <Part title="Proposed changes" count={review.proposals.length}>
      <div className="space-y-2.5">
        {review.proposals.map((p) => (
          <article key={p.id} aria-label={`Proposal: ${p.title}`} className="space-y-2.5 rounded-tile px-3 py-2.5 ring-1 ring-border">
            <header className="flex items-baseline gap-2">
              <h4 className="min-w-0 flex-1 text-sm font-medium text-foreground">{p.title}</h4>
              <span className="shrink-0 text-xs text-muted-foreground">{STATUS_WORDS[p.status] ?? p.status}</span>
            </header>
            {p.changes.map((c, i) => (
              <div key={i} className="grid grid-cols-[72px_1fr] gap-x-3 text-[13px]">
                <span className="text-muted-foreground">{c.what}</span>
                <Words was={c.was || null} now={c.now} />
              </div>
            ))}
            {p.rationale && <p className="text-xs leading-relaxed text-muted-foreground">{p.rationale}</p>}
            {p.ripple && p.ripple.copy.length > 0 && (
              <div className="space-y-2 border-t border-border pt-2.5">
                <p className="text-xs text-muted-foreground">
                  Reads differently in {p.ripple.copy.length} piece{p.ripple.copy.length === 1 ? "" : "s"} of copy
                </p>
                <ul className="space-y-2">
                  {p.ripple.copy.map((r) => (
                    <li key={r.asset} className="space-y-1 rounded-item bg-surface px-2.5 py-2">
                      <p className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-mono">{r.asset}</span>
                        {r.lapses && <span className="text-warning">its approval lapses</span>}
                        {r.fit?.cut.some((c) => c.over) && <span className="text-warning">too long for its frame</span>}
                      </p>
                      <Words was={r.was} now={r.now} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {p.status === "open" && (
              <Button size="sm" variant="ghost" className="-ml-2 h-7 px-2 text-xs" onClick={() => onInbox(p.inbox)}>
                Decide it in the Inbox
              </Button>
            )}
          </article>
        ))}
      </div>
    </Part>
  );
}

// The copy as a card on the board would show it, at the frame's width.
const asCard = (c: RunReview["copy"][number]): CopyCard => ({ id: c.card ?? c.asset, at: [0, 0], pinned: false, by: "claude", flags: [], kind: "copy", asset: c.asset, frame: c.frame, title: c.title, shown: c.shown, fit: c.fit, state: "suggested" });

function Copy({ review, onInbox }: { review: RunReview; onInbox: (id: string) => void }) {
  return (
    <Part title="Suggested copy" count={review.copy.length}>
      <div className="space-y-3">
        {review.copy.map((c) => (
          <article key={c.asset} aria-label={`Suggested copy: ${c.title}`} className="space-y-2">
            <div className="overflow-hidden rounded-panel bg-background shadow-card ring-1 ring-border/60" style={{ maxWidth: FRAME_SIZE[c.frame][0] }}>
              <LensFace card={asCard(c)} />
            </div>
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">{c.why}</p>
              <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" onClick={() => onInbox(c.inbox)}>
                Read it to approve
              </Button>
            </div>
          </article>
        ))}
      </div>
    </Part>
  );
}

function Code({ review, onInbox }: { review: RunReview; onInbox: (id: string) => void }) {
  return (
    <Part title="Code changes" count={review.code.length}>
      <ul className="divide-y divide-border rounded-tile ring-1 ring-border">
        {review.code.map((c) => (
          <li key={c.id} className="flex items-center gap-2 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-foreground">{c.title}</p>
              <p className="text-xs text-muted-foreground">{STATUS_WORDS[c.status] ?? c.status}</p>
            </div>
            {c.pr ? (
              <a href={c.pr} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs text-foreground outline-none hover:underline focus-visible:underline">
                Pull request
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            ) : (
              <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" onClick={() => onInbox(c.inbox)}>
                Open in the Inbox
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Part>
  );
}

// The sheet's body, given the review: the gallery shows it with a fixture.
export function RunReviewBody({ review, onCard, onInbox, onKeep, onUndo, busy, now }: { review: RunReview; now?: number } & Actions) {
  const r = review.run;
  const empty = !review.board.added.length && !review.board.changed.length && !review.board.removed.length && !review.board.moved.length && !review.board.lines.length && !review.proposals.length && !review.copy.length && !review.code.length;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pt-1 pb-6">
        <header className="space-y-1">
          <p className="text-sm font-medium text-foreground">{r.prompt ? `“${r.prompt}”` : "No prompt named"}</p>
          <p className="text-xs text-muted-foreground">
            {r.agent} · {r.changes.length} change{r.changes.length === 1 ? "" : "s"} to the board · {since(r.lastAt, now)}
          </p>
        </header>
        {empty && <p className="text-sm text-muted-foreground">Nothing from this run is left to look at.</p>}
        <Board review={review} onCard={onCard} />
        <Proposals review={review} onInbox={onInbox} />
        <Copy review={review} onInbox={onInbox} />
        <Code review={review} onInbox={onInbox} />
      </div>
      <footer className="flex items-center gap-2 border-t border-border px-5 py-3">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">{r.settled || !r.changes.length ? "Its board changes are kept." : "Copy, proposals and code changes are decided one by one where they wait."}</p>
        {!r.settled && r.changes.length > 0 && (
          <>
            <Button size="sm" variant="ghost" onClick={onUndo} disabled={busy}>
              Undo the run
            </Button>
            <Button size="sm" onClick={onKeep} disabled={busy}>
              Keep the run
            </Button>
          </>
        )}
      </footer>
    </div>
  );
}

// The sheet, reading the run's review when it opens and again when the run changes.
export function RunReviewSheet({ product, run, version, onClose, ...actions }: { product: string; run: string | null; version: string; onClose: () => void } & Actions) {
  const q = useQuery({ queryKey: ["run-review", product, run, version], queryFn: () => api.runReview(product, run ?? ""), enabled: run !== null });
  return (
    <Sheet open={run !== null} onOpenChange={(o) => !o && onClose()} title="Review the run" className="max-w-xl">
      {q.data ? (
        <RunReviewBody review={q.data} {...actions} />
      ) : q.error ? (
        <div className="p-5">
          <ErrorState message={q.error instanceof Error ? q.error.message : "Couldn't read the run."} onRetry={() => void q.refetch()} />
        </div>
      ) : (
        <div className="space-y-3 p-5">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}
    </Sheet>
  );
}
