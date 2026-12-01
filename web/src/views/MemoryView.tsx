// IndexLayout: what the system has learned and what it wants you to decide.
// Proposed rules only take effect when you accept them; accepting writes voice.md.

import { useEffect, useState } from "react";
import type { State } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ago, api, type PlayStat } from "@/lib/api";

export function MemoryView({ state, product, onRefresh }: { state: State; product: string | null; onRefresh: () => void }) {
  const rules = state.rules.filter((r) => !product || r.product === product);
  const proposed = rules.filter((r) => r.status === "proposed");
  const decided = rules.filter((r) => r.status !== "proposed");
  const [plays, setPlays] = useState<Record<string, PlayStat[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ids = product ? [product] : state.products.map((p) => p.id);
    Promise.all(ids.map((id) => api.plays(id).then((s) => [id, s] as const)))
      .then((entries) => setPlays(Object.fromEntries(entries)))
      .catch((e: Error) => setError(e.message));
  }, [product, state.products]);

  const decide = async (id: number, status: "accepted" | "rejected") => {
    try {
      await api.decideRule(id, status);
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const playRows = Object.entries(plays).flatMap(([p, list]) => list.map((s) => ({ product: p, ...s })));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl">
        {error && (
          <p role="alert" className="px-4 pt-4 text-sm text-destructive">
            {error}
          </p>
        )}
        <SectionLabel count={proposed.length}>Waiting for your call</SectionLabel>
        {proposed.length === 0 ? (
          <p className="px-4 pb-2 text-sm text-muted-foreground">No proposals. Rules appear after repeated rejections or when an agent spots a pattern in your edits.</p>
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

        <SectionLabel count={playRows.length}>Plays</SectionLabel>
        {playRows.length === 0 ? (
          <EmptyState title="No plays yet. Add one in gtm/plays/." />
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {playRows.map((p) => (
              <li key={`${p.product}:${p.play}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 truncate text-foreground">
                  {p.play} <span className="text-muted-foreground">· {p.product}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3 font-mono text-muted-foreground tabular-nums">
                  <span>{p.sends} sent</span>
                  <span>{p.replies} replies</span>
                  {p.kill && <Badge variant="danger">Below kill line</Badge>}
                </span>
              </li>
            ))}
          </ul>
        )}

        <SectionLabel count={decided.length}>Decided</SectionLabel>
        {decided.length === 0 ? (
          <p className="px-4 pb-6 text-sm text-muted-foreground">Nothing decided yet.</p>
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
