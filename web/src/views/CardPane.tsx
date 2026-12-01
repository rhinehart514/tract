// The active card: brief first, then the one decision this card needs.
// Signals get quick actions; once you choose to write, the composer opens in place.

import { ArrowLeft, ExternalLink } from "lucide-react";
import { useState } from "react";
import type { Truth } from "@core/types.ts";
import { NOT_A_FIT_REASONS, OUTCOMES } from "@core/types.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Composer } from "@/components/signature/Composer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ago, api, type DetailWithChecks, type QuickAction } from "@/lib/api";

const OUTCOME_LABEL: Record<(typeof OUTCOMES)[number], string> = {
  replied: "They replied",
  meeting: "Meeting booked",
  won: "Won",
  lost: "Lost",
  no_reply: "No reply",
};

export function CardPane({
  detail,
  truth,
  loading,
  error,
  onRetry,
  onChange,
  onBack,
}: {
  detail: DetailWithChecks | null;
  truth: Truth | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onChange: (d: DetailWithChecks) => void;
  onBack: () => void;
}) {
  const [askReason, setAskReason] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actError, setActError] = useState<string | null>(null);

  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading || !detail) {
    return (
      <div className="space-y-4 p-6" aria-busy="true">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const { card, person, history, notes } = detail;
  const play = truth?.plays.find((p) => p.id === card.play);

  const run = async (fn: () => Promise<DetailWithChecks>) => {
    setBusy(true);
    setActError(null);
    try {
      onChange(await fn());
      setAskReason(false);
    } catch (e) {
      setActError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const act = (a: QuickAction, reason?: string) => run(() => api.act(card.id, a, reason));

  const writing = ["writing", "approved", "sent", "replied"].includes(card.lane);

  return (
    <article className="mx-auto w-full max-w-5xl min-w-0 px-4 py-5 md:px-8 md:py-6">
      <Button variant="ghost" size="sm" className="mb-3 -ml-2 md:hidden" onClick={onBack}>
        <ArrowLeft /> Back
      </Button>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-medium break-words text-foreground">{card.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="outline">{card.product}</Badge>
            {play && <span>{play.name}</span>}
            <span className="font-mono tabular-nums">
              fit {card.fit} · urgency {card.urgency}
            </span>
            {detail.stale && <Badge variant="warning">Built on an older gtm/</Badge>}
          </p>
        </div>
        {card.sourceUrl && (
          <Button variant="outline" size="sm" render={<a href={card.sourceUrl} target="_blank" rel="noreferrer" />} nativeButton={false}>
            <ExternalLink /> {card.sourceName}
          </Button>
        )}
      </header>

      <section aria-label="Brief" className="mt-5 grid gap-5 md:grid-cols-3">
        <div className="min-w-0 md:col-span-2">
          {card.summary && <p className="max-w-[65ch] text-base leading-relaxed text-foreground">{card.summary}</p>}
          {card.whyNow && <p className="mt-3 max-w-[65ch] text-sm text-muted-foreground">Why now: {card.whyNow}</p>}
          {play && <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">Play ask: {play.cta}</p>}
        </div>
        <div className="min-w-0 self-start rounded-md border border-border p-3 text-sm">
          <p className="text-muted-foreground">Person</p>
          {person ? (
            <>
              <p className="mt-1 truncate text-foreground">
                {person.url ? (
                  <a className="underline-offset-4 hover:underline" href={person.url} target="_blank" rel="noreferrer">
                    {person.name}
                  </a>
                ) : (
                  person.name
                )}
              </p>
              {person.email && <p className="truncate font-mono text-muted-foreground">{person.email}</p>}
              <p className="mt-2 text-muted-foreground">
                {history.length === 0
                  ? "Never contacted by any of your products."
                  : `Last contacted ${ago(history[0]?.sentAt ?? "") === "now" ? "just now" : `${ago(history[0]?.sentAt ?? "")} ago`} by ${history[0]?.product}. ${history.length} touch${history.length > 1 ? "es" : ""} in all.`}
              </p>
            </>
          ) : (
            <p className="mt-1 text-muted-foreground">No person yet. Add the email when you write.</p>
          )}
        </div>
      </section>

      <Separator className="my-6" />

      {!writing && card.lane !== "closed" && (
        <section aria-label="Decide" className="space-y-3">
          {askReason ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Why not a fit?</span>
              {NOT_A_FIT_REASONS.map((r) => (
                <Button key={r} variant="outline" size="sm" disabled={busy} onClick={() => void act("not_a_fit", r)}>
                  {r}
                </Button>
              ))}
              <Button variant="ghost" size="sm" onClick={() => setAskReason(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={busy} onClick={() => void act("write")}>
                {card.kind === "surface" ? "Write the listing" : card.kind === "gap" ? "Write the page" : card.kind === "tool" ? "Plan it" : "Write to them"}
              </Button>
              {card.kind === "signal" && (
                <Button variant="outline" disabled={busy} onClick={() => void act("watch")}>
                  Watch
                </Button>
              )}
              <Button variant="outline" disabled={busy} onClick={() => setAskReason(true)}>
                Not a fit
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => void act("skip")}>
                Skip
              </Button>
            </div>
          )}
          {actError && (
            <p role="alert" className="text-sm text-destructive">
              {actError}
            </p>
          )}
        </section>
      )}

      {card.lane === "closed" && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">Closed. It stays in memory so similar cards score lower.</p>
          <Button variant="outline" size="sm" onClick={() => void act("reopen")}>
            Reopen
          </Button>
        </div>
      )}

      {writing && <Composer key={card.id} detail={detail} truth={truth} onChange={onChange} />}

      {card.lane === "sent" && (
        <section aria-label="Outcome" className="mt-6 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">What happened?</span>
          {OUTCOMES.map((o) => (
            <Button key={o} variant="outline" size="sm" disabled={busy} onClick={() => void run(() => api.outcome(card.id, o))}>
              {OUTCOME_LABEL[o]}
            </Button>
          ))}
        </section>
      )}

      {notes.filter((n) => n.author === "you").length > 0 && (
        <section aria-label="Log" className="mt-6">
          <h3 className="mb-2 text-sm font-medium text-foreground">Log</h3>
          <ul className="divide-y divide-border text-sm">
            {notes
              .filter((n) => n.author === "you")
              .map((n) => (
                <li key={n.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 text-foreground">{n.body}</span>
                  <span className="shrink-0 font-mono text-muted-foreground tabular-nums">{ago(n.createdAt)}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </article>
  );
}
