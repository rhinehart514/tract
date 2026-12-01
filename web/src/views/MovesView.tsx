// Moves: everything you're doing about signals, on any channel.
// WorkspaceLayout: the list on the left, the open move on the right.

import { ArrowLeft, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CHANNEL_DEFS } from "@channels/index.ts";
import type { Move, MoveStatus, State, Truth } from "@core/types.ts";
import { OUTCOMES } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Skeleton } from "@/components/patterns/Skeleton";
import { MoveEditor } from "@/components/signature/MoveEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ago, api, type MoveWithChecks } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ChannelGlyph, decode } from "@/lib/visual";

const GROUPS: { status: MoveStatus; label: string }[] = [
  { status: "approved", label: "Approved, not delivered" },
  { status: "draft", label: "Drafts" },
  { status: "sent", label: "Delivered, waiting" },
  { status: "closed", label: "Closed" },
];

const OUTCOME_LABEL: Record<(typeof OUTCOMES)[number], string> = { replied: "They replied", meeting: "Meeting booked", won: "Won", lost: "Lost", no_reply: "No reply", live: "It's live" };

// A move is named by what you wrote, then by what it answers.
const moveTitle = (m: Move, signalTitle: string | undefined): string => {
  const firstLine = m.body.trim().split("\n")[0]?.slice(0, 80);
  if (m.title || m.subject) return m.title || m.subject;
  if (firstLine) return firstLine;
  return signalTitle ? `${CHANNEL_DEFS[m.channel].label} on: ${decode(signalTitle)}` : `${CHANNEL_DEFS[m.channel].label} draft`;
};

export function MovesView({
  state,
  product,
  truths,
  openId,
  onOpen,
  onRefresh,
}: {
  state: State;
  product: string | null;
  truths: Record<string, Truth>;
  openId: number | null;
  onOpen: (id: number | null) => void;
  onRefresh: () => void;
}) {
  const moves = useMemo(() => state.moves.filter((m) => !product || m.product === product), [state.moves, product]);
  const signalTitle = useMemo(() => new Map(state.signals.map((s) => [s.id, s.title])), [state.signals]);
  const [detail, setDetail] = useState<MoveWithChecks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback((id: number) => {
    api
      .move(id)
      .then((d) => {
        setDetail(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (openId !== null) load(openId);
  }, [openId, load]);

  // A detail for a different move than the one asked for is still loading.
  const current = detail && detail.move.id === openId ? detail : null;

  const onChange = (d: MoveWithChecks) => {
    setDetail(d);
    onRefresh();
  };

  

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <nav aria-label="Moves" className={cn("min-h-0 w-full min-w-0 overflow-x-hidden overflow-y-auto border-r border-border md:w-96 md:shrink-0", openId !== null && "hidden md:block")}>
        {moves.length === 0 ? (
          <EmptyState title="No moves yet. Select signals in the Field and respond." />
        ) : (
          GROUPS.map((g) => {
            const list = moves.filter((m) => m.status === g.status);
            if (!list.length) return null;
            return (
              <section key={g.status} aria-label={g.label}>
                <SectionLabel count={list.length}>{g.label}</SectionLabel>
                <div className="space-y-1 px-2">
                  {list.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onOpen(m.id)}
                      aria-current={m.id === openId ? "true" : undefined}
                      className={cn(
                        "flex w-full min-w-0 items-start gap-3 rounded-2xl px-3 py-3 text-left transition-colors duration-150 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/60",
                        m.id === openId && "bg-muted",
                      )}
                    >
                      <span
                        className={cn("grid size-9 shrink-0 place-items-center rounded-xl", m.status === "approved" ? "bg-primary/15 text-primary" : "bg-muted text-foreground")}
                        title={CHANNEL_DEFS[m.channel].label}
                      >
                        <ChannelGlyph channel={m.channel} className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-foreground">{moveTitle(m, signalTitle.get(m.signalIds[0] ?? 0))}</span>
                        <span className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                          <span className="truncate">
                            {m.signalIds.length} signal{m.signalIds.length === 1 ? "" : "s"}
                            {!product && ` · ${m.product}`}
                          </span>
                          <span className="shrink-0 font-mono tabular-nums">{ago(m.updatedAt)}</span>
                          {m.outcome && <span className="shrink-0 text-success">{m.outcome}</span>}
                        </span>
                      </span>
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
          <EmptyState title={moves.length ? "Pick a move." : "Moves you start from the Field land here."} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => load(openId)} />
        ) : !current ? (
          <div className="space-y-4 p-6" aria-busy="true">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <article className="mx-auto w-full max-w-5xl min-w-0 px-4 py-5 md:px-8 md:py-6">
            <Button variant="ghost" size="sm" className="mb-3 -ml-2 md:hidden" onClick={() => onOpen(null)}>
              <ArrowLeft /> Back
            </Button>
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-lg font-medium break-words text-foreground">{moveTitle(current.move, current.signals[0]?.title)}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant="accent">
                    <ChannelGlyph channel={current.move.channel} className="size-3" /> {CHANNEL_DEFS[current.move.channel].label}
                  </Badge>
                  <Badge variant="outline">{current.move.product}</Badge>
                  <span>{current.move.status}</span>
                  {current.stale && <Badge variant="warning">Started on an older gtm/</Badge>}
                </p>
              </div>
              {(current.move.status === "draft" || current.move.status === "approved") && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void api
                      .discard(current.move.id)
                      .then(() => {
                        onOpen(null);
                        onRefresh();
                      })
                      .catch((e: Error) => setError(e.message))
                      .finally(() => setBusy(false));
                  }}
                >
                  <Trash2 /> Discard
                </Button>
              )}
            </header>

            <section aria-label="Answers" className="mt-5">
              <h2 className="mb-2 text-sm font-medium text-foreground">
                Answers {current.signals.length} signal{current.signals.length === 1 ? "" : "s"}
              </h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface shadow-tile ring-1 ring-border">
                {current.signals.slice(0, 8).map((s) => (
                  <li key={s.id} className="px-4 py-3 text-sm">
                    <p className="flex justify-between gap-3">
                      <span className="min-w-0 truncate text-foreground">{decode(s.title)}</span>
                      <span className="shrink-0 font-mono text-muted-foreground tabular-nums">{s.strength}</span>
                    </p>
                    {s.evidence && <p className="mt-0.5 line-clamp-2 text-muted-foreground">{decode(s.evidence)}</p>}
                  </li>
                ))}
              </ul>
              {current.signals.length > 8 && <p className="mt-1 text-sm text-muted-foreground">and {current.signals.length - 8} more</p>}
              {current.entity && (
                <p className="mt-2 text-sm text-muted-foreground">
                  To {current.entity.name}
                  {current.history.length ? `, contacted ${current.history.length} time${current.history.length > 1 ? "s" : ""} before (last by ${current.history[0]?.product}).` : ", never contacted before."}
                </p>
              )}
            </section>

            <Separator className="my-6" />
            <MoveEditor key={current.move.id} detail={current} truth={truths[current.move.product] ?? null} onChange={onChange} />

            {current.move.status === "sent" && (
              <section aria-label="Outcome" className="mt-6 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">What happened?</span>
                {OUTCOMES.filter((o) => (current.move.channel === "email" ? o !== "live" : true)).map((o) => (
                  <Button key={o} variant="outline" size="sm" disabled={busy} onClick={() => void api.outcome(current.move.id, o).then(onChange)}>
                    {OUTCOME_LABEL[o]}
                  </Button>
                ))}
              </section>
            )}
            {current.move.outcome && <p className="mt-6 text-sm text-success">Outcome: {OUTCOME_LABEL[current.move.outcome]}</p>}
          </article>
        )}
      </main>
    </div>
  );
}
