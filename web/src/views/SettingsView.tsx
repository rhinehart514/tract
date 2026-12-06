// Set once and left alone, per product: which of your Claude tools Claude may read for it (only
// read, never change), whether agents' board changes are kept as they land, and the rules your
// copy follows (mostly made from your own edits).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, RotateCw } from "lucide-react";
import { useState } from "react";
import type { Connector, StrategyRule } from "@core/types.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { IconTile, ListRow } from "@/components/patterns/ListRow";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn, messageOf } from "@/lib/utils";

const ADD_URL = "https://claude.ai/settings/connectors";

const ruleWords = (r: StrategyRule): string => {
  if (r.kind === "avoid") return `Never say “${r.value}”`;
  if (r.kind === "max_words") return `At most ${r.value} words`;
  if (r.kind === "max_items") return `At most ${r.value} items`;
  if (r.kind !== "replace") return r.value;
  const [from = "", to = ""] = r.value.split("->").map((x) => x.trim());
  return `Say “${to}”, not “${from}”`;
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 border-b border-border px-6 py-5 last:border-0">
      <h2 className="text-sm font-medium">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsView({ product, productName, rules, trusted, onChanged }: { product: string; productName: string; rules: StrategyRule[]; trusted: boolean; onChanged: () => void }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Section title={`Tools Claude may read for ${productName}`}>
        <Tools product={product} onChanged={onChanged} />
      </Section>
      <Section title="Agents">
        <Trust product={product} trusted={trusted} onChanged={onChanged} />
      </Section>
      <Section title="Rules your copy follows">
        {rules.length === 0 && <p className="text-sm text-muted-foreground">None yet. When you cut or swap words in copy, Tract offers to make it a rule.</p>}
        <ul className="divide-y divide-border rounded-panel ring-1 ring-border empty:hidden">
          {rules.map((r) => (
            <li key={r.id} className="px-3.5 py-2.5 text-sm">
              {ruleWords(r)}
              {r.scope !== "global" && <span className="text-muted-foreground"> · {r.scope.replace(":", ": ")}</span>}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

// The person's switch: agents' board changes are kept as they land. Copy, publishing and sending still wait.
function Trust({ product, trusted, onChanged }: { product: string; trusted: boolean; onChanged: () => void }) {
  const [on, setOn] = useState(trusted);
  const [error, setError] = useState<string | null>(null);
  const flip = (next: boolean) => {
    setOn(next);
    api.setTrust(product, next).then(onChanged, (e: unknown) => {
      setOn(!next);
      setError(messageOf(e));
    });
  };
  return (
    <label className="flex items-start gap-3 rounded-tile bg-surface p-3 ring-1 ring-border">
      <Switch checked={on} onCheckedChange={flip} aria-label="Keep agents' board changes as they land" className="mt-0.5" />
      <span className="min-w-0">
        <span className="block text-sm text-foreground">Keep agents' board changes as they land</span>
        <span className={cn("block text-xs", error ? "text-destructive" : "text-muted-foreground")}>{error ?? "Copy, publishing and sending still wait for you. Undo still works."}</span>
      </span>
    </label>
  );
}

const noteOf = (c: Connector): string => {
  if (c.status === "needs-auth") return "Sign in to Claude to use it";
  if (c.status === "failed") return "Didn't connect. Check it in Claude.";
  if (c.reads === 0) return "Can't be limited to reading";
  return c.on ? "Claude can read it" : "Off";
};

const AddTool = ({ children }: { children: React.ReactNode }) => (
  <Button size="sm" variant="ghost" className="-ml-2" nativeButton={false} render={<a href={ADD_URL} target="_blank" rel="noreferrer" />}>
    {children} <ArrowUpRight />
  </Button>
);

// The tools you already connected to Claude (Vercel, Gmail, Stripe…). Asking Claude for them is
// slow: only on open and on "Check again". Tools already on come first, and stay put while you flip.
function Tools({ product, onChanged }: { product: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const key = keys.connectors(product);
  const onFirst = (l: Connector[]) => [...l].sort((a, b) => Number(b.on) - Number(a.on));
  const query = useQuery({ queryKey: key, queryFn: () => api.connectors(product).then(onFirst), refetchOnWindowFocus: false });
  const recheck = useMutation({ mutationFn: () => api.connectors(product, true).then(onFirst), onSuccess: (l) => qc.setQueryData(key, l) });
  const toggle = useMutation({
    mutationFn: ({ c, on }: { c: Connector; on: boolean }) => api.connect(product, c.name, on),
    onSuccess: (l) => {
      qc.setQueryData(key, (prev: Connector[] | undefined) => prev?.map((x) => l.find((y) => y.name === x.name) ?? x) ?? l);
      onChanged();
    },
  });
  const list = query.data;
  if (query.error && !list) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!list) return <Skeleton className="h-28 w-full rounded-panel" />;
  if (list.length === 0) return <AddTool>No tools connected to Claude yet. Add one</AddTool>;
  return (
    <>
      {toggle.error && (
        <p role="alert" className="text-sm text-destructive">
          {toggle.error.message}
        </p>
      )}
      <ul className="divide-y divide-border rounded-panel ring-1 ring-border">
        {list.map((c) => (
          <li key={c.name}>
            <ListRow
              tile={<IconTile strong={c.on}>{c.label.slice(0, 1)}</IconTile>}
              title={c.label}
              sub={noteOf(c)}
              tone={c.status === "failed" ? "error" : "quiet"}
              action={c.status === "needs-auth" ? <AddTool>Sign in</AddTool> : <Switch aria-label={`Let Claude read ${c.label} for this product`} checked={c.on} disabled={c.status !== "connected" || c.reads === 0 || toggle.isPending} onCheckedChange={(on) => toggle.mutate({ c, on })} />}
            />
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between">
        <AddTool>Add a tool</AddTool>
        <Button size="sm" variant="ghost" className="-mr-2" onClick={() => recheck.mutate()} disabled={query.isFetching || recheck.isPending}>
          <RotateCw className={cn(recheck.isPending && "animate-spin")} /> Check again
        </Button>
      </div>
    </>
  );
}
