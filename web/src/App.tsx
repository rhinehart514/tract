// The Tract shell. The whole app is one space at different distances (lab/shell): every product, one
// product (its picture), and in it one piece of it, one drawing, one intent's workspace or one thing. Settings is
// a sheet over any of them. A business whose file is gone gets the recovery screen. Everything has an
// address, so Back works.

import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Flow, Front } from "@/flow/Flow";
import { useLiveEvents } from "@/hooks/useLiveEvents";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Sheet } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/toast";
import { api, detailOf } from "@/lib/api";
import { startsOne, useMacFrame } from "@/lib/mac";
import { keys } from "@/lib/queries";
import { oldLink, SHEET_TITLE, sheetOf, withSheet, type SheetId } from "@/lib/route";
import { addressIn, hashOf, lastOne, oldExperiments, placeIn, spaceOf } from "@/now/where";
import { useNotify } from "@/now/useNotify";
import { Agents } from "@/agents/Agents";
import { Every } from "@/whole/Every";
import { FoundScreen } from "@/found/Found";
import { Environment } from "@/environment/Environment";
import { envOf, redirected } from "@/environment/route";
import { Shell } from "@/lab/shell/Shell";
import { ThingScreen } from "@/lab/thing/Thing";
import { askInput, note } from "@/lab/shell/ctx";
import { Recovery } from "@/views/Recovery";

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
  useNotify();
  useMacFrame();
  const stateQuery = useQuery({ queryKey: keys.state, queryFn: api.state });
  const state = stateQuery.data ?? null;
  const error = stateQuery.error?.message ?? null;
  const hash = useSyncExternalStore(onHash, () => window.location.hash);
  const sheet = sheetOf(hash);
  const here = withSheet(hash, null);
  // A sheet opened from here is a step, so closing it goes back; one opened by a link isn't.
  const pushed = useRef(false);
  const openSheet = useCallback((id: SheetId) => {
    pushed.current = true;
    window.location.hash = withSheet(window.location.hash, id);
  }, []);

  // A link to a screen that's gone lands on what replaced it.
  // An address of a screen that's now an environment goes to it.
  const moved = redirected(hash) ?? oldExperiments(hash);
  useEffect(() => {
    if (moved) replace(moved);
  }, [moved]);
  // An address that names nothing opens on the product they were on last; all of them is #/.
  const first = (hash === "" || hash === "#") && state ? lastOne(state.products.filter((p) => !p.missing).map((p) => p.id)) : null;
  useEffect(() => {
    if (first) replace(hashOf(first));
  }, [first]);
  const old = oldLink(hash);
  useEffect(() => {
    if (old === null || !state) return;
    replace(state.products.some((p) => p.id === old) ? hashOf(old) : "#/");
    // The Mac app's own menu: the line under every product is where one is started now.
    if (startsOne(hash)) askInput("New business: ");
  }, [old, state, hash]);

  const { refetch } = stateQuery;
  const refresh = useCallback(() => void refetch(), [refetch]);

  if (error && !state) return <ErrorState message={`Can't reach Tract: ${error}`} detail={detailOf(stateQuery.error)} onRetry={refresh} />;

  const products = state?.products ?? [];
  const at = addressIn(here);
  const to = placeIn(here);
  const product = products.find((p) => p.id === spaceOf(at)) ?? null;
  const closeSheet = (open: boolean) => {
    if (open) return;
    if (pushed.current) window.history.back();
    else replace(here);
    pushed.current = false;
    refresh();
  };

  // What goes in the shell, by how far in the address is. Anything worked on is an environment.
  const screen = (): ReactNode => {
    const onSettings = () => openSheet("settings");
    // On its way to what replaced it.
    if (moved) return null;
    if (to.level === "agents") return <Agents />;
    const env = (space: string | null, hash: string) => {
      const start = envOf(hash);
      return <Environment key={`${space ?? "*"}/${start}`} kind="start" start={start} space={space} onSettings={onSettings} />;
    };
    // An address that names what isn't here says so, rather than showing something else under its name.
    if ((to.space && !product) || (!to.space && /[?&]at=([^&]*(%2F|\/))?workspace(%2F|\/)/.test(here)))
      return (
        <div className="mx-auto max-w-2xl p-8">
          <p className="text-base">There's nothing at that address.</p>
          <a href="#/" className="mt-4 inline-block rounded-item text-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">Back to every product</a>
        </div>
      );
    // Every product, each as its own picture. Their records in panes have an address of their own.
    if (to.level === "portfolio" || !to.space) return new URLSearchParams(here.split("?")[1] ?? "").get("at") ? env(null, here) : <Every />;
    if (to.level === "workspace" && to.id) return <Environment key={`${to.space}/${to.id}`} kind="saved" space={to.space} id={to.id} onSettings={onSettings} />;
    if (to.level === "flow" || to.level === "business")
      return (
        <div className="flex h-full flex-col">
          {to.level === "flow" ? <Flow at={at} /> : <Front key={to.space} space={to.space} words={to.id} part={to.part ?? null} piece={to.piece ?? null} whole={to.whole ?? false} />}
        </div>
      );
    if (to.level === "thing" && to.id) return <ThingScreen key={to.id} at={to.id} />;
    return env(to.space, here);
  };

  return (
    <div className="flex h-full min-w-0 flex-col">
      {!state || old !== null || first ? (
        <div className="flex-1 space-y-3 p-8" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-64 w-full rounded-panel" />
        </div>
      ) : product?.missing ? (
        <Lost key={product.id} name={product.name}>
          <Recovery
            product={product}
            onDraft={() =>
              void api.start(product.dir).then(
                () => (note("Claude is reading the repo to draft it again. A minute or two."), refresh()),
                (e: Error) => note(e.message, true),
              )
            }
            onDone={() =>
              void refetch().then((r) => {
                // Back from git: stay. No longer tracked: there's nothing here to stay on.
                if (!r.data?.products.some((p) => p.id === product.id)) replace("#/");
              })
            }
          />
        </Lost>
      ) : (
        <Shell place={to} onSettings={() => openSheet("settings")}>
          {products.length === 0 ? <FoundScreen first id={to.id} /> : to.level === "found" ? <FoundScreen id={to.id} /> : screen()}
        </Shell>
      )}

      {state && (
        <Sheet open={sheet !== null} onOpenChange={closeSheet} title={sheet ? SHEET_TITLE[sheet] : ""} className="max-w-xl">
          {sheet === "settings" && (
            <Suspense fallback={<Skeleton className="m-4 h-40 rounded-panel" />}>
              {/* From a business, its tools and rules; from anywhere else, the one you pick in it. */}
              <SettingsView product={product && !product.missing ? product.id : null} products={products.filter((p) => !p.problem && !p.missing)} onChanged={refresh} />
            </Suspense>
          )}
        </Sheet>
      )}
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
      <header data-bar="lights" className="flex h-12 shrink-0 items-center border-b border-border px-4">
        <a href="#/" className="rounded-item text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">
          All products
        </a>
      </header>
      {children}
    </>
  );
}
