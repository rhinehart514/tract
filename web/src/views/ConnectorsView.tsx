// Connectors: the tools you already connected to Claude (Vercel, Gmail, Stripe…).
// Turn one on and agents can read it for this product; they never change anything
// in it. "Pull numbers" asks an agent to put fresh numbers on the map.

import { ArrowUpRight, Loader2, RotateCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Connector, Workspace } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const ADD_URL = "https://claude.ai/settings/connectors";

const noteOf = (c: Connector): string => {
  if (c.status === "needs-auth") return "Sign in to Claude to use it";
  if (c.status === "failed") return "Didn't connect. Check it in Claude.";
  if (c.reads === 0) return "Can't be limited to reading";
  return c.on ? `Agents can read it · ${c.reads} tools` : `${c.reads} read-only tools`;
};

function Row({ c, busy, onToggle }: { c: Connector; busy: boolean; onToggle: (on: boolean) => void }) {
  const usable = c.status === "connected" && c.reads > 0;
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl text-sm font-semibold ring-1 ring-border", c.on ? "bg-primary/10 text-primary" : "bg-muted/60 text-foreground")} aria-hidden="true">
        {c.label.slice(0, 1)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{c.label}</span>
        <span className={cn("block truncate text-xs", c.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{noteOf(c)}</span>
      </span>
      {c.status === "needs-auth" ? (
        <Button size="sm" variant="ghost" nativeButton={false} render={<a href={ADD_URL} target="_blank" rel="noreferrer" />}>
          Sign in <ArrowUpRight />
        </Button>
      ) : (
        <Switch aria-label={`Agents can read ${c.label}`} checked={c.on} disabled={!usable || busy} onCheckedChange={onToggle} />
      )}
    </li>
  );
}

export function ConnectorsView({ ws, productName, onReload, onShowMap }: { ws: Workspace; productName: string; onReload: () => void; onShowMap: () => void }) {
  const [list, setList] = useState<Connector[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [pull, setPull] = useState<number | null>(null);

  const fetchList = useCallback(
    (refresh: boolean) =>
      api
        .connectors(ws.product, refresh)
        .then((l) => {
          // Tools already on come first; the order then holds while you flip switches.
          setList([...l].sort((a, b) => Number(b.on) - Number(a.on)));
          setError(null);
        })
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false)),
    [ws.product],
  );
  useEffect(() => {
    void fetchList(false);
  }, [fetchList]);
  const load = (refresh = false) => {
    setLoading(true);
    setError(null);
    void fetchList(refresh);
  };

  const toggle = (c: Connector, on: boolean) => {
    setBusy(c.name);
    setRowError(null);
    api
      .connect(ws.product, c.name, on)
      .then((l) => setList((prev) => prev?.map((x) => l.find((y) => y.name === x.name) ?? x) ?? l))
      .catch((e: Error) => setRowError(e.message))
      .finally(() => setBusy(null));
  };

  const on = list?.filter((c) => c.on) ?? [];
  const pulling = ws.requests.find((r) => r.id === pull) ?? null;
  const live = pulling?.status === "running" || pulling?.status === "open";
  const startPull = () =>
    api
      .request(ws.product, "production", [], `Pull the latest numbers from ${on.map((c) => c.label).join(", ")} onto the map, and save anything notable as a find.`)
      .then((r) => {
        setPull(r.id);
        onReload();
      })
      .catch((e: Error) => setRowError(e.message));

  if (error && !list) return <ErrorState message={error} onRetry={() => load()} />;

  const ready = list?.filter((c) => c.status === "connected") ?? [];
  const rest = list?.filter((c) => c.status !== "connected") ?? [];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 md:px-6 md:py-8">
        <div className="flex flex-wrap items-start gap-4">
          <p className="min-w-0 flex-1 text-sm leading-relaxed text-muted-foreground">
            Turn a tool on and agents can read it for <span className="text-foreground">{productName}</span>. They look, never change anything.
          </p>
          <Button size="sm" onClick={() => void startPull()} disabled={on.length === 0 || live || !ws.runner} title={!ws.runner ? "Needs Claude Code on this computer" : on.length === 0 ? "Turn a tool on first" : undefined}>
            {live ? <Loader2 className="animate-spin" /> : null} {live ? "Pulling…" : "Pull numbers"}
          </Button>
        </div>

        {pulling && (
          <div className="flex items-start gap-3 rounded-2xl bg-surface px-4 py-3 text-sm ring-1 ring-border" aria-live="polite">
            <p className={cn("min-w-0 flex-1 leading-relaxed", pulling.status === "failed" ? "text-destructive" : live ? "text-muted-foreground" : "text-foreground")}>
              {live ? `${pulling.progress || "Starting"}…` : pulling.response}
            </p>
            {pulling.status === "done" && (
              <Button size="sm" variant="outline" onClick={onShowMap}>
                Show on map
              </Button>
            )}
          </div>
        )}

        {rowError && (
          <p role="alert" className="text-sm text-destructive">
            {rowError}
          </p>
        )}

        {loading && !list ? (
          <div className="space-y-2" aria-busy="true" aria-label="Asking Claude for your tools">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : list && list.length === 0 ? (
          <EmptyState
            title="No tools connected to Claude yet."
            action={
              <Button size="sm" variant="outline" nativeButton={false} render={<a href={ADD_URL} target="_blank" rel="noreferrer" />}>
                Add a tool <ArrowUpRight />
              </Button>
            }
          />
        ) : (
          <>
            {ready.length > 0 && (
              <section>
                <SectionLabel count={ready.length}>Ready</SectionLabel>
                <ul className="divide-y divide-border rounded-2xl bg-surface ring-1 ring-border">
                  {ready.map((c) => (
                    <Row key={c.name} c={c} busy={busy === c.name} onToggle={(v) => toggle(c, v)} />
                  ))}
                </ul>
              </section>
            )}
            {rest.length > 0 && (
              <section>
                <SectionLabel count={rest.length}>Not signed in</SectionLabel>
                <ul className="divide-y divide-border rounded-2xl bg-surface ring-1 ring-border">
                  {rest.map((c) => (
                    <Row key={c.name} c={c} busy={false} onToggle={() => undefined} />
                  ))}
                </ul>
              </section>
            )}
            <div className="flex items-center justify-between gap-3">
              <Button size="sm" variant="ghost" className="-ml-2" nativeButton={false} render={<a href={ADD_URL} target="_blank" rel="noreferrer" />}>
                Add a tool <ArrowUpRight />
              </Button>
              <Button size="sm" variant="ghost" className="-mr-2" onClick={() => load(true)} disabled={loading}>
                <RotateCw className={cn(loading && "animate-spin")} /> Check again
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
