// The Tract shell: the products, each with how many things wait on you (the server's count, the
// length of its Gate), and the product's one view under it. Settings and starting a product open
// as sheets. Everything has an address (#/p/<product>[/b/<card>][/s/settings|start]), so Back
// works and links from Claude open the exact card.

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, FileX, Plus, Settings } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { ProductSummary, State } from "@core/types.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Sheet } from "@/components/ui/sheet";
import { useLiveEvents } from "@/hooks/useLiveEvents";
import { useMedia } from "@/hooks/useMedia";
import { useWorkspace } from "@/hooks/useWorkspace";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { addressOf, historyStep, linkOf, SHEET_TITLE, sheetOf, type SheetId } from "@/lib/route";
import { cn } from "@/lib/utils";
import { ProductViewSkeleton } from "@/views/board/parts";
import { ProductView } from "@/views/ProductView";
import { Recovery } from "@/views/Recovery";
import { StartView } from "@/views/StartView";

// Settings opens rarely: it loads when it opens.
const SettingsView = lazy(() => import("@/views/SettingsView").then((m) => ({ default: m.SettingsView })));

// Products whose file is gone go last, so the menu leads with ones you can work on.
const ordered = (state: State | undefined): ProductSummary[] => [...(state?.products ?? [])].sort((a, b) => Number(Boolean(a.missing)) - Number(Boolean(b.missing)));

// Where the app is: which product and card (from the link), and which sheet is open. The address
// follows it; opening a card or a sheet adds a step, so Back closes it.
function useAddress(ready: boolean) {
  const [picked, setPicked] = useState<string | null>(() => linkOf(window.location.hash)?.product ?? null);
  const [card, setCard] = useState<string | null>(() => linkOf(window.location.hash)?.block ?? null);
  const [sheet, setSheet] = useState<SheetId | null>(() => sheetOf(window.location.hash));
  const sheetPushedRef = useRef(false);
  // Following a link (from Claude, a bookmark, or Back and Forward).
  useEffect(() => {
    const on = () => {
      const l = linkOf(window.location.hash);
      sheetPushedRef.current = false;
      setSheet(sheetOf(window.location.hash));
      if (!l) return;
      setPicked(l.product);
      setCard(l.block);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return { picked, setPicked, card, setCard, sheet, setSheet, sheetPushedRef, ready };
}

function useHistorySync(address: string, ready: boolean, sheetPushedRef: React.RefObject<boolean>) {
  useEffect(() => {
    if (!ready) return;
    const step = historyStep(window.location.hash, address, sheetPushedRef.current);
    sheetPushedRef.current = step.sheetPushed;
    if (step.action === "back") window.history.back();
    else if (step.action === "replace") window.history.replaceState(null, "", address);
    else if (step.action === "push") window.history.pushState(null, "", address);
  }, [address, ready, sheetPushedRef]);
}

// The products, the one on screen (named in the link, else the one with the most waiting on
// you), its workspace and its facts.
function useApp() {
  const stateQuery = useQuery({ queryKey: keys.state, queryFn: api.state });
  const state = stateQuery.data;
  const at = useAddress(Boolean(state));
  const products = ordered(state);
  const busiest = products.filter((p) => !p.missing).sort((a, b) => b.waiting - a.waiting)[0]?.id ?? null;
  const product = products.find((p) => p.id === at.picked)?.id ?? busiest;
  const space = useWorkspace(product);
  const offerQuery = useQuery({ queryKey: keys.offer(product ?? ""), queryFn: () => api.offer(product ?? ""), enabled: product !== null });
  const od = offerQuery.data;
  useHistorySync(addressOf(product, at.card, at.sheet), Boolean(state), at.sheetPushedRef);
  return { stateQuery, state, at, products, product, ...space, offer: od && od.product === product ? od : null };
}

export function App() {
  // What Claude and the person change shows as it happens: no polling.
  useLiveEvents();
  const wide = useMedia("(min-width: 1024px)");
  const { stateQuery, state, at, products, product, ws, error: wsError, reload, save, offer } = useApp();
  const { refetch } = stateQuery;
  const refresh = useCallback(() => void refetch(), [refetch]);
  const { setPicked, setCard, setSheet } = at;
  const go = useCallback(
    (id: string) => {
      refresh();
      setPicked(id);
      setCard(null);
      setSheet(null);
    },
    [refresh, setPicked, setCard, setSheet],
  );

  if (stateQuery.error && !state) return <ErrorState message={`Can't reach Tract: ${stateQuery.error.message}`} onRetry={refresh} />;
  if (!state) return <Skeleton className="m-8 h-64 rounded-panel" />;
  if (products.length === 0) return <StartView first onStarted={go} />;
  // A product whose file is gone gets the recovery screen; one whose file is only unreadable keeps its board and says why.
  const broken = products.find((p) => p.id === product && p.missing) ?? null;
  const menu = <ProductMenu products={products} product={product} onGo={go} onSheet={setSheet} />;
  const reloadAll = () => {
    reload();
    refresh();
  };
  const body = () => {
    // Brought back, it stays on screen; removed, the product with the most waiting takes its place.
    if (broken) return <Recovery key={broken.id} product={broken} onDraft={() => setSheet("start")} onDone={reloadAll} />;
    if (ws) return <ProductView ws={ws} offer={offer} selected={at.card} onSelect={setCard} onChange={save} wsError={wsError} onReload={reloadAll} onTools={() => setSheet("settings")} onStart={() => setSheet("start")} switcher={menu} />;
    return wsError ? <ErrorState message={wsError} onRetry={reload} /> : <ProductViewSkeleton />;
  };
  const sheet = () => {
    if (at.sheet === "start") return <StartView first={false} onStarted={go} />;
    if (at.sheet !== "settings" || !ws) return null;
    return (
      <Suspense fallback={<Skeleton className="m-4 h-40 rounded-panel" />}>
        <SettingsView product={ws.product} productName={products.find((p) => p.id === product)?.name ?? ""} rules={offer?.rules ?? []} trusted={ws.trusted} onChanged={reload} />
      </Suspense>
    );
  };
  return (
    <div className="flex h-full min-w-0 flex-col">
      {!(wide && ws && !broken) && <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border pr-2 pl-3">{menu}</header>}
      {body()}
      <Sheet
        open={at.sheet !== null}
        onOpenChange={(o) => {
          if (o) return;
          setSheet(null);
          reloadAll();
        }}
        title={at.sheet ? SHEET_TITLE[at.sheet] : ""}
        className="max-w-xl"
      >
        {sheet()}
      </Sheet>
    </div>
  );
}

// Which product, as a menu: the others with what waits in each (or that their file is gone), then
// starting another and Settings.
function ProductMenu({ products, product, onGo, onSheet }: { products: ProductSummary[]; product: string | null; onGo: (id: string) => void; onSheet: (s: SheetId) => void }) {
  const name = products.find((p) => p.id === product)?.name ?? "";
  return (
    <Menu>
      <MenuTrigger aria-label={`Product: ${name}`} className="flex h-8 max-w-full items-center gap-1.5 rounded-tile px-2.5 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60">
        <span className="truncate">{name}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </MenuTrigger>
      <MenuContent>
        {products.map((p) => (
          <MenuItem key={p.id} onClick={() => onGo(p.id)} className={cn(p.id === product && "font-medium")}>
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            {p.missing && <FileX className="text-warning" aria-label="Lost its file" />}
            {!p.missing && p.waiting > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums" aria-label={`${p.waiting} waiting on you`}>
                {p.waiting}
              </span>
            )}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onClick={() => onSheet("start")}>
          <Plus /> Start another product
        </MenuItem>
        <MenuItem onClick={() => onSheet("settings")}>
          <Settings /> Settings
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
