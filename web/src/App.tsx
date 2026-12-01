import { Radar } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { State, Truth } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { DeepView } from "@/views/DeepView";
import { FieldView } from "@/views/FieldView";
import { MovesView } from "@/views/MovesView";

type Tab = "field" | "moves" | "deep";

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [product, setProduct] = useState<string | null>(null);
  const [truths, setTruths] = useState<Record<string, Truth>>({});
  const [tab, setTab] = useState<Tab>("field");
  const [openMove, setOpenMove] = useState<number | null>(null);
  const [finding, setFinding] = useState(false);
  const [findMsg, setFindMsg] = useState<string | null>(null);

  // Phones get lists; panning a canvas at 390px is worse than scrolling.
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

  // Reload truth only when a product's gtm/ version changes.
  const versions = state?.products.map((p) => `${p.id}:${p.truthVersion}`).join(",") ?? "";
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
      setFindMsg(`${added} new signal${added === 1 ? "" : "s"}${errors.length ? `, ${errors.length} source${errors.length > 1 ? "s" : ""} failed` : ""}`);
      refresh();
    } catch (e) {
      setFindMsg((e as Error).message);
    } finally {
      setFinding(false);
    }
  };

  if (error && !state) return <ErrorState message={`Can't reach gtm: ${error}`} onRetry={refresh} />;

  const inProduct = <T extends { product: string }>(x: T) => !product || x.product === product;
  const openSignals = state?.signals.filter((s) => s.status === "open" && inProduct(s)).length ?? 0;
  const openMoves = state?.moves.filter((m) => (m.status === "draft" || m.status === "approved") && inProduct(m)).length ?? 0;
  const proposals = state?.rules.filter((r) => r.status === "proposed" && inProduct(r)).length ?? 0;

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="h-full">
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
          <TabsTrigger value="field">
            Field <span className="font-mono text-muted-foreground tabular-nums">{openSignals}</span>
          </TabsTrigger>
          <TabsTrigger value="moves">
            Moves {openMoves > 0 && <span className="font-mono text-primary tabular-nums">{openMoves}</span>}
          </TabsTrigger>
          <TabsTrigger value="deep">
            Deep {proposals > 0 && <span className="font-mono text-primary tabular-nums">{proposals}</span>}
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
        <div className="grid flex-1 grid-cols-1 gap-6 p-8 md:grid-cols-3" aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 rounded-lg border border-border p-3">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-4/5" />
            </div>
          ))}
        </div>
      ) : state.products.length === 0 ? (
        <EmptyState title="No products yet. Run `gtm init` inside a product repo, then open gtm again." />
      ) : (
        <>
          <TabsContent value="field" className="flex min-h-0 min-w-0 flex-1">
            <FieldView
              state={state}
              product={product}
              truths={truths}
              wide={wide}
              onRefresh={refresh}
              onOpenMove={(id) => {
                refresh();
                setOpenMove(id);
                setTab("moves");
              }}
            />
          </TabsContent>
          <TabsContent value="moves" className="flex min-h-0 min-w-0 flex-1">
            <MovesView state={state} product={product} truths={truths} openId={openMove} onOpen={setOpenMove} onRefresh={refresh} />
          </TabsContent>
          <TabsContent value="deep" className="flex min-h-0 min-w-0 flex-1">
            <DeepView state={state} product={product} truths={truths} onRefresh={refresh} />
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}
