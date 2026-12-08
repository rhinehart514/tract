// Where people stand with one product: a quiet list, grouped by stage (asked, told, tried, paid, left),
// each person with the latest thing that happened and, opened, every piece of evidence behind their
// stage. Derived on the server each time (core/relationships.ts); nothing here is typed in or saved.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { RELATIONSHIP_STAGES, type Relationship, type RelationshipStage } from "@core/relationships.ts";
import { peopleCount, type AskChain } from "@core/ship.ts";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Sheet } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { monthDay } from "@/lib/utils";
import { keys } from "@/lib/queries";

const STAGE_WORDS: Record<RelationshipStage, string> = { asked: "Asked", told: "Told", tried: "Tried it", paid: "Paid", left: "Left" };

function Person({ r }: { r: Relationship }) {
  const latest = r.steps.at(-1);
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted md:px-5 [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-90" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-foreground">
              {r.entity.name}
              {r.entity.org && <span className="text-muted-foreground"> · {r.entity.org}</span>}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{latest?.what}</span>
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {r.quiet ? `Quiet since ${monthDay(r.last)}` : monthDay(r.last)}
          </span>
        </summary>
        <ol aria-label={`What happened with ${r.entity.name}`} className="space-y-1 pt-0.5 pr-4 pb-3 pl-10.5 md:pr-5">
          {r.entity.email && <li className="text-xs text-muted-foreground">{r.entity.email}</li>}
          {r.steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-xs">
              <span className="w-14 shrink-0 text-muted-foreground tabular-nums">{monthDay(s.on)}</span>
              <span className="min-w-0 flex-1 break-words text-foreground">{s.what}</span>
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

// Where an ask has got, in a few words: nothing yet, being built, a pull request to merge, or shipped
// with the replies waiting.
const chainWords = (t: AskChain): string | null => {
  const c = t.change;
  if (!c) return null;
  if (c.status === "proposed") return "Proposed. Build it to start";
  if (c.status === "running") return "Claude is building it";
  if (c.status === "waiting") return "Built. Waiting on your merge";
  if (c.status === "failed") return "Couldn't build it";
  if (c.status === "closed") return "Closed without merging";
  if (c.status === "merged") {
    const waiting = t.replies.reduce((n, r) => n + (r.state === "sent" ? 0 : r.waiting), 0);
    if (!t.replies.length) return "Shipped";
    return waiting ? `Shipped. ${waiting === 1 ? "1 reply waits" : `${waiting} replies wait`} for your yes` : "Shipped. Everyone's told";
  }
  return null;
};
const canBuild = (t: AskChain): boolean => !t.change || ["proposed", "failed", "closed"].includes(t.change.status);

// What people asked for, by theme, with the one move on each: build it. Its merge drafts "it shipped"
// to exactly these people (docs/done.md step 10). The first buildable ask holds the sheet's solid pill.
function Asks({ product, asks }: { product: string; asks: AskChain[] }) {
  const qc = useQueryClient();
  const build = useMutation({
    mutationFn: (theme: string) => api.buildAsk(product, theme),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.people(product) }),
  });
  if (!asks.length) return null;
  const first = asks.find(canBuild)?.theme;
  return (
    <section aria-labelledby="people-asks" className="pt-4">
      <h3 id="people-asks" className="px-4 pb-1 text-xs font-medium text-muted-foreground tabular-nums md:px-5">
        Asked for · {asks.length}
      </h3>
      <ul className="divide-y divide-border border-y border-border">
        {asks.map((t) => {
          const said = t.askers[0]?.words[0]?.said;
          const state = chainWords(t);
          const busy = build.isPending && build.variables === t.theme;
          return (
            <li key={t.theme} className="flex items-start gap-3 px-4 py-3 md:px-5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground">
                  {t.theme}
                  <span className="text-muted-foreground"> · {peopleCount(t.askers.length)}</span>
                </span>
                {said && <span className="block truncate text-xs text-muted-foreground">“{said}”</span>}
                {state && <span className="block truncate text-xs text-foreground">{state}</span>}
                {build.error && build.variables === t.theme && (
                  <span role="alert" className="block text-xs text-destructive">
                    {build.error.message}
                  </span>
                )}
              </span>
              {canBuild(t) ? (
                <Button size="sm" variant={t.theme === first ? "default" : "outline"} disabled={busy} aria-label={`Build ${t.theme}`} onClick={() => build.mutate(t.theme)}>
                  {busy ? "Starting…" : t.change && t.change.status !== "proposed" ? "Try again" : "Build it"}
                </Button>
              ) : t.change?.status === "waiting" && t.change.url ? (
                <Button size="sm" variant="ghost" nativeButton={false} render={<a href={t.change.url} target="_blank" rel="noopener noreferrer" />}>
                  Open the PR
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PeopleSheet({ product, name, open, onOpenChange }: { product: string; name: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const query = useQuery({ queryKey: keys.people(product), queryFn: () => api.people(product), enabled: open });
  const rels = query.data?.relationships ?? [];
  const asks = query.data?.asks ?? [];
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={`People · ${name}`} className="max-w-xl">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.error && !query.data ? (
          <ErrorState message={`Can't read who's here: ${query.error.message}`} onRetry={() => void query.refetch()} />
        ) : !query.data ? (
          <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : !rels.length ? (
          <p className="p-5 text-sm text-muted-foreground">Nobody yet. A find with a person on it, a reply that goes to them, or a payment a tool ties to them starts one.</p>
        ) : (
          <>
            <p className="px-4 pt-4 text-xs text-muted-foreground md:px-5">Read from what happened: what they said, what went to them, what they paid. Nothing here is typed in, and it stays on this computer.</p>
            <Asks product={product} asks={asks} />
            {RELATIONSHIP_STAGES.map((stage) => {
              const here = rels.filter((r) => r.stage === stage);
              if (!here.length) return null;
              return (
                <section key={stage} aria-labelledby={`people-${stage}`} className="pt-4">
                  <h3 id={`people-${stage}`} className="px-4 pb-1 text-xs font-medium text-muted-foreground tabular-nums md:px-5">
                    {STAGE_WORDS[stage]} · {here.length}
                  </h3>
                  <ul className="divide-y divide-border border-y border-border">
                    {here.map((r) => (
                      <Person key={r.entity.id} r={r} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </>
        )}
      </div>
    </Sheet>
  );
}
