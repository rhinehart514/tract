// Two futures side by side: the scores, then exactly what changes. A person
// merges; agents can only propose.

import { ArrowRight, GitMerge, Minus, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { ArchDiff, ArchMetrics, Workspace } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { kindLine, NodeGlyph } from "@/lib/arch";
import { cn } from "@/lib/utils";

const ROWS: [keyof ArchMetrics, string, boolean][] = [
  ["surfaces", "Surfaces", true],
  ["liveSurfaces", "Live surfaces", true],
  ["audiencesReached", "People reached", true],
  ["agentReadable", "Agents can use", true],
  ["loops", "Loops", true],
  ["withEvidence", "With proof", true],
  ["ideas", "Ideas to build", false],
  ["orphans", "Not connected", false],
];

const FIELD: Record<string, string> = { label: "name", status: "status", surface: "type", url: "link", audience: "who", perception: "belief", agentReadable: "agents", notes: "notes", kind: "kind" };

export function CompareView({ ws, focus, onMerged, onDropped, onOpen }: { ws: Workspace; focus?: string | null; onMerged: () => void; onDropped: () => void; onOpen: (branch: string) => void }) {
  const names = ["production", ...ws.branches.map((b) => b.name)];
  const [a, setA] = useState("production");
  const [b, setB] = useState(focus && ws.branches.some((x) => x.name === focus) ? focus : ws.branch !== "production" ? ws.branch : (ws.branches[0]?.name ?? "production"));
  const [data, setData] = useState<{ diff: ArchDiff; metrics: [ArchMetrics, ArchMetrics] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    api
      .compare(ws.product, a, b)
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [ws.product, a, b, nonce]);

  if (ws.branches.length === 0) return <EmptyState title="No branches yet. Start one from the branch menu, or ask an agent to propose one." />;
  if (error) return <ErrorState message={error} onRetry={() => setNonce((n) => n + 1)} />;

  const branch = ws.branches.find((x) => x.name === b);
  const select = (v: string, on: (v: string) => void, label: string) => (
    <select aria-label={label} value={v} onChange={(e) => on(e.target.value)} className="h-9 min-w-0 rounded-full bg-surface px-3 text-sm font-medium text-foreground shadow-tile ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
      {names.map((n) => (
        <option key={n} value={n}>
          {n === "production" ? "Production" : n}
        </option>
      ))}
    </select>
  );
  const d = data?.diff;
  const total = d ? d.added.length + d.removed.length + d.changed.length + d.edgesAdded.length + d.edgesRemoved.length : 0;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-6 md:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {select(a, setA, "Compare from")}
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
          {select(b, setB, "Compare to")}
          {b !== "production" && (
            <span className="ml-auto flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => onOpen(b)}>
                Open on canvas
              </Button>
              <Button size="sm" variant="ghost" aria-label={`Delete ${b}`} onClick={() => void api.dropBranch(ws.product, b).then(onDropped)}>
                <Trash2 />
              </Button>
              {confirm ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={() => void api.merge(ws.product, b).then(onMerged).catch((e: Error) => setError(e.message))}>
                    <GitMerge /> Make it production
                  </Button>
                </>
              ) : (
                <Button size="sm" onClick={() => setConfirm(true)} disabled={a !== "production" || total === 0}>
                  <GitMerge /> Merge
                </Button>
              )}
            </span>
          )}
        </div>
        {branch?.description && (
          <p className="max-w-[65ch] text-sm text-muted-foreground">
            <span className="text-foreground">{branch.createdBy}:</span> {branch.description}
          </p>
        )}

        {!data ? (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-40 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            <table className="w-full overflow-hidden rounded-2xl bg-surface text-sm shadow-tile ring-1 ring-border">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="px-4 py-2.5 font-normal">Score</th>
                  <th className="px-4 py-2.5 text-right font-normal">{a === "production" ? "Production" : a}</th>
                  <th className="px-4 py-2.5 text-right font-normal">{b === "production" ? "Production" : b}</th>
                  <th className="w-20 px-4 py-2.5 text-right font-normal">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ROWS.map(([k, label, up]) => {
                  const x = data.metrics[0][k];
                  const y = data.metrics[1][k];
                  const delta = y - x;
                  const good = delta === 0 ? null : (delta > 0) === up;
                  return (
                    <tr key={k}>
                      <td className="px-4 py-2.5 text-foreground">{label}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-muted-foreground tabular-nums">{x}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-foreground tabular-nums">{y}</td>
                      <td className={cn("px-4 py-2.5 text-right font-mono tabular-nums", good === null ? "text-muted-foreground" : good ? "text-success" : "text-destructive")}>{delta === 0 ? "–" : `${delta > 0 ? "+" : ""}${delta}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {total === 0 ? (
              <p className="text-sm text-muted-foreground">These two are the same.</p>
            ) : (
              <section aria-label="Changes" className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  <span className="font-mono tabular-nums">{total}</span> changes
                </p>
                <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface shadow-tile ring-1 ring-border">
                  {d?.added.map((n) => (
                    <li key={`a-${n.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <Plus className="size-4 shrink-0 text-success" aria-label="Added" />
                      <NodeGlyph node={n} className="text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-foreground">{n.label}</span>
                      <span className="shrink-0 text-muted-foreground">{kindLine(n)}</span>
                    </li>
                  ))}
                  {d?.removed.map((n) => (
                    <li key={`r-${n.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <Minus className="size-4 shrink-0 text-destructive" aria-label="Removed" />
                      <NodeGlyph node={n} className="text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-muted-foreground line-through">{n.label}</span>
                      <span className="shrink-0 text-muted-foreground">{kindLine(n)}</span>
                    </li>
                  ))}
                  {d?.changed.map((c) => (
                    <li key={`c-${c.after.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <span className="grid size-4 shrink-0 place-items-center" aria-label="Changed">
                        <span className="size-1.5 rounded-full bg-warning" />
                      </span>
                      <NodeGlyph node={c.after} className="text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-foreground">{c.after.label}</span>
                      <span className="shrink-0 truncate text-muted-foreground">
                        {c.fields.includes("status") ? `${c.before.status} → ${c.after.status}` : c.fields.map((f) => FIELD[f] ?? f).join(", ")}
                      </span>
                    </li>
                  ))}
                  {[...(d?.edgesAdded.map((e) => ["+", e] as const) ?? []), ...(d?.edgesRemoved.map((e) => ["−", e] as const) ?? [])].map(([s, e]) => (
                    <li key={`e-${s}-${e.from}-${e.to}`} className="flex items-center gap-3 px-4 py-2 font-mono text-sm text-muted-foreground">
                      <span className={cn("w-4 shrink-0 text-center", s === "+" ? "text-success" : "text-destructive")}>{s}</span>
                      <span className="min-w-0 truncate">
                        {e.from} → {e.to}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
