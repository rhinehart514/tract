// Tools: the ones you already connected to Claude (Vercel, Gmail, Stripe…). Put one
// on and Claude can read it for this product; it never changes anything in it.

import { ArrowUpRight, RotateCw } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Connector } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn } from "@/lib/utils";

const ADD_URL = "https://claude.ai/settings/connectors";

// Tools already on come first; the order then holds while you flip switches.
const onFirst = (l: Connector[]): Connector[] => [...l].sort((a, b) => Number(b.on) - Number(a.on));

const noteOf = (c: Connector): string => {
  if (c.status === "needs-auth") return "Sign in to Claude to use it";
  if (c.status === "failed") return "Didn't connect. Check it in Claude.";
  if (c.reads === 0) return "Can't be limited to reading";
  return c.on ? "Claude can read it" : "Off";
};

// Without onToggle the connector can't be turned on yet (not signed in), so it shows no switch.
function Row({ c, busy, onToggle }: { c: Connector; busy: boolean; onToggle?: (on: boolean) => void }) {
  const usable = c.status === "connected" && c.reads > 0;
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-tile text-sm ring-1 ring-border", c.on ? "bg-foreground text-background" : "bg-muted/60 text-foreground")} aria-hidden="true">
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
        onToggle && <Switch aria-label={`Let Claude read ${c.label} for this product`} checked={c.on} disabled={!usable || busy} onCheckedChange={onToggle} />
      )}
    </li>
  );
}

export function ConnectorsView({ product, productName, onChanged }: { product: string; productName: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const key = keys.connectors(product);
  // Asking Claude for its tools is slow: only on open and on "Check again", not on focus.
  const query = useQuery({ queryKey: key, queryFn: () => api.connectors(product).then(onFirst), refetchOnWindowFocus: false });
  const recheck = useMutation({
    mutationFn: () => api.connectors(product, true).then(onFirst),
    onSuccess: (l) => qc.setQueryData(key, l),
  });
  const toggle = useMutation({
    mutationFn: ({ c, on }: { c: Connector; on: boolean }) => api.connect(product, c.name, on),
    onSuccess: (l) => {
      qc.setQueryData(key, (prev: Connector[] | undefined) => prev?.map((x) => l.find((y) => y.name === x.name) ?? x) ?? l);
      onChanged();
    },
  });
  const list = query.data ?? null;
  const loading = query.isFetching || recheck.isPending;
  const busy = toggle.isPending ? toggle.variables.c.name : null;
  const rowError = toggle.error?.message ?? null;

  if (query.error && !list) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;

  const ready = list?.filter((c) => c.status === "connected") ?? [];
  const rest = list?.filter((c) => c.status !== "connected") ?? [];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 md:px-6 md:py-8">
        <p className="text-sm leading-relaxed text-muted-foreground">
          Turn a tool on and Claude can read it for <span className="text-foreground">{productName}</span>. Claude only reads it, never changes anything, and only for this product. Turn off anything Claude shouldn't see.
        </p>

        {rowError && (
          <p role="alert" className="text-sm text-destructive">
            {rowError}
          </p>
        )}

        {loading && !list ? (
          <div className="space-y-2" aria-busy="true" aria-label="Asking Claude for your tools">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-tile" />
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
                <ul className="divide-y divide-border rounded-panel bg-background ring-1 ring-border">
                  {ready.map((c) => (
                    <Row key={c.name} c={c} busy={busy === c.name} onToggle={(on) => toggle.mutate({ c, on })} />
                  ))}
                </ul>
              </section>
            )}
            {rest.length > 0 && (
              <section>
                <SectionLabel count={rest.length}>Not signed in</SectionLabel>
                <ul className="divide-y divide-border rounded-panel bg-background ring-1 ring-border">
                  {rest.map((c) => (
                    <Row key={c.name} c={c} busy={false} />
                  ))}
                </ul>
              </section>
            )}
            <div className="flex items-center justify-between gap-3">
              <Button size="sm" variant="ghost" className="-ml-2" nativeButton={false} render={<a href={ADD_URL} target="_blank" rel="noreferrer" />}>
                Add a tool <ArrowUpRight />
              </Button>
              <Button size="sm" variant="ghost" className="-mr-2" onClick={() => recheck.mutate()} disabled={loading}>
                <RotateCw className={cn(loading && "animate-spin")} /> Check again
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
