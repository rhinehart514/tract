// The GTM IDE shell: views on the left, the workspace in the middle, the branch
// switch on top. Map views (Index, Canvas, Gallery, Compare) work on one product's
// architecture; Intelligence, Execution and Truth are the signal, drafts and truth.

import { Check, GitBranch, GitCompare, LayoutGrid, List, Plug, Radar, Search, Send, ShieldCheck, Workflow } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Ghost } from "@core/architecture.ts";
import type { ArchMetrics, Offer, State } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useProposal } from "@/hooks/useProposal";
import { useWorkspace } from "@/hooks/useWorkspace";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CanvasView } from "@/views/CanvasView";
import { CompareView } from "@/views/CompareView";
import { ConnectorsView } from "@/views/ConnectorsView";
import { DeepView } from "@/views/DeepView";
import { DraftsView } from "@/views/DraftsView";
import { FieldView } from "@/views/FieldView";
import { GalleryView } from "@/views/GalleryView";
import { IndexView, type IndexTarget } from "@/views/IndexView";

const VIEWS = [
  { id: "index", label: "Index", icon: List },
  { id: "canvas", label: "Canvas", icon: Workflow },
  { id: "gallery", label: "Gallery", icon: LayoutGrid },
  { id: "compare", label: "Compare", icon: GitCompare },
  { id: "intelligence", label: "Intelligence", icon: Radar },
  { id: "execution", label: "Execution", icon: Send },
  { id: "truth", label: "Truth", icon: ShieldCheck },
  { id: "connectors", label: "Connectors", icon: Plug },
] as const;
type ViewId = (typeof VIEWS)[number]["id"];
const MAP_VIEWS: ViewId[] = ["index", "canvas", "gallery", "compare"];

const fromHash = (): ViewId => {
  const h = window.location.hash.replace(/^#\/?/, "");
  return (VIEWS.find((v) => v.id === h)?.id ?? "canvas") as ViewId;
};

// After Caliper UI's animated sidebar (21st.dev): one highlight glides to the
// active item instead of each row repainting.
const NAV_ROW = 36;
function NavGroup({ views, active, render }: { views: readonly (typeof VIEWS)[number][]; active: ViewId; render: (v: (typeof VIEWS)[number]) => React.ReactNode }) {
  const i = views.findIndex((v) => v.id === active);
  return (
    <div className="relative px-3">
      <span
        aria-hidden="true"
        className={cn("absolute inset-x-3 top-0 rounded-lg bg-background shadow-tile ring-1 ring-border transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none", i < 0 && "opacity-0")}
        style={{ height: NAV_ROW, transform: `translateY(${Math.max(0, i) * NAV_ROW}px)` }}
      />
      {views.map((v) => render(v))}
    </div>
  );
}

function BranchSwitch({ branch, branches, onBranch, onNew }: { branch: string; branches: { name: string; createdBy: string }[]; onBranch: (b: string) => void; onNew: () => void }) {
  return (
    <Menu>
      <MenuTrigger render={<Button size="sm" variant="outline" className="max-w-56" />}>
        <GitBranch className={cn(branch !== "production" && "text-primary")} />
        <span className="truncate">{branch === "production" ? "Production" : branch}</span>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem onClick={() => onBranch("production")}>
          {branch === "production" ? <Check /> : <span className="size-4" />} Production
        </MenuItem>
        {branches.length > 0 && <MenuLabel>Proposed</MenuLabel>}
        {branches.map((b) => (
          <MenuItem key={b.name} onClick={() => onBranch(b.name)}>
            {branch === b.name ? <Check /> : <span className="size-4" />}
            <span className="min-w-0 flex-1 truncate">{b.name}</span>
            <span className="text-xs text-muted-foreground">{b.createdBy}</span>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onClick={onNew}>
          <GitBranch /> New branch from here
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [offers, setOffers] = useState<Record<string, Offer>>({});
  const [view, setViewRaw] = useState<ViewId>(fromHash);
  const [branch, setBranch] = useState("production");
  const [selected, setSelected] = useState<string[]>([]);
  const [deepPane, setDeepPane] = useState<"truth" | "flow">("truth");
  const [openMove, setOpenMove] = useState<number | null>(null);
  const [finding, setFinding] = useState(false);
  const [findMsg, setFindMsg] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [scores, setScores] = useState<{ metrics: ArchMetrics | null; marks: Record<string, Ghost> }>({ metrics: null, marks: {} });

  const product = picked ?? state?.products[0]?.id ?? null;
  const { ws, error: wsError, reload, save, setError: setWsError } = useWorkspace(product, branch);
  const review = useProposal(ws, view === "canvas", save, reload);
  const [compareTo, setCompareTo] = useState<string | null>(null);

  // While an agent works, follow it: progress and its branch arrive without a click.
  const agentRunning = ws?.requests.some((r) => r.status === "running") ?? false;
  useEffect(() => {
    if (!agentRunning) return;
    const t = setInterval(reload, 1500);
    return () => clearInterval(t);
  }, [agentRunning, reload]);

  const setView = useCallback((v: ViewId) => {
    setViewRaw(v);
    window.history.replaceState(null, "", `#/${v}`);
  }, []);
  useEffect(() => {
    const on = () => setViewRaw(fromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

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

  const versions = state?.products.map((p) => `${p.id}:${p.truthVersion}:${p.claims.verified}:${p.claims.stale}:${p.claims.removed}`).join(",") ?? "";
  useEffect(() => {
    const ids = versions ? versions.split(",").map((v) => v.split(":")[0] ?? "") : [];
    Promise.all(ids.map((id) => api.offer(id).then((o) => [id, o] as const)))
      .then((e) => setOffers(Object.fromEntries(e)))
      .catch(() => setOffers({}));
  }, [versions]);

  // Scores for the current map, and what this branch adds or changes against production.
  useEffect(() => {
    if (!ws) return;
    let live = true;
    api
      .compare(ws.product, "production", ws.branch)
      .then((c) => {
        if (!live) return;
        const marks: Record<string, Ghost> = {};
        if (ws.branch !== "production") {
          for (const n of c.diff.added) marks[n.id] = "new";
          for (const x of c.diff.changed) marks[x.after.id] = "changed";
        }
        setScores({ metrics: c.metrics[1], marks });
      })
      .catch(() => live && setScores({ metrics: null, marks: {} }));
    return () => {
      live = false;
    };
  }, [ws]);

  const openBranch = (b: string) => {
    setBranch(b);
    setSelected([]);
    setView("canvas");
  };

  const createBranch = () => {
    if (!product || !naming) return;
    const name = naming
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    api
      .createBranch(product, name, "", branch)
      .then(() => {
        setNaming(null);
        setBranchError(null);
        openBranch(name);
      })
      .catch((e: Error) => setBranchError(e.message));
  };

  const find = async () => {
    if (!product) return;
    setFinding(true);
    setFindMsg(null);
    try {
      const r = await api.find(product);
      setFindMsg(`${r.added} new${r.errors.length ? `, ${r.errors.length} failed` : ""}`);
      refresh();
    } catch (e) {
      setFindMsg((e as Error).message);
    } finally {
      setFinding(false);
    }
  };

  const openIndex = (t: IndexTarget) => {
    if (t.kind === "node") {
      setSelected([t.id]);
      setView("canvas");
    } else if (t.kind === "branch") openBranch(t.name);
    else if (t.kind === "draft") {
      setOpenMove(t.id);
      setView("execution");
    } else if (t.kind === "find") setView("intelligence");
    else {
      setDeepPane("truth");
      setView("truth");
    }
  };

  if (error && !state) return <ErrorState message={`Can't reach gtm: ${error}`} onRetry={refresh} />;

  const inProduct = <T extends { product: string }>(x: T) => x.product === product;
  const counts: Partial<Record<ViewId, number>> = {
    canvas: ws?.requests.filter((r) => r.status === "open").length ?? 0,
    compare: ws?.branches.length ?? 0,
    intelligence: state?.signals.filter((s) => s.status === "open" && inProduct(s)).length ?? 0,
    execution: (state?.frames.filter((f) => (f.status === "draft" || f.status === "staged") && inProduct(f)).length ?? 0) + (state?.batches.filter((b) => b.state === "pending_human" && b.createdBy !== "you" && inProduct(b)).length ?? 0),
    truth: (state?.proposals.filter(inProduct).length ?? 0) + (state?.alerts.filter((a) => a.severity !== "info" && inProduct(a)).length ?? 0),
  };
  const hot: ViewId[] = ["execution", "truth"];
  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[1];
  const isMap = MAP_VIEWS.includes(view);

  const navItem = (v: (typeof VIEWS)[number], compact: boolean) => {
    const Icon = v.icon;
    const n = counts[v.id] ?? 0;
    const active = view === v.id;
    return (
      <button
        key={v.id}
        type="button"
        onClick={() => setView(v.id)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex shrink-0 items-center gap-2.5 text-sm transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
          compact ? "h-8 rounded-full px-3" : "h-9 w-full rounded-lg px-3",
          compact && active && "bg-muted",
          active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon className={cn("size-4 shrink-0", active && "text-primary")} aria-hidden="true" />
        <span className={cn(!compact && "flex-1 text-left")}>{v.label}</span>
        {n > 0 && <span className={cn("font-mono text-xs tabular-nums", hot.includes(v.id) ? "text-primary" : "text-muted-foreground")}>{n}</span>}
      </button>
    );
  };

  return (
    <div className="flex h-full min-w-0">
      <nav aria-label="Views" className="hidden w-56 shrink-0 flex-col border-r border-border bg-surface/40 md:flex">
        <div className="flex h-14 items-center gap-2 px-4">
          <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground shadow-tile">
            <Radar className="size-4" aria-hidden="true" />
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">gtm</span>
        </div>
        <div className="px-3 pb-3">
          <select
            id="product"
            aria-label="Product"
            value={product ?? ""}
            onChange={(e) => {
              setPicked(e.target.value);
              setBranch("production");
              setSelected([]);
            }}
            className="h-9 w-full rounded-lg bg-background px-2.5 text-sm font-medium text-foreground ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            {state?.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <NavGroup views={VIEWS.slice(0, 4)} active={view} render={(v) => navItem(v, false)} />
        <div className="mx-5 my-3 h-px bg-border" />
        <NavGroup views={VIEWS.slice(4)} active={view} render={(v) => navItem(v, false)} />
        <p className="mt-auto px-5 py-4 text-xs leading-relaxed text-muted-foreground">
          Agents connect with <span className="font-mono text-foreground">gtm mcp</span>. They propose; you merge.
        </p>
      </nav>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4 md:px-5">
          <h1 className="flex min-w-0 items-center gap-2 text-sm">
            <span className="truncate text-muted-foreground">{state?.products.find((p) => p.id === product)?.name}</span>
            <span className="text-muted-foreground/50">/</span>
            <span className="truncate font-medium text-foreground">{current.label}</span>
          </h1>
          <span className="ml-auto flex min-w-0 items-center gap-2">
            {isMap && ws && naming === null && (
              <>
                {branch !== "production" && view !== "compare" && (
                  <Button size="sm" variant="ghost" onClick={() => setView("compare")}>
                    <GitCompare /> Review
                  </Button>
                )}
                <BranchSwitch branch={branch} branches={ws.branches} onBranch={openBranch} onNew={() => setNaming("")} />
              </>
            )}
            {isMap && naming !== null && (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  createBranch();
                }}
              >
                <Input id="branch-name" autoFocus placeholder="branch-name" value={naming} onChange={(e) => setNaming(e.target.value)} className="h-8 w-40 font-mono" onKeyDown={(e) => e.key === "Escape" && setNaming(null)} />
                <Button size="sm" type="submit" disabled={!naming.trim()}>
                  Create
                </Button>
                <Button size="sm" variant="ghost" type="button" onClick={() => (setNaming(null), setBranchError(null))}>
                  Cancel
                </Button>
              </form>
            )}
            {view === "intelligence" && (
              <>
                {findMsg && (
                  <span className="hidden truncate text-sm text-muted-foreground lg:inline" aria-live="polite">
                    {findMsg}
                  </span>
                )}
                <Button variant="outline" size="sm" onClick={() => void find()} disabled={finding || !product}>
                  <Search /> {finding ? "Finding…" : "Find"}
                </Button>
              </>
            )}
          </span>
        </header>
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2 md:hidden">
          <select
            aria-label="Product"
            value={product ?? ""}
            onChange={(e) => {
              setPicked(e.target.value);
              setBranch("production");
            }}
            className="h-8 shrink-0 rounded-full bg-surface px-3 text-sm text-foreground ring-1 ring-border"
          >
            {state?.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {VIEWS.map((v) => navItem(v, true))}
        </div>
        {(branchError || wsError) && (
          <p role="alert" className="flex items-center justify-between gap-3 border-b border-border bg-destructive/10 px-5 py-2 text-sm text-destructive">
            {branchError ?? wsError}
            <Button size="sm" variant="ghost" onClick={() => (setBranchError(null), setWsError(null))}>
              Dismiss
            </Button>
          </p>
        )}

        {!state ? (
          <div className="flex-1 space-y-3 p-8" aria-busy="true" aria-label="Loading">
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        ) : state.products.length === 0 ? (
          <EmptyState title="Run `gtm init` in a product repo to start." />
        ) : (isMap || view === "connectors") && !ws ? (
          wsError ? (
            <ErrorState message={wsError} onRetry={reload} />
          ) : (
            <div className="flex-1 p-8" aria-busy="true" aria-label="Loading map">
              <Skeleton className="h-full w-full rounded-2xl" />
            </div>
          )
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1">
            {view === "canvas" && ws && (
              <CanvasView
                ws={ws}
                signals={state.signals}
                metrics={scores.metrics}
                marks={scores.marks}
                review={review}
                onCompare={() => {
                  setCompareTo(review.proposal?.branch.name ?? null);
                  setView("compare");
                }}
                selected={selected} onSelect={setSelected} onChange={save} onReload={reload} />
            )}
            {view === "connectors" && ws && (
              <ConnectorsView key={ws.product} ws={ws} productName={state.products.find((p) => p.id === product)?.name ?? ""} onReload={reload} onShowMap={() => setView("canvas")} />
            )}
            {view === "gallery" && ws && <GalleryView ws={ws} signals={state.signals} selected={selected} onSelect={setSelected} onChange={save} onReload={reload} />}
            {view === "compare" && ws && (
              <CompareView
                key={`${ws.product}:${ws.branches.length}:${compareTo ?? ""}`}
                ws={ws}
                focus={compareTo}
                onOpen={openBranch}
                onMerged={() => {
                  setBranch("production");
                  reload();
                  setView("canvas");
                }}
                onDropped={() => {
                  setBranch("production");
                  reload();
                }}
              />
            )}
            {view === "index" && ws && <IndexView ws={ws} state={state} offer={product ? offers[product] : undefined} onOpen={openIndex} />}
            {view === "intelligence" && (
              <FieldView
                state={state}
                product={product}
                offers={offers}
                wide={wide}
                onRefresh={refresh}
                onOpenMove={(id) => {
                  refresh();
                  setOpenMove(id);
                  setView("execution");
                }}
                onOpenDrafts={() => setView("execution")}
                onOpenTruth={() => {
                  setDeepPane("truth");
                  setView("truth");
                }}
              />
            )}
            {view === "execution" && <DraftsView state={state} product={product} offers={offers} openId={openMove} onOpen={setOpenMove} onRefresh={refresh} />}
            {view === "truth" && <DeepView state={state} product={product} offers={offers} onRefresh={refresh} pane={deepPane} onPane={setDeepPane} />}
          </div>
        )}
      </main>
    </div>
  );
}
