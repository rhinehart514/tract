// Where people stand with one product: a quiet list, grouped by stage (asked, told, tried, paid, left),
// each person with the latest thing that happened and, opened, every piece of evidence behind their
// stage. Derived on the server each time (core/relationships.ts); nothing here is typed in or saved.

import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { RELATIONSHIP_STAGES, type Relationship, type RelationshipStage } from "@core/relationships.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Sheet } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

const STAGE_WORDS: Record<RelationshipStage, string> = { asked: "Asked", told: "Told", tried: "Tried it", paid: "Paid", left: "Left" };
const dayOf = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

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
            {r.quiet ? `Quiet since ${dayOf(r.last)}` : dayOf(r.last)}
          </span>
        </summary>
        <ol aria-label={`What happened with ${r.entity.name}`} className="space-y-1 pt-0.5 pr-4 pb-3 pl-10.5 md:pr-5">
          {r.entity.email && <li className="text-xs text-muted-foreground">{r.entity.email}</li>}
          {r.steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-xs">
              <span className="w-14 shrink-0 text-muted-foreground tabular-nums">{dayOf(s.on)}</span>
              <span className="min-w-0 flex-1 break-words text-foreground">{s.what}</span>
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

export function PeopleSheet({ product, name, open, onOpenChange }: { product: string; name: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const query = useQuery({ queryKey: keys.people(product), queryFn: () => api.people(product), enabled: open });
  const rels = query.data?.relationships ?? [];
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
