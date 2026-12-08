// Going live (docs/explorations/next-results-and-first-board.md, 1.1 and 1.2; core/live.ts). After Ship, and
// in a piece of copy's panel: where each piece goes, the link to use with its ref already on it, and "It's
// live", which starts its results' clock (Undo in the toast). A piece shipped as a pull request says it goes
// live when that merges. The first time anything goes live, one sheet asks where sign-ups and payments show
// up, listing the tools already connected to Claude; ticking one lets Claude read it, read-only, under the
// existing read rules. Tract never puts anything out itself.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Radio } from "lucide-react";
import { useState } from "react";
import { liveWords, taggedLinks, whereItGoes } from "@core/live.ts";
import type { Connector, Workspace } from "@core/types.ts";
import { CopyLine } from "@/components/patterns/CopyLine";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn } from "@/lib/utils";

// The tools that can see visits, sign-ups and payments: the ones Tract's results read from.
const READS_RESULTS = /vercel|posthog|stripe|plausible|google.?analytics|ga4|fathom|umami|segment|mixpanel|amplitude/i;

// Each piece of copy: where it goes, its links with the ref on, and whether it's live.
export function GoingLive({ ws, assets, onReload, solid = false, className }: { ws: Workspace; assets: string[]; onReload: () => void; solid?: boolean; className?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  // "Live since today" reads against when the panel opened.
  const [now] = useState(Date.now);
  const qc = useQueryClient();
  const reload = () => {
    onReload();
    void qc.invalidateQueries({ queryKey: keys.portfolio });
  };
  const copy = assets.flatMap((id) => ws.assets.find((a) => a.id === id) ?? []);
  if (!copy.length) return null;
  const frameOf = (id: string) => ws.architecture.nodes.find((n) => n.kind === "copy" && n.copy === id)?.frame ?? null;
  const live = (id: string) => {
    setBusy(id);
    setError(null);
    api
      .goLive(ws.product, id)
      .then(
        (r) => {
          reload();
          toast.show("It's live. Results count from now", { label: "Undo", run: () => void api.undoLive(ws.product, id).then(reload, (e: Error) => setError(e.message)) });
          if (r.ask) setAsking(true);
        },
        (e: Error) => setError(e.message),
      )
      .finally(() => setBusy(null));
  };
  // The first piece still to put out carries the screen's one solid button (after Ship).
  const firstOut = copy.find((a) => !ws.live?.[a.id] && !(ws.merging ?? []).includes(a.id))?.id ?? null;
  return (
    <section aria-label="Going live" className={cn("space-y-3", className)}>
      <ul className="divide-y divide-border rounded-panel ring-1 ring-border">
        {copy.map((a) => {
          const since = ws.live?.[a.id] ?? null;
          const merging = !since && (ws.merging ?? []).includes(a.id);
          const links = taggedLinks(`${a.shown.title}\n${a.shown.body}`, a.id);
          const main = solid && firstOut === a.id;
          return (
            <li key={a.id} data-live={a.id} className="space-y-2 px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{whereItGoes(a.kind, frameOf(a.id))}</p>
                  <p className="truncate text-xs text-muted-foreground">{a.title.trim() || a.shown.body.split("\n")[0] || "Untitled"}</p>
                </div>
                {since ? (
                  <span className="flex items-center gap-1.5 text-sm text-success">
                    <Radio className="size-3.5" aria-hidden="true" />
                    {liveWords(since, now)}
                  </span>
                ) : merging ? (
                  <span className="text-sm text-muted-foreground">Goes live when the pull request merges</span>
                ) : (
                  <Button size="sm" variant={main ? "default" : "outline"} disabled={busy === a.id} onClick={() => live(a.id)}>
                    It's live
                  </Button>
                )}
              </div>
              {links.length ? (
                <div className="space-y-1.5">
                  {links.map((l) => (
                    <CopyLine key={l} text={l} label={`the link for ${whereItGoes(a.kind, frameOf(a.id)).toLowerCase()}`} />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No link in these words yet. Add one and it carries ?ref={a.id}, so what comes back traces to them.</p>
              )}
            </li>
          );
        })}
      </ul>
      {!copy.every((a) => ws.live?.[a.id]) && <p className="text-xs text-muted-foreground">Put it out yourself, then press It's live. Results are read every 5 minutes for the first hour, hourly for two days, then daily.</p>}
      {ws.channels?.says && (
        <p aria-label="Which channel brought sign-ups" className="text-sm text-foreground">
          {ws.channels.says}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <WhereResults product={ws.product} open={asking} onDone={() => (setAsking(false), reload())} />
    </section>
  );
}

// Asked once, the first time anything goes live: where do sign-ups and payments show up?
export function WhereResults({ product, open, onDone }: { product: string; open: boolean; onDone: () => void }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.connectors(product), queryFn: () => api.connectors(product), enabled: open, refetchOnWindowFocus: false });
  const tools = (query.data ?? []).filter((c) => c.status === "connected" && c.reads > 0 && (READS_RESULTS.test(c.label) || READS_RESULTS.test(c.name)));
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = picked ?? new Set(tools.filter((c) => c.on).map((c) => c.name));
  const flip = (c: Connector) => setPicked(chosen.has(c.name) ? new Set([...chosen].filter((x) => x !== c.name)) : new Set([...chosen, c.name]));
  const finish = (save: boolean) => {
    setBusy(true);
    setError(null);
    (async () => {
      if (save) for (const c of tools) if (chosen.has(c.name) !== c.on) await api.connect(product, c.name, chosen.has(c.name));
      await api.askedWhere(product);
    })()
      .then(
        () => {
          void qc.invalidateQueries({ queryKey: keys.connectors(product) });
          setPicked(null);
          onDone();
        },
        (e: Error) => setError(e.message),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Sheet open={open} onOpenChange={(o) => !o && finish(false)} title="Where do sign-ups and payments show up?" className="max-w-md">
      <div className="space-y-4 overflow-y-auto p-5">
        <p className="text-sm text-muted-foreground">Tick the tools that see them. Claude reads them every hour for two days, then daily, and never changes anything in them.</p>
        {query.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : tools.length ? (
          <ul aria-label="Connected tools" className="divide-y divide-border rounded-panel ring-1 ring-border">
            {tools.map((c) => (
              <li key={c.name}>
                <label className="flex items-center gap-3 px-3.5 py-3 text-sm text-foreground">
                  <input type="checkbox" className="size-4 accent-foreground" checked={chosen.has(c.name)} onChange={() => flip(c)} />
                  <span className="min-w-0 flex-1">
                    <span className="block">{c.label}</span>
                    {c.says && <span className="block text-xs text-muted-foreground">{c.says}</span>}
                  </span>
                  {c.on && <Check className="size-4 text-success" aria-label="Already read" />}
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-foreground">None of Vercel, PostHog or Stripe is connected to Claude yet. Connect one in Claude, then turn it on in Settings.</p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button disabled={busy} onClick={() => finish(true)}>
            Done
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => finish(false)}>
            Not now
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
