import { Radar, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Offer, State } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { api } from "@/lib/api";
import { DeepView } from "@/views/DeepView";
import { FieldView } from "@/views/FieldView";
import { DraftsView } from "@/views/DraftsView";

type Tab = "field" | "moves" | "deep";

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [product, setProduct] = useState<string | null>(null);
  const [offers, setOffers] = useState<Record<string, Offer>>({});
  const [deepPane, setDeepPane] = useState<"truth" | "flow">("truth");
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

  // Reload offers when gtm/ or claim health changes.
  const versions = state?.products.map((p) => `${p.id}:${p.truthVersion}:${p.claims.verified}:${p.claims.stale}:${p.claims.removed}`).join(",") ?? "";
  useEffect(() => {
    const ids = versions ? versions.split(",").map((v) => v.split(":")[0] ?? "") : [];
    Promise.all(ids.map((id) => api.offer(id).then((o) => [id, o] as const)))
      .then((e) => setOffers(Object.fromEntries(e)))
      .catch(() => setOffers({}));
  }, [versions]);

  const find = async () => {
    const ids = product ? [product] : (state?.products.map((p) => p.id) ?? []);
    setFinding(true);
    setFindMsg(null);
    try {
      const results = await Promise.all(ids.map((id) => api.find(id)));
      const added = results.reduce((a, r) => a + r.added, 0);
      const errors = results.flatMap((r) => r.errors);
      setFindMsg(`${added} new${errors.length ? `, ${errors.length} failed` : ""}`);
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
  const openMoves = (state?.frames.filter((f) => (f.status === "draft" || f.status === "staged") && inProduct(f)).length ?? 0) + (state?.batches.filter((b) => b.state === "pending_human" && b.createdBy !== "you" && inProduct(b)).length ?? 0);
  const proposals = (state?.proposals.filter(inProduct).length ?? 0) + (state?.alerts.filter((a) => a.severity !== "info" && inProduct(a)).length ?? 0);

  return (
    <div className="flex h-full flex-col">
      <header className="grid grid-cols-2 items-center gap-3 px-4 py-3 md:grid-cols-3 md:px-6">
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex items-center gap-2 font-mono text-sm font-semibold text-foreground">
            <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground shadow-tile">
              <Radar className="size-4" aria-hidden="true" />
            </span>
            gtm
          </span>
          <select
            id="product"
            aria-label="Product"
            value={product ?? ""}
            onChange={(e) => setProduct(e.target.value || null)}
            className="h-8 max-w-44 min-w-0 rounded-full bg-surface px-3 text-sm text-foreground shadow-tile ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <option value="">All products</option>
            {state?.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </span>
        <span className="order-3 col-span-2 flex justify-center md:order-none md:col-span-1">
          <SegmentedControl<Tab>
            label="View"
            value={tab}
            onValueChange={setTab}
            options={[
              { value: "field", label: "Today", extra: <span className="font-mono text-muted-foreground tabular-nums">{openSignals}</span> },
              { value: "moves", label: "Drafts", extra: openMoves > 0 ? <span className="font-mono text-primary tabular-nums">{openMoves}</span> : null },
              { value: "deep", label: "How it works", extra: proposals > 0 ? <span className="size-1.5 rounded-full bg-primary" aria-label={`${proposals} proposals`} /> : null },
            ]}
          />
        </span>
        <span className="flex items-center justify-end gap-3">
          {findMsg && (
            <span className="hidden truncate text-sm text-muted-foreground lg:inline" aria-live="polite">
              {findMsg}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={() => void find()} disabled={finding || !state?.products.length}>
            <Search /> {finding ? "Finding…" : "Find"}
          </Button>
        </span>
      </header>

      {!state ? (
        <div className="grid flex-1 grid-cols-1 gap-6 p-8 md:grid-cols-3" aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 rounded-3xl bg-surface/60 p-4">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-16 w-4/5 rounded-2xl" />
            </div>
          ))}
        </div>
      ) : state.products.length === 0 ? (
        <EmptyState title="Run `gtm init` in a product repo to start." />
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 border-t border-border">
          {tab === "field" && (
            <FieldView
              state={state}
              product={product}
              offers={offers}
              wide={wide}
              onRefresh={refresh}
              onOpenMove={(id) => {
                refresh();
                setOpenMove(id);
                setTab("moves");
              }}
              onOpenDrafts={() => setTab("moves")}
              onOpenTruth={() => {
                setDeepPane("truth");
                setTab("deep");
              }}
            />
          )}
          {tab === "moves" && <DraftsView state={state} product={product} offers={offers} openId={openMove} onOpen={setOpenMove} onRefresh={refresh} />}
          {tab === "deep" && <DeepView state={state} product={product} offers={offers} onRefresh={refresh} pane={deepPane} onPane={setDeepPane} />}
        </div>
      )}
    </div>
  );
}
