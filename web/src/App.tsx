// The Cofork shell. A business opens on its workspace (work/), and everything else is one screen all the
// way down (now/Now.tsx), both beside the rail. A flow and the map are canvases of their own, and two
// sheets go over any of them: settings and starting a product. A product whose file is gone gets the recovery
// screen in their place. Everything has an address (lib/route.ts, now/where.ts), so Back works.

import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import { useKeys } from "@/hooks/useKeys";
import { useLiveEvents } from "@/hooks/useLiveEvents";
import { modalOpen } from "@/lib/focus";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Sheet } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/toast";
import { api, detailOf } from "@/lib/api";
import { keys } from "@/lib/queries";
import { oldLink, SHEET_TITLE, sheetOf, withSheet, type SheetId } from "@/lib/route";
import { Now } from "@/now/Now";
import { addressIn, hashOf, MAP, spaceOf, workspaceIn } from "@/now/where";
import { lastWorkspace } from "@/work/last";
import { Shell } from "@/work/Shell";
import { WorkspaceScreen } from "@/work/Workspace";
import { StartView } from "@/views/StartView";
import { Recovery } from "@/views/Recovery";
import { BuildNotice } from "@/views/BuildNotice";

const Flow = lazy(() => import("@/flow/Flow").then((m) => ({ default: m.Flow })));
const MapScreen = lazy(() => import("@/map/MapScreen").then((m) => ({ default: m.MapScreen })));

// Settings opens rarely: it loads when it opens.
const SettingsView = lazy(() => import("@/views/SettingsView").then((m) => ({ default: m.SettingsView })));

const onHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};
// Changes the address without a step in history, and tells whoever reads it.
const replace = (hash: string) => {
  window.history.replaceState(null, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};

export function App() {
  // What Claude and the person change shows as it happens: no polling.
  useLiveEvents();
  const stateQuery = useQuery({ queryKey: keys.state, queryFn: api.state });
  const state = stateQuery.data ?? null;
  const error = stateQuery.error?.message ?? null;
  const hash = useSyncExternalStore(onHash, () => window.location.hash);
  const sheet = sheetOf(hash);
  const place = withSheet(hash, null);
  // A sheet opened from here is a step, so closing it goes back; one opened by a link isn't.
  const pushed = useRef(false);
  const openSheet = useCallback((id: SheetId) => {
    pushed.current = true;
    window.location.hash = withSheet(window.location.hash, id);
  }, []);

  // A link to the old board lands on its product.
  const old = oldLink(hash);
  useEffect(() => {
    if (old === null || !state) return;
    const to = state.products.some((p) => p.id === old) ? hashOf(old) : "#/";
    replace(sheet ? withSheet(to, sheet) : to);
  }, [old, sheet, state]);

  // "m" is the map from anywhere, one step out from a flow. On the map itself it's the map's own.
  useKeys((e) => {
    if (e.key !== "m" || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || modalOpen()) return;
    if (window.location.hash.startsWith("#/map")) return;
    if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable]")) return;
    const here = addressIn(window.location.hash);
    e.preventDefault();
    window.location.hash = partsOfAddress(here).kind === "flow" ? `${MAP}?at=${encodeURIComponent(here)}` : MAP;
  });

  const { refetch } = stateQuery;
  const refresh = useCallback(() => void refetch(), [refetch]);

  // Started: to the product, or to what it was started for.
  const goTo = useCallback(
    (to: string) => {
      refresh();
      pushed.current = false;
      window.location.hash = hashOf(to);
    },
    [refresh],
  );

  if (error && !state) return <ErrorState message={`Can't reach Cofork: ${error}`} detail={detailOf(stateQuery.error)} onRetry={refresh} />;

  const products = state?.products ?? [];
  const at = addressIn(place);
  const product = products.find((p) => p.id === spaceOf(at)) ?? null;
  // Products whose file is gone, and the rest: all Now needs when Everything can't be read.
  const named = (missing: boolean) => products.filter((p) => Boolean(p.missing) === missing).map((p) => ({ id: p.id, name: p.name }));
  const boards = { broken: named(true), others: named(false) };
  const closeSheet = (open: boolean) => {
    if (open) return;
    if (pushed.current) window.history.back();
    else replace(place);
    pushed.current = false;
    refresh();
  };

  return (
    <div className="flex h-full min-w-0 flex-col">
      {!state || old !== null ? (
        <div className="flex-1 space-y-3 p-8" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-64 w-full rounded-panel" />
        </div>
      ) : products.length === 0 ? (
        <main className="min-h-0 flex-1 overflow-y-auto">
          <StartView first onStarted={goTo} onWords={goTo} />
        </main>
      ) : product?.missing ? (
        <Lost key={product.id} name={product.name}>
          <Recovery
            product={product}
            onDraft={() => openSheet("start")}
            onDone={() =>
              void refetch().then((r) => {
                // Back from git: stay. No longer tracked: there's nothing here to stay on.
                if (!r.data?.products.some((p) => p.id === product.id)) replace("#/");
              })
            }
          />
        </Lost>
      ) : place.startsWith(MAP) ? (
        <Suspense fallback={<Skeleton className="m-4 h-40 rounded-panel" />}>
          <MapScreen />
        </Suspense>
      ) : partsOfAddress(at).kind === "flow" ? (
        // One flow is a canvas of its own, not a list like the rest.
        <Suspense fallback={<Skeleton className="m-4 h-40 rounded-panel" />}>
          <Flow at={at} />
        </Suspense>
      ) : (
        <Shell at={at} hash={place} onStart={() => openSheet("start")} onSettings={() => openSheet("settings")}>
          {(frame) => {
            const ws = workspaceIn(place);
            return ws && product ? (
              <WorkspaceScreen space={ws.space} id={ws.id ?? lastWorkspace(ws.space)} {...frame} onStart={() => openSheet("start")} onSettings={() => openSheet("settings")} />
            ) : (
              <Now hash={place} boards={boards} menu={frame.menu} onTick={frame.onTick} onStart={() => openSheet("start")} onSettings={() => openSheet("settings")} />
            );
          }}
        </Shell>
      )}

      {state && (
        <Sheet open={sheet !== null} onOpenChange={closeSheet} title={sheet ? SHEET_TITLE[sheet] : ""} className="max-w-xl">
          {sheet === "start" && <StartView first={false} onStarted={goTo} onWords={goTo} />}
          {sheet === "settings" && (
            <Suspense fallback={<Skeleton className="m-4 h-40 rounded-panel" />}>
              {/* From a product, its tools and rules; from anywhere else, the product you pick in it. */}
              <SettingsView product={product && !product.missing ? product.id : null} products={products.filter((p) => !p.problem && !p.missing)} onChanged={refresh} />
            </Suspense>
          )}
        </Sheet>
      )}
      <BuildNotice />
      <Toaster />
    </div>
  );
}

// The recovery screen with its title and a way out.
function Lost({ name, children }: { name: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${name} · Cofork`;
  }, [name]);
  return (
    <>
      <header className="flex h-12 shrink-0 items-center border-b border-border px-4">
        <a href="#/" className="rounded-item text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">
          Everything
        </a>
      </header>
      {children}
    </>
  );
}
