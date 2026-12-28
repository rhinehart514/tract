// The Tract shell. It opens on the portfolio home (#/): what to decide first across every product,
// then the products. Each product, with how many things wait on you (tabs on narrow screens, a menu
// over the canvas on wide ones), has its one view. Settings (tools, you, rules) and starting a
// product open as sheets. Everything has an address (#/, #/waiting, #/p/<product>[/b/<card>], each with an
// optional /s/settings|start), so Back works and links from Claude open the exact card.

import { useQuery } from "@tanstack/react-query";
import { ChartLine, ChevronDown, FileX, LayoutList, Plus, Settings } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isDecision } from "@core/decide.ts";
import { useLiveEvents } from "@/hooks/useLiveEvents";
import { useMedia } from "@/hooks/useMedia";
import { ErrorBoundary } from "@/components/patterns/ErrorBoundary";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Sheet } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useWorkspace } from "@/hooks/useWorkspace";
import { api, detailOf } from "@/lib/api";
import { heldDecisions, heldIn, isHeld, settled, useHeld } from "@/lib/held";
import { keys } from "@/lib/queries";
import { addressOf, historyStep, isHome, linkOf, NO_VIEW, placeAddress, sameView, SHEET_TITLE, sheetOf, viewOf, type PanelView, type Place, type SheetId } from "@/lib/route";
import { cn } from "@/lib/utils";
import { Now } from "@/now/Now";
import { hashOf } from "@/now/where";
import { PortfolioHome } from "@/views/PortfolioHome";
import { ProductView } from "@/views/ProductView";
import { ProductViewSkeleton } from "@/views/board/parts";
import { StartView } from "@/views/StartView";
import { Recovery } from "@/views/Recovery";
import { BuildNotice } from "@/views/BuildNotice";

// Settings opens rarely: it loads when it opens.
const SettingsView = lazy(() => import("@/views/SettingsView").then((m) => ({ default: m.SettingsView })));

const ALL_BOARDS = "#/waiting/boards";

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
  // Where you stand on the home: everything, a product, some of its pages, what waits on you; or every
  // board at once, for what the protocol doesn't have yet.
  const [homeAt, setHomeAt] = useState(() => (isHome(window.location.hash) ? window.location.hash : "#/"));
  const allBoards = homeAt.startsWith(ALL_BOARDS);
  // What the product's panels show (its tab, the open waiting item, the look list): in the address too.
  const [view, setView] = useState<PanelView>(() => viewOf(window.location.hash));
  const onView = useCallback((v: PanelView) => setView((was) => (sameView(was, v) ? was : v)), []);
  // A decision picked on the home that its product's board acts on when it opens.
  const [act, setAct] = useState<{ product: string; id: string } | null>(null);

  // The product named in the link; none is the portfolio home.
  const product = picked && state?.products.some((p) => p.id === picked) ? picked : null;
  const { ws: loaded, error: wsError, reload, save } = useWorkspace(product);
  // A decision held for its Undo (lib/held.ts) is gone from what waits everywhere at once: the pill,
  // the Inbox, Start here, the pins, the menu's counts. One list, so they all say the same.
  const held = useHeld();
  const ws = useMemo(() => (loaded && heldIn(held, loaded.product) ? { ...loaded, waiting: loaded.waiting.filter((t) => !isHeld(held, loaded.product, t.id)) } : loaded), [loaded, held]);
  // Each fresh read of the list lets go of the decisions it shows have landed.
  useEffect(() => {
    if (loaded) settled(loaded.product, loaded.waiting.map((t) => t.id));
  }, [loaded]);

  // The product's facts, for the board's offer and the settings' rules.
  const offerQuery = useQuery({ queryKey: keys.offer(product ?? ""), queryFn: () => api.offer(product ?? ""), enabled: product !== null });
  const offer = offerQuery.data && offerQuery.data.product === product ? offerQuery.data : null;

  // Following a link (from Claude, a bookmark, or Back and Forward).
  useEffect(() => {
    const on = () => {
      const l = linkOf(window.location.hash);
      sheetPushed.current = false;
      setSheet(sheetOf(window.location.hash));
      setPicked(l?.product ?? null);
      setSelected(l?.block ?? null);
      onView(viewOf(window.location.hash));
      setHomeAt(isHome(window.location.hash) ? window.location.hash : "#/");
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, [onView]);

  // The address follows what you're looking at; opening a card or a sheet adds a step, so Back closes it.
  const address = product === null && sheet === null ? homeAt : addressOf(product, selected, sheet, view);
  useEffect(() => {
    if (!state) return;
    const step = historyStep(window.location.hash, address, sheetPushed.current);
    sheetPushed.current = step.sheetPushed;
    if (step.action === "back") window.history.back();
    else if (step.action === "replace") window.history.replaceState(null, "", address);
    else if (step.action === "push") window.history.pushState(null, "", address);
  }, [address, state]);

  // Every screen says where you are in its title; the home writes its own.
  const onHome = product === null && !allBoards;
  const titled = state?.products.find((p) => p.id === product)?.name ?? "Every board";
  useEffect(() => {
    if (!onHome) document.title = `${titled} · Tract`;
  }, [onHome, titled]);

  const { refetch: refetchState } = stateQuery;
  const refresh = useCallback(() => {
    void refetchState();
  }, [refetchState]);

  const goProduct = useCallback((id: string, decision?: string) => {
    setPicked(id);
    setSelected(null);
    setSheet(null);
    setView(NO_VIEW);
    setAct(decision ? { product: id, id: decision } : null);
  }, []);
  // To a place on the home: a step in the browser's history, so Back comes out again.
  const go = useCallback((to: Place) => {
    window.location.hash = placeAddress(to);
  }, []);
  const goHome = useCallback(() => {
    setHomeAt("#/");
    setPicked(null);
    setSelected(null);
    setSheet(null);
    setView(NO_VIEW);
  }, []);
  // From the home to a product's board, with one waiting item open in its panel when that's what for.
  const onBoard = useCallback(
    (id: string, waiting?: string) => {
      if (waiting) window.location.hash = addressOf(id, null, null, { ...NO_VIEW, inbox: waiting });
      else goProduct(id);
    },
    [goProduct],
  );
  const onAll = useCallback(() => {
    window.location.hash = ALL_BOARDS;
  }, []);
  const opened = useCallback(
    (id: string) => {
      refresh();
      goProduct(id);
    },
    [refresh, goProduct],
  );
  // Started from words: to what it was started for, not to a board with nothing on it yet.
  const onWords = useCallback(
    (to: string) => {
      refresh();
      window.location.hash = hashOf(to);
    },
    [refresh],
  );
  const reloadAll = useCallback(() => {
    reload();
    refresh();
  }, [reload, refresh]);

  if (error && !state) return <ErrorState message={`Can't reach Tract: ${error}`} detail={detailOf(stateQuery.error)} onRetry={refresh} />;

  const productName = state?.products.find((p) => p.id === product)?.name ?? "";
  // Products whose file is gone go last, so the menu leads with ones you can work on.
  const products = state ? [...state.products].sort((a, b) => Number(Boolean(a.missing)) - Number(Boolean(b.missing))) : [];
  // What waits on you in a product: the open one counts its own list (the one its pill and Inbox
  // show); the others, the server's count less anything held for its Undo.
  const waitingOf = (p: (typeof products)[number]) => (ws && p.id === ws.product ? ws.waiting.filter(isDecision).length : Math.max(0, p.waiting - heldDecisions(held, p.id)));
  // Everything waiting on you, across every product: the home's count, and the sum of the menu's.
  const waitingAll = products.reduce((n, p) => n + waitingOf(p), 0);
  // All the home takes from here: the way to every board, and products whose file can't be read.
  const boards = {
    onAll,
    broken: products.filter((p) => p.missing || p.problem).map((p) => ({ id: p.id, name: p.name })),
    others: products.filter((p) => !p.missing && !p.problem).map((p) => ({ id: p.id, name: p.name })),
  };
  // A product whose file is gone gets the recovery screen; one whose file is only unreadable keeps its board and says why.
  const broken = state?.products.find((p) => p.id === product && p.missing) ?? null;
  const closeSheet = (open: boolean) => {
    if (open) return;
    setSheet(null);
    reloadAll();
  };

  const tabs = state && state.products.length > 0 && (
    <nav aria-label="Products" className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
      <button
        type="button"
        onClick={goHome}
        aria-current={product === null ? "page" : undefined}
        className={cn(
          "flex h-8 shrink-0 items-center gap-1.5 rounded-tile px-2.5 text-sm transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60",
          product === null ? "bg-muted font-medium text-foreground" : "text-muted-foreground",
        )}
      >
        Portfolio
        {waitingAll > 0 && (
          <span className="grid h-4.5 min-w-4.5 place-items-center rounded-full bg-foreground/10 px-1 text-xs text-foreground tabular-nums" aria-label={`${waitingAll} waiting on you`}>
            {waitingAll}
          </span>
        )}
      </button>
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
          {waitingOf(p) > 0 && (
            <span className="grid h-4.5 min-w-4.5 place-items-center rounded-full bg-foreground/10 px-1 text-xs text-foreground tabular-nums" aria-label={`${waitingOf(p)} waiting on you`}>
              {waitingOf(p)}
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
        <MenuItem onClick={goHome}>
          <LayoutList /> <span className="min-w-0 flex-1 truncate">Portfolio</span>
          {waitingAll > 0 && <span className="text-xs text-muted-foreground tabular-nums" aria-label={`${waitingAll} waiting on you`}>{waitingAll}</span>}
        </MenuItem>
        <MenuSeparator />
        {products.map((p) => (
          <MenuItem key={p.id} onClick={() => goProduct(p.id)} className={p.id === product ? "font-medium" : undefined}>
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            {p.missing ? <FileX className="text-warning" aria-label="Lost its file" /> : waitingOf(p) > 0 && <span className="text-xs text-muted-foreground tabular-nums" aria-label={`${waitingOf(p)} waiting on you`}>{waitingOf(p)}</span>}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onClick={() => go(product ? { product, at: null } : null)}>
          <ChartLine /> What happened
        </MenuItem>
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
      {product !== null && !(wide && ws) && (
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border pr-2 pl-3">
          {/* Wide, the product's own bar is its menu, loading or not, so nothing jumps when the board lands. */}
          <div className="min-w-0 flex-1">{wide ? switcher : tabs}</div>
        </header>
      )}

      {!state ? (
        <div className="flex-1 space-y-3 p-8" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-64 w-full rounded-panel" />
        </div>
      ) : state.products.length === 0 ? (
        <main className="min-h-0 flex-1 overflow-y-auto">
          <StartView first onStarted={opened} onWords={onWords} />
        </main>
      ) : product === null ? (
        allBoards ? (
          <PortfolioHome products={state.products} onOpen={goProduct} onStart={() => setSheet("start")} onSettings={() => setSheet("settings")} />
        ) : (
          <Now hash={homeAt} boards={boards} onBoard={onBoard} onStart={() => setSheet("start")} onSettings={() => setSheet("settings")} />
        )
      ) : broken ? (
        <Recovery
          key={broken.id}
          product={broken}
          onDraft={() => setSheet("start")}
          onDone={() => {
            // Back from git: its board, right where you were.
            reloadAll();
            goProduct(broken.id);
          }}
        />
      ) : !ws ? (
        wsError ? (
          <ErrorState message={wsError} onRetry={reload} />
        ) : (
          <ProductViewSkeleton />
        )
      ) : (
        // A board that throws while drawing says so here and leaves the shell working.
        <ErrorBoundary resetKey={ws.product}>
          <ProductView ws={ws} offer={offer} selected={selected} onSelect={setSelected} view={view} onView={onView} onChange={save} wsError={wsError} onReload={reloadAll} onTools={() => setSheet("settings")} onStart={() => setSheet("start")} switcher={switcher} act={act && ws.product === act.product ? act.id : null} onActed={() => setAct(null)} />
        </ErrorBoundary>
      )}

      {state && (ws || broken || product === null) && (
        <Sheet open={sheet !== null} onOpenChange={closeSheet} title={sheet ? SHEET_TITLE[sheet] : ""} className="max-w-xl">
          {sheet === "start" && <StartView first={false} onStarted={opened} onWords={onWords} />}
          {sheet === "settings" && (
            <Suspense fallback={<Skeleton className="m-4 h-40 rounded-panel" />}>
              {/* From a product, its tools and rules; from the home, the product you pick in it. */}
              <SettingsView product={ws?.product ?? null} products={products.filter((p) => !p.problem)} onChanged={reloadAll} />
            </Suspense>
          )}
        </Sheet>
      )}
      <BuildNotice />
      <Toaster />
    </div>
  );
}
