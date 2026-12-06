// The Tract shell: the products, each with how many things wait on you (tabs on narrow
// screens, a menu over the canvas on wide ones), and the product's one view under it. Settings (tools, you, rules) and starting a product open
// as sheets. Everything has an address (#/p/<product>[/b/<card>][/s/settings|start]),
// so Back works and links from Claude open the exact card.

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, FileX, Plus, Settings } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLiveEvents } from "@/hooks/useLiveEvents";
import { useMedia } from "@/hooks/useMedia";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Sheet } from "@/components/ui/sheet";
import { Tooltip } from "@/components/ui/tooltip";
import { useWorkspace } from "@/hooks/useWorkspace";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { addressOf, historyStep, linkOf, SHEET_TITLE, sheetOf, type SheetId } from "@/lib/route";
import { cn } from "@/lib/utils";
import { ProductView } from "@/views/ProductView";
import { ProductViewSkeleton } from "@/views/board/parts";
import { StartView } from "@/views/StartView";
import { Recovery } from "@/views/Recovery";

// Settings opens rarely: it loads when it opens.
const SettingsView = lazy(() => import("@/views/SettingsView").then((m) => ({ default: m.SettingsView })));

export function App() {
  // What Claude and the person change shows as it happens: no polling.
  useLiveEvents();
  // From 1024px the canvas fills the window and the shell floats over it.
  const wide = useMedia("(min-width: 1024px)");
  const stateQuery = useQuery({ queryKey: keys.state, queryFn: api.state });
  const state = stateQuery.data ?? null;
  const error = stateQuery.error?.message ?? null;
  const [picked, setPicked] = useState<string | null>(() => linkOf(window.location.hash)?.product ?? null);
  const [sheet, setSheet] = useState<SheetId | null>(() => sheetOf(window.location.hash));
  const sheetPushed = useRef(false);
  const [selected, setSelected] = useState<string | null>(() => linkOf(window.location.hash)?.block ?? null);

  // A product named in the link, else the one with the most waiting on you.
  const busiest = state ? [...state.products].filter((p) => !p.missing).sort((a, b) => b.waiting - a.waiting)[0]?.id : undefined;
  const product = picked && state?.products.some((p) => p.id === picked) ? picked : (busiest ?? null);
  const { ws, error: wsError, reload, save } = useWorkspace(product);

  // The product's facts, for the board's offer and the settings' rules.
  const offerQuery = useQuery({ queryKey: keys.offer(product ?? ""), queryFn: () => api.offer(product ?? ""), enabled: product !== null });
  const offer = offerQuery.data && offerQuery.data.product === product ? offerQuery.data : null;

  // Following a link (from Claude, a bookmark, or Back and Forward).
  useEffect(() => {
    const on = () => {
      const l = linkOf(window.location.hash);
      sheetPushed.current = false;
      setSheet(sheetOf(window.location.hash));
      if (!l) return;
      setPicked(l.product);
      setSelected(l.block);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  // The address follows what you're looking at; opening a card or a sheet adds a step, so Back closes it.
  const address = addressOf(product, selected, sheet);
  useEffect(() => {
    if (!state) return;
    const step = historyStep(window.location.hash, address, sheetPushed.current);
    sheetPushed.current = step.sheetPushed;
    if (step.action === "back") window.history.back();
    else if (step.action === "replace") window.history.replaceState(null, "", address);
    else if (step.action === "push") window.history.pushState(null, "", address);
  }, [address, state]);

  const { refetch: refetchState } = stateQuery;
  const refresh = useCallback(() => {
    void refetchState();
  }, [refetchState]);

  const goProduct = useCallback((id: string) => {
    setPicked(id);
    setSelected(null);
    setSheet(null);
  }, []);
  const opened = useCallback(
    (id: string) => {
      refresh();
      goProduct(id);
    },
    [refresh, goProduct],
  );
  const reloadAll = useCallback(() => {
    reload();
    refresh();
  }, [reload, refresh]);

  if (error && !state) return <ErrorState message={`Can't reach Tract: ${error}`} onRetry={refresh} />;

  const productName = state?.products.find((p) => p.id === product)?.name ?? "";
  // Products whose file is gone go last, so the menu leads with ones you can work on.
  const products = state ? [...state.products].sort((a, b) => Number(Boolean(a.missing)) - Number(Boolean(b.missing))) : [];
  // A product whose file is gone gets the recovery screen; one whose file is only unreadable keeps its board and says why.
  const broken = state?.products.find((p) => p.id === product && p.missing) ?? null;
  const closeSheet = (open: boolean) => {
    if (open) return;
    setSheet(null);
    reloadAll();
  };

  const tabs = state && state.products.length > 0 && (
    <nav aria-label="Products" className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
      {products.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => goProduct(p.id)}
          aria-current={p.id === product ? "page" : undefined}
          className={cn(
            "flex h-8 shrink-0 items-center gap-1.5 rounded-tile px-2.5 text-sm transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60",
            p.id === product ? "bg-muted font-medium text-foreground" : "text-muted-foreground",
          )}
        >
          {p.name}
          {p.waiting > 0 && (
            <span className="grid h-4.5 min-w-4.5 place-items-center rounded-full bg-foreground/10 px-1 text-xs text-foreground tabular-nums" aria-label={`${p.waiting} waiting on you`}>
              {p.waiting}
            </span>
          )}
        </button>
      ))}
      <Tooltip label="Start another product">
        <Button variant="ghost" size="icon" className="size-8 shrink-0 rounded-tile" aria-label="Start another product" onClick={() => setSheet("start")}>
          <Plus />
        </Button>
      </Tooltip>
      <Tooltip label="Settings">
        <Button size="icon" variant="ghost" className="size-8 shrink-0 rounded-tile text-muted-foreground" onClick={() => setSheet("settings")} aria-label="Settings">
          <Settings />
        </Button>
      </Tooltip>
    </nav>
  );
  // On wide screens the product is a menu: the others, with what waits in each, and the rest.
  const switcher = state && (
    <Menu>
      <MenuTrigger className="flex h-8 max-w-full items-center gap-1.5 rounded-tile px-2.5 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60">
        <span className="truncate">{productName}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </MenuTrigger>
      <MenuContent>
        {products.map((p) => (
          <MenuItem key={p.id} onClick={() => goProduct(p.id)} className={p.id === product ? "font-medium" : undefined}>
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            {p.missing ? <FileX className="text-warning" aria-label="Lost its file" /> : p.waiting > 0 && <span className="text-xs text-muted-foreground tabular-nums" aria-label={`${p.waiting} waiting on you`}>{p.waiting}</span>}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onClick={() => setSheet("start")}>
          <Plus /> Start another product
        </MenuItem>
        <MenuItem onClick={() => setSheet("settings")}>
          <Settings /> Settings
        </MenuItem>
      </MenuContent>
    </Menu>
  );
  return (
    <div className="flex h-full min-w-0 flex-col">
      {!(wide && ws) && (
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border pr-2 pl-3">
          <div className="min-w-0 flex-1">{wide && broken ? switcher : tabs}</div>
        </header>
      )}

      {!state ? (
        <div className="flex-1 space-y-3 p-8" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-64 w-full rounded-panel" />
        </div>
      ) : state.products.length === 0 ? (
        <main className="min-h-0 flex-1 overflow-y-auto">
          <StartView first onStarted={opened} />
        </main>
      ) : broken ? (
        <Recovery
          key={broken.id}
          product={broken}
          onDraft={() => setSheet("start")}
          onDone={() => {
            reloadAll();
            setPicked(null);
          }}
        />
      ) : !ws ? (
        wsError ? (
          <ErrorState message={wsError} onRetry={reload} />
        ) : (
          <ProductViewSkeleton />
        )
      ) : (
        <ProductView ws={ws} offer={offer} selected={selected} onSelect={setSelected} onChange={save} wsError={wsError} onReload={reloadAll} onTools={() => setSheet("settings")} onStart={() => setSheet("start")} switcher={switcher} />
      )}

      {state && (ws || broken) && (
        <Sheet open={sheet !== null} onOpenChange={closeSheet} title={sheet ? SHEET_TITLE[sheet] : ""} className="max-w-xl">
          {sheet === "start" && <StartView first={false} onStarted={opened} />}
          {sheet === "settings" && ws && (
            <Suspense fallback={<Skeleton className="m-4 h-40 rounded-panel" />}>
              <SettingsView product={ws.product} productName={productName} rules={offer?.rules ?? []} onChanged={reload} />
            </Suspense>
          )}
        </Sheet>
      )}
    </div>
  );
}
