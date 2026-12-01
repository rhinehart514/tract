// Drafts: everything on its way out. Agent batches wait at the top for a person
// to approve the rules and spot-check samples; below, every frame by status, and
// the open frame with its account, timeline and results.

import { ArrowLeft, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CHANNEL_DEFS } from "@core/channels.ts";
import { renderCitations } from "@core/claimtext.ts";
import type { ActionBatch, Frame, FrameDetail, FrameStatus, Offer, State } from "@core/types.ts";
import { OUTCOMES } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Skeleton } from "@/components/patterns/Skeleton";
import { FrameEditor } from "@/components/signature/FrameEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ago, api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ChannelGlyph, decode, StrengthRing } from "@/lib/visual";

const GROUPS: { status: FrameStatus; label: string }[] = [
  { status: "staged", label: "Ready" },
  { status: "draft", label: "Drafts" },
  { status: "live", label: "Out" },
  { status: "archived", label: "Stopped" },
];

const OUTCOME_LABEL: Record<(typeof OUTCOMES)[number], string> = { replied: "They replied", meeting: "Call booked", won: "Paid", lost: "Lost", no_reply: "No reply", live: "It's live" };

const titleOf = (f: Frame, signals: Map<number, string>): string => f.title || f.subject || f.body.trim().split("\n")[0]?.slice(0, 80) || `${CHANNEL_DEFS[f.channel].label} on: ${decode(signals.get(f.signalIds[0] ?? 0) ?? "")}`;

function BatchReview({ batch, frames, offer, onDone }: { batch: ActionBatch; frames: Map<number, Frame>; offer: Offer | undefined; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = batch.items.filter((i) => i.state === "pending");
  const blocked = batch.items.filter((i) => i.state === "blocked");
  const samples = pending.slice(0, 5).map((i) => frames.get(i.frameId)).filter((f): f is Frame => Boolean(f));
  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    fn()
      .then(onDone)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <article className="rounded-3xl bg-surface p-4 shadow-tile ring-1 ring-border">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-foreground">
          <ChannelGlyph channel={batch.channel} className="size-4" />
          <span className="font-medium">
            {pending.length} {CHANNEL_DEFS[batch.channel].label.toLowerCase()}
            {pending.length === 1 ? "" : "s"}
          </span>
          <span className="text-muted-foreground">from {batch.createdBy}</span>
          <Badge variant={batch.risk === "high" ? "danger" : batch.risk === "medium" ? "warning" : "outline"}>{batch.risk} risk</Badge>
        </p>
        <span className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => act(() => api.approveBatch(batch.id))}>
            Approve all {pending.length}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => api.abortBatch(batch.id, "Rejected in review"))}>
            Reject
          </Button>
        </span>
      </header>
      <p className="mt-2 text-sm text-muted-foreground">Every item passed claims, limits, rules and the account ledger. Check a few:</p>
      <ul className="mt-2 space-y-2">
        {samples.map((f) => (
          <li key={f.id} className="rounded-2xl bg-muted/60 px-3 py-2 text-sm">
            <p className="truncate font-medium text-foreground">{renderCitations(f.subject || f.title || f.to, offer?.claims ?? [])}</p>
            <p className="line-clamp-2 text-muted-foreground">{renderCitations(f.body, offer?.claims ?? [])}</p>
          </li>
        ))}
      </ul>
      {blocked.length > 0 && <p className="mt-2 text-sm text-warning">{blocked.length} blocked: {blocked.slice(0, 2).map((b) => b.reason).join("; ")}</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </article>
  );
}

export function DraftsView({
  state,
  product,
  offers,
  openId,
  onOpen,
  onRefresh,
}: {
  state: State;
  product: string | null;
  offers: Record<string, Offer>;
  openId: number | null;
  onOpen: (id: number | null) => void;
  onRefresh: () => void;
}) {
  const frames = useMemo(() => state.frames.filter((f) => !product || f.product === product), [state.frames, product]);
  const byId = useMemo(() => new Map(state.frames.map((f) => [f.id, f])), [state.frames]);
  const signalTitles = useMemo(() => new Map(state.signals.map((s) => [s.id, s.title])), [state.signals]);
  const review = state.batches.filter((b) => b.state === "pending_human" && (!product || b.product === product) && b.createdBy !== "you");
  const [detail, setDetail] = useState<FrameDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [nonce, setNonce] = useState(0);
  // Reload the open frame whenever it changes or anything in the state moves.
  useEffect(() => {
    if (openId === null) return;
    let live = true;
    api
      .frame(openId)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        setError(null);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [openId, state, nonce]);

  const current = detail && detail.frame.id === openId ? detail : null;
  // On a wide screen the first draft opens, so the right pane is never empty.
  const first = frames.find((f) => f.status === "draft" || f.status === "staged") ?? frames[0];
  useEffect(() => {
    if (openId === null && first && window.matchMedia("(min-width: 768px)").matches) onOpen(first.id);
  }, [openId, first, onOpen]);

  const batch = current ? (state.batches.find((b) => b.state === "approved" && b.items.some((i) => i.frameId === current.frame.id && i.state === "pending")) ?? null) : null;

  if (frames.length === 0 && review.length === 0) return <EmptyState title="No drafts yet. Pick finds in Intelligence to draft one." />;

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <nav aria-label="Drafts" className={cn("min-h-0 w-full min-w-0 overflow-x-hidden overflow-y-auto border-r border-border md:w-80 md:shrink-0", openId !== null && "hidden md:block")}>
        {review.length > 0 && (
          <section aria-label="Waiting for you" className="space-y-2 px-2 pb-2">
            <SectionLabel count={review.length}>Waiting for you</SectionLabel>
            {review.map((b) => (
              <BatchReview key={b.id} batch={b} frames={byId} offer={offers[b.product]} onDone={onRefresh} />
            ))}
          </section>
        )}
        {frames.length === 0 && review.length === 0 ? (
          <EmptyState title="No drafts yet." />
        ) : (
          GROUPS.map((g) => {
            const list = frames.filter((f) => f.status === g.status);
            if (!list.length) return null;
            return (
              <section key={g.status} aria-label={g.label}>
                <SectionLabel count={list.length}>{g.label}</SectionLabel>
                <div className="px-2">
                  {list.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onOpen(f.id)}
                      aria-current={f.id === openId ? "true" : undefined}
                      className={cn("flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors duration-150 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/60", f.id === openId && "bg-muted")}
                    >
                      <span className={cn("grid size-6 shrink-0 place-items-center rounded-md", f.status === "staged" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")} title={CHANNEL_DEFS[f.channel].label}>
                        <ChannelGlyph channel={f.channel} className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-foreground">{titleOf(f, signalTitles)}</span>
                      {f.outcome && <span className={cn("shrink-0 text-xs", f.outcome === "lost" || f.outcome === "no_reply" ? "text-muted-foreground" : "text-success")}>{OUTCOME_LABEL[f.outcome]}</span>}
                      <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{ago(f.updatedAt)}</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })
        )}
      </nav>

      <main className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto", openId === null && "hidden md:block")}>
        {openId === null ? (
          <EmptyState title={frames.length ? "Pick a draft." : "Drafts land here."} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setNonce((x) => x + 1)} />
        ) : !current ? (
          <div className="space-y-4 p-6" aria-busy="true">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <article className="mx-auto w-full max-w-6xl min-w-0 px-4 py-5 md:px-8 md:py-6">
            <Button variant="ghost" size="sm" className="mb-3 -ml-2 md:hidden" onClick={() => onOpen(null)}>
              <ArrowLeft /> Back
            </Button>
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-lg font-medium break-words text-foreground">{titleOf(current.frame, signalTitles)}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant="accent">
                    <ChannelGlyph channel={current.frame.channel} className="size-3" /> {CHANNEL_DEFS[current.frame.channel].label}
                  </Badge>
                  <Badge variant="outline">{current.frame.product}</Badge>
                  <span className="font-mono tabular-nums">{current.frame.ref}</span>
                  {current.stale && <Badge variant="warning">old</Badge>}
                  {current.frame.overrideReason && <Badge variant="warning">override: {current.frame.overrideReason}</Badge>}
                </p>
              </div>
              {(current.frame.status === "draft" || current.frame.status === "staged") && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void api
                      .discard(current.frame.id)
                      .then(() => {
                        onOpen(null);
                        onRefresh();
                      })
                      .catch((e: Error) => setError(e.message));
                  }}
                >
                  <Trash2 /> Discard
                </Button>
              )}
            </header>

            {!current.clearance.ok && current.frame.status !== "live" && (
              <p role="alert" className="mt-4 rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
                Can't send: {current.clearance.reason}
              </p>
            )}

            <section aria-label="For" className="mt-5 grid gap-4 lg:grid-cols-3">
              <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface shadow-tile ring-1 ring-border lg:col-span-2">
                {current.signals.slice(0, 6).map((s) => (
                  <li key={s.id} className="px-4 py-3 text-sm">
                    <p className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-foreground">{decode(s.title)}</span>
                      <StrengthRing value={s.strength} size={16} />
                    </p>
                    {s.evidence && <p className="mt-0.5 line-clamp-2 text-muted-foreground">{decode(s.evidence)}</p>}
                  </li>
                ))}
              </ul>
              <div className="rounded-2xl bg-surface p-4 text-sm shadow-tile ring-1 ring-border">
                {current.entity ? (
                  <>
                    <p className="font-medium text-foreground">{current.entity.name}</p>
                    <p className="text-muted-foreground">{current.account?.status.replace("_", " ") ?? "cold"}</p>
                    <ul className="mt-2 space-y-1">
                      {current.timeline.slice(0, 5).map((t, i) => (
                        <li key={i} className="flex justify-between gap-2 text-muted-foreground">
                          <span className="truncate">{t.text}</span>
                          <span className="shrink-0 font-mono tabular-nums">{ago(t.at)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-muted-foreground">For everyone, not one person.</p>
                )}
                {current.frame.status === "live" && (
                  <p className="mt-3 font-mono text-muted-foreground tabular-nums">
                    {current.funnel.replies} replies · {current.funnel.calls} calls · {current.funnel.conversions} signups{current.funnel.revenue ? ` · $${current.funnel.revenue}` : ""}
                  </p>
                )}
              </div>
            </section>

            <div className="my-6 h-px bg-border" />
            <FrameEditor key={current.frame.id} detail={current} offer={offers[current.frame.product] ?? null} batch={batch} onChange={onRefresh} />

            {current.frame.status === "live" && (
              <section aria-label="Result" className="mt-6 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">Result?</span>
                {OUTCOMES.filter((o) => (current.frame.channel === "email" ? o !== "live" : true)).map((o) => (
                  <Button key={o} variant={current.frame.outcome === o ? "default" : "outline"} size="sm" onClick={() => void api.outcome(current.frame.id, o).then(onRefresh)}>
                    {OUTCOME_LABEL[o]}
                  </Button>
                ))}
              </section>
            )}
          </article>
        )}
      </main>
    </div>
  );
}
