// Deep: for when you want to see how it all works. Flow (what fed what) and
// Lenses & rules (how each lens performs, what the system has learned).

import { useEffect, useState } from "react";
import type { State, Truth } from "@core/types.ts";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ago, api, type PlayStat } from "@/lib/api";
import { cn } from "@/lib/utils";
import { FlowView } from "./FlowView";

function LensesAndRules({ state, product, truths, onRefresh }: { state: State; product: string | null; truths: Record<string, Truth>; onRefresh: () => void }) {
  const rules = state.rules.filter((r) => !product || r.product === product);
  const proposed = rules.filter((r) => r.status === "proposed");
  const decided = rules.filter((r) => r.status !== "proposed");
  const [stats, setStats] = useState<Record<string, PlayStat[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ids = product ? [product] : state.products.map((p) => p.id);
    Promise.all(ids.map((id) => api.plays(id).then((s) => [id, s] as const)))
      .then((e) => setStats(Object.fromEntries(e)))
      .catch((e: Error) => setError(e.message));
  }, [product, state.products, state.moves.length]);

  const decide = (id: number, status: "accepted" | "rejected") =>
    api
      .decideRule(id, status)
      .then(onRefresh)
      .catch((e: Error) => setError(e.message));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl pb-10">
        {error && (
          <p role="alert" className="px-4 pt-4 text-sm text-destructive">
            {error}
          </p>
        )}
        <SectionLabel count={proposed.length}>Waiting for your call</SectionLabel>
        {proposed.length === 0 ? (
          <p className="px-4 pb-2 text-sm text-muted-foreground">No proposals. They appear after repeated dismissals, or when an agent spots a pattern in your edits.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {proposed.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-foreground">{r.text}</span>
                  <span className="text-sm text-muted-foreground">
                    {r.product} · from {r.origin} · {ago(r.createdAt)}
                  </span>
                </span>
                <span className="flex gap-2">
                  <Button size="sm" onClick={() => void decide(r.id, "accepted")}>
                    Accept
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void decide(r.id, "rejected")}>
                    Reject
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <SectionLabel>Lenses</SectionLabel>
        <ul className="divide-y divide-border border-y border-border">
          {Object.entries(stats).flatMap(([p, list]) =>
            list.map((s) => {
              const lens = truths[p]?.plays.find((x) => x.id === s.play);
              return (
                <li key={`${p}:${s.play}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-foreground">{lens?.name ?? s.play}</span>
                    <span className="block truncate text-muted-foreground">
                      {p} · usual move: {lens?.move ?? "email"} · {lens?.sources.map((x) => x.type).join(", ") || "no sources"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3 font-mono text-muted-foreground tabular-nums">
                    <span>{s.moves} delivered</span>
                    <span>{s.replies} replies</span>
                    {s.kill && <Badge variant="danger">Below kill line</Badge>}
                  </span>
                </li>
              );
            }),
          )}
        </ul>

        <SectionLabel>Installed plug-ins</SectionLabel>
        <p className="px-4 text-sm text-muted-foreground">
          Sources: {state.sources.map((s) => `${s.label} (${s.produces})`).join(", ")}. Channels: {state.channels.map((c) => c.label).join(", ")}.
        </p>

        <SectionLabel count={decided.length}>Decided rules</SectionLabel>
        {decided.length === 0 ? (
          <p className="px-4 text-sm text-muted-foreground">Nothing decided yet.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {decided.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 text-foreground">{r.text}</span>
                <Badge variant={r.status === "accepted" ? "success" : "outline"}>{r.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function DeepView(props: { state: State; product: string | null; truths: Record<string, Truth>; onRefresh: () => void }) {
  const [pane, setPane] = useState<"flow" | "lenses">("flow");
  const proposals = props.state.rules.filter((r) => r.status === "proposed" && (!props.product || r.product === props.product)).length;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex gap-1 border-b border-border px-4 py-2" role="group" aria-label="Deep view">
        {(["flow", "lenses"] as const).map((p) => (
          <Button key={p} variant="ghost" size="sm" aria-pressed={pane === p} className={cn(pane === p && "bg-muted text-foreground")} onClick={() => setPane(p)}>
            {p === "flow" ? "Flow" : "Lenses and rules"}
            {p === "lenses" && proposals > 0 && <span className="font-mono text-primary tabular-nums">{proposals}</span>}
          </Button>
        ))}
      </div>
      {pane === "flow" ? <FlowView state={props.state} product={props.product} truths={props.truths} /> : <LensesAndRules {...props} />}
    </div>
  );
}
