import { Radar } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { State, Truth } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { ListSkeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { FlowView } from "@/views/FlowView";
import { MemoryView } from "@/views/MemoryView";
import { CanvasView } from "@/views/CanvasView";
import { QueueView } from "@/views/QueueView";

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [product, setProduct] = useState<string | null>(null);
  const [truths, setTruths] = useState<Record<string, Truth>>({});
  const [finding, setFinding] = useState(false);
  const [findMsg, setFindMsg] = useState<string | null>(null);

  // Phones get the list; panning a board at 390px is worse than scrolling one.
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 768px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const refresh = useCallback(() => {
    api
      .state()
      .then((s) => {
        setState(s);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(refresh, [refresh]);

  const versions = state?.products.map((p) => `${p.id}:${p.truthVersion}`).join(",") ?? "";
  // Reload truth only when a product's gtm/ version changes.
  useEffect(() => {
    const ids = versions ? versions.split(",").map((v) => v.split(":")[0] ?? "") : [];
    Promise.all(ids.map((id) => api.truth(id).then((t) => [id, t] as const)))
      .then((e) => setTruths(Object.fromEntries(e)))
      .catch(() => setTruths({}));
  }, [versions]);

  const find = async () => {
    const ids = product ? [product] : (state?.products.map((p) => p.id) ?? []);
    setFinding(true);
    setFindMsg(null);
    try {
      const results = await Promise.all(ids.map((id) => api.find(id)));
      const added = results.reduce((a, r) => a + r.added, 0);
      const errors = results.flatMap((r) => r.errors);
      setFindMsg(`${added} new${errors.length ? `, ${errors.length} source${errors.length > 1 ? "s" : ""} failed` : ""}`);
      refresh();
    } catch (e) {
      setFindMsg((e as Error).message);
    } finally {
      setFinding(false);
    }
  };

  if (error && !state) return <ErrorState message={`Can't reach gtm: ${error}`} onRetry={refresh} />;

  const waiting = state?.cards.filter((c) => (!product || c.product === product) && ["found", "writing", "approved", "replied"].includes(c.lane)).length ?? 0;
  const proposals = state?.rules.filter((r) => r.status === "proposed" && (!product || r.product === product)).length ?? 0;

  return (
    <Tabs defaultValue="queue" className="h-full">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2">
        <span className="flex items-center gap-2 font-mono text-sm font-medium text-foreground">
          <Radar className="size-4 text-primary" aria-hidden="true" /> gtm
        </span>
        <select
          id="product"
          aria-label="Product"
          value={product ?? ""}
          onChange={(e) => setProduct(e.target.value || null)}
          className="h-8 max-w-48 min-w-0 rounded-md border border-input bg-transparent px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">All products</option>
          {state?.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <TabsList>
          <TabsTrigger value="queue">
            Canvas <span className="font-mono text-muted-foreground tabular-nums">{waiting}</span>
          </TabsTrigger>
          <TabsTrigger value="flow">Flow</TabsTrigger>
          <TabsTrigger value="memory">
            Memory {proposals > 0 && <span className="font-mono text-primary tabular-nums">{proposals}</span>}
          </TabsTrigger>
        </TabsList>
        <span className="ml-auto flex items-center gap-3">
          {findMsg && (
            <span className="text-sm text-muted-foreground" aria-live="polite">
              {findMsg}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={() => void find()} disabled={finding || !state?.products.length}>
            {finding ? "Finding…" : "Run Find"}
          </Button>
        </span>
      </header>

      {!state ? (
        <div className="flex min-h-0 min-w-0 flex-1">
          <div className="w-full md:w-96 md:border-r md:border-border">
            <ListSkeleton />
          </div>
        </div>
      ) : state.products.length === 0 ? (
        <EmptyState title="No products yet. Run `gtm init` inside a product repo, then open gtm again." />
      ) : (
        <>
          <TabsContent value="queue" className="flex min-h-0 min-w-0 flex-1">
            {wide ? (
              <CanvasView state={state} product={product} truths={truths} onRefresh={refresh} />
            ) : (
              <QueueView state={state} product={product} truths={truths} onRefresh={refresh} />
            )}
          </TabsContent>
          <TabsContent value="flow" className="flex min-h-0 min-w-0 flex-1">
            <FlowView state={state} product={product} truths={truths} />
          </TabsContent>
          <TabsContent value="memory" className="flex min-h-0 min-w-0 flex-1">
            <MemoryView state={state} product={product} onRefresh={refresh} />
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}
