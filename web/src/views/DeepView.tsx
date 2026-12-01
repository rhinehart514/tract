// How it works. Truth: what the code still backs, the rules, what agents propose,
// who is never contacted. Flow: what fed what.

import { useEffect, useState } from "react";
import type { Exclusion, Offer, State } from "@core/types.ts";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ago, api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { FlowView } from "./FlowView";

// A rule in plain words, wherever it shows up.
const ruleText = (r: { kind?: string; value?: string; scope?: string }): string => {
  const v = String(r.value ?? "");
  const where = r.scope && r.scope !== "global" ? ` (${r.scope.replace("channel:", "").replace("audience:", "for ")})` : "";
  const text = r.kind === "avoid" ? `Avoid "${v}"` : r.kind === "max_words" ? `At most ${v} words` : r.kind === "max_items" ? `At most ${v} items` : v;
  return r.scope === undefined ? text : `${text}${where}`;
};

const STATUS_TONE = { verified: "success", stale: "warning", removed: "danger", unverified: "outline" } as const;

function TruthPane({ state, product, offers, onRefresh }: { state: State; product: string | null; offers: Record<string, Offer>; onRefresh: () => void }) {
  const list = Object.values(offers).filter((o) => !product || o.product === product);
  const proposals = state.proposals.filter((p) => !product || p.product === product);
  const alerts = state.alerts.filter((a) => !product || a.product === product);
  const [exclusions, setExclusions] = useState<Exclusion[]>([]);
  const [pattern, setPattern] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .exclusions()
      .then(setExclusions)
      .catch((e: Error) => setError(e.message));
  }, [state]);

  const act = (fn: () => Promise<unknown>) =>
    fn()
      .then(onRefresh)
      .catch((e: Error) => setError(e.message));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl pb-12">
        {error && (
          <p role="alert" className="px-4 pt-4 text-sm text-destructive">
            {error}
          </p>
        )}

        {alerts.length > 0 && (
          <>
            <SectionLabel count={alerts.length}>Needs attention</SectionLabel>
            <ul className="space-y-2 px-4">
              {alerts.map((a) => (
                <li key={a.id} className={cn("rounded-2xl px-4 py-3 text-sm", a.severity === "block" ? "bg-destructive/10 text-destructive" : a.severity === "warn" ? "bg-warning/10 text-warning" : "bg-muted text-foreground")}>
                  {a.message}
                </li>
              ))}
            </ul>
          </>
        )}

        {list.map((o) => (
          <section key={o.product} aria-label={`${o.name} claims`} className="grid gap-x-8 lg:grid-cols-2">
            <div>
            <SectionLabel count={o.claims.length}>{list.length > 1 ? `${o.name} claims` : "Claims"}</SectionLabel>
            <ul className="divide-y divide-border border-y border-border">
              {o.claims.map((c) => (
                <li key={c.id} className="px-4 py-2.5 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-foreground" title={c.text}>{c.text}</p>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {`{${c.id}}`} · {c.anchor?.raw ?? "no source"}
                      </p>
                    </div>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge variant={STATUS_TONE[c.status]}>{c.status === "verified" ? "backed" : c.status === "stale" ? "changed" : c.status === "removed" ? "gone" : "unconfirmed"}</Badge>
                      {c.status !== "verified" && c.status !== "removed" && c.anchor && (
                        <Button size="sm" onClick={() => void act(() => api.confirmClaim(o.product, c.id))}>
                          Still true
                        </Button>
                      )}
                    </span>
                  </div>
                  {c.status === "stale" && (
                    <div className="mt-3 space-y-1 rounded-xl bg-muted/60 p-3 font-mono text-sm">
                      <p className="text-destructive">− {c.confirmedExcerpt}</p>
                      <p className="text-success">+ {c.currentExcerpt}</p>
                    </div>
                  )}
                  {c.status === "removed" && <p className="mt-2 text-muted-foreground">Its source is gone. Fix the source in gtm/claims.md.</p>}
                </li>
              ))}
            </ul>

            </div>
            <div>
            <SectionLabel count={o.rules.length}>Rules</SectionLabel>
            <ul className="divide-y divide-border border-y border-border">
              {o.rules.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                  <span className="min-w-0 truncate text-foreground">
                    {ruleText({ kind: r.kind, value: r.value })}
                  </span>
                  <span className="shrink-0 text-muted-foreground">{r.scope.replace("channel:", "").replace("audience:", "for ")}</span>
                </li>
              ))}
            </ul>
            </div>
          </section>
        ))}

        <SectionLabel count={proposals.length}>Proposed</SectionLabel>
        {proposals.length === 0 ? (
          <p className="px-4 text-sm text-muted-foreground">Nothing proposed.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {proposals.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block text-foreground">
                    {p.kind === "rule"
                      ? ruleText(p.payload as { kind?: string; value?: string; scope?: string })
                      : Object.entries(p.payload)
                          .map(([k, v]) => `${k === "message" ? "Promise" : k}: ${String(v)}`)
                          .join(" · ")}
                  </span>
                  <span className="text-muted-foreground">
                    {p.rationale} · {p.proposedBy} · {ago(p.createdAt)}
                  </span>
                </span>
                <span className="flex gap-2">
                  <Button size="sm" onClick={() => void act(() => api.decide(p.id, "accepted"))}>
                    Accept
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void act(() => api.decide(p.id, "rejected"))}>
                    Reject
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <SectionLabel count={exclusions.length}>Never contact</SectionLabel>
        <form
          className="flex gap-2 px-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pattern.trim()) return;
            void act(async () => {
              await api.exclude(pattern, "added by you");
              setPattern("");
            });
          }}
        >
          <Input id="exclude" placeholder="email, @domain.com or name" value={pattern} onChange={(e) => setPattern(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={!pattern.trim()}>
            Add
          </Button>
        </form>
        {exclusions.length > 0 && (
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {exclusions.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span className="truncate font-mono text-foreground">{x.pattern}</span>
                <Button size="sm" variant="ghost" onClick={() => void act(() => api.unexclude(x.id))}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function DeepView(props: { state: State; product: string | null; offers: Record<string, Offer>; onRefresh: () => void; pane: "truth" | "flow"; onPane: (p: "truth" | "flow") => void }) {
  const needs = props.state.alerts.length + props.state.proposals.length;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="px-4 py-3 md:px-6">
        <SegmentedControl<"truth" | "flow">
          label="How it works"
          size="sm"
          value={props.pane}
          onValueChange={props.onPane}
          options={[
            { value: "truth", label: "Truth", extra: needs > 0 ? <span className="font-mono text-primary tabular-nums">{needs}</span> : null },
            { value: "flow", label: "What fed what" },
          ]}
        />
      </div>
      {props.pane === "flow" ? <FlowView state={props.state} product={props.product} offers={props.offers} /> : <TruthPane {...props} />}
    </div>
  );
}
