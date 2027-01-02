// The whole app's frame: the places down the side as a narrow rail, one panel holding the place itself, a
// line over it saying where you are, and the one input at the foot. A product's picture and a drawing fill
// the panel and bring their own input. Everything answers to the keyboard: ⌘K finds anything, G then a
// letter goes, [ opens the side out with every name on it, and Escape goes one out.

import { Dialog } from "@base-ui/react/dialog";
import { ChevronLeft, ChevronRight, PanelLeft } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { addressOf } from "@protocol/client.ts";
import { Tooltip } from "@/components/ui/tooltip";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { modalOpen } from "@/lib/focus";
import { useDock } from "@/lib/mac";
import { placeQuery, useStale, useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf, onCanvas, spaceOf, type Level, type Place } from "@/now/where";
import { useActivity } from "../activity/useActivity";
import { Input, Noted } from "../input/Input";
import { ActSheet } from "../acts/ActSheet";
import { getHere, pick, setHere, useHere } from "./ctx";
import { deckOf } from "@/whole/deck";
import { moveOf, useBusinesses } from "./data";
import { Find } from "./Find";
import { Rail } from "./Rail";
import { Live, Needs, Sidebar } from "./Sidebar";
import { Slot } from "@/whole/Slot";
import { Bench } from "@/environment/Environment";
import { envOf } from "@/environment/route";
import { startOf } from "@/environment/starts";
import { previewEnv } from "@/environment/useEnv";
import { sentence } from "./words";
import "./lab.css";

const SHUT = "cofork:places";
const folded = (): boolean => {
  try {
    return window.localStorage.getItem(SHUT) !== "open";
  } catch {
    return true;
  }
};
const TO = "flex h-11 shrink-0 items-center gap-2 rounded-item px-2 text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection";
// When what's shown was last right: a time today, and the day before that.
const whenOf = (at: number): string => {
  const d = new Date(at);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { month: "short", day: "numeric" });
};
// G, then one of these, within a second.
const THEN = 1000;

const DEPTH: Record<Level, number> = { portfolio: 0, found: 1, agents: 1, business: 1, numbers: 2, workspace: 2, flow: 2, thing: 2 };

export function Shell({ place, onSettings, children }: { place: Place; onSettings: () => void; children: ReactNode }) {
  const businesses = useBusinesses();
  const here = useHere();
  const activity = useActivity();
  const [open, setOpen] = useState<"places" | "find" | null>(null);
  const wide = useMedia("(min-width: 768px)");
  const [shut, setShut] = useState(folded);
  const fold = () => {
    setShut(!shut);
    try {
      window.localStorage.setItem(SHUT, shut ? "open" : "shut");
    } catch {
      // Kept for as long as this page is open.
    }
  };
  const g = useRef(0);
  // Asking a business something else moves what's there. It isn't another place.
  const key = `${place.level}/${place.space ?? ""}/${place.level === "business" ? "" : (place.id ?? "")}`;
  // Which way we just went, so the new place arrives from there.
  const [went, setWent] = useState({ key, depth: DEPTH[place.level], way: "lab-zoom-in" });
  if (went.key !== key) {
    setWent({ key, depth: DEPTH[place.level], way: DEPTH[place.level] < went.depth ? "lab-zoom-out" : "lab-zoom-in" });
    setOpen(null);
  }
  const main = useRef<HTMLElement>(null);
  // Where each place was left from, so coming back lands on the same row.
  const left = useRef(new Map<string, string>());
  const arrived = useRef(false);
  useEffect(() => {
    main.current?.scrollTo(0, 0);
    // What was just said on the way here is still to be read.
    const said = getHere().note;
    setHere({ selection: [], note: said && Date.now() - said.at < 1500 ? said : null });
    if (!arrived.current) {
      arrived.current = true;
      return;
    }
    // A keyboard is never left on something that's gone: the row it came from, or else the place itself.
    const row = left.current.get(key);
    let tries = 0;
    const settle = window.setInterval(() => {
      const free = !document.activeElement || document.activeElement === document.body || document.activeElement === main.current;
      const back = row ? main.current?.querySelector<HTMLElement>(`a[href="${CSS.escape(row)}"]`) : null;
      if (free) (back ?? main.current)?.focus({ preventScroll: !back });
      if (!free || back || !row || ++tries > 20) window.clearInterval(settle);
    }, 50);
    return () => window.clearInterval(settle);
  }, [key]);
  useKeys((e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && (open === "find" || !modalOpen())) return e.preventDefault(), setOpen(open === "find" ? null : "find");
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || modalOpen() || (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable],[role=menu]"))) return;
    if (e.key === "[" && wide) return fold();
    const after = Date.now() - g.current < THEN;
    g.current = e.key === "g" && !after ? Date.now() : 0;
    if (!after) return;
    const go = { h: () => (window.location.hash = "#/"), a: () => (window.location.hash = "#/agents") }[e.key];
    if (go) return e.preventDefault(), void go();
  });
  useKeys((e) => {
    if (e.key !== "Escape" || e.defaultPrevented || modalOpen()) return;
    if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable],[role=menu]")) return;
    if (open) return setOpen(null);
    if (getHere().selection.length) return pick(null);
    if (place.level !== "portfolio") window.location.hash = place.out;
  });

  // Said on every screen, and in the tab: nothing old is read as how things are.
  const { since, failing, retry } = useStale();
  const stale = since !== null;
  useEffect(() => {
    if (!stale) return;
    const title = document.title;
    document.title = `Not up to date · ${title}`;
    return () => void (document.title = title);
  }, [stale, key]);

  const canvas = onCanvas(place);
  // Home is a list beside what it opens: each keeps its own place.
  const home = place.level === "portfolio" && !/[?&]at=/.test(window.location.hash) && businesses.length > 0 || place.level === "found";
  // The drawing's own look, shared with the drawing itself.
  const flow = useLook(place.level === "flow" && place.space && place.id && place.id !== "new" ? placeQuery(addressOf(place.space, "flow", place.id)) : null).seen?.thing?.name;
  const business = businesses.find((b) => b.space === place.space)?.name ?? place.space;
  // Counted as Home counts them: one for each yes.
  // With no move to make, what still waits on a yes is counted: it's never called quiet.
  const asks = deckOf(activity.moves.map(moveOf));
  const waits = asks.length ? asks.map((a) => a.space) : activity.waiting.filter((w) => w.waits).map((w) => spaceOf(w.at));
  const needs = waits.length;
  useDock({ businesses, waits, waiting: activity.waiting, work: activity.all, ready: activity.ready });
  const live = activity.running.filter((w) => w.state?.id === "running").length;
  const crumbs: { label: string; href: string }[] = [{ label: "All products", href: "#/" }];
  // An environment over every business is kept in one, and isn't "in" it.
  if (place.space && !(place.level === "workspace" && here.all)) crumbs.push({ label: business ?? "", href: hashOf(place.space) });
  if (!place.space && /[?&]at=env/.test(window.location.hash)) crumbs.push({ label: startOf(envOf(window.location.hash))?.name ?? "", href: "" });
  if (place.level === "agents") crumbs.push({ label: "Agents", href: "" });
  if (place.level === "found") crumbs.push({ label: "On this computer", href: "" });
  if (place.level === "workspace") crumbs.push({ label: sentence(here.workspace?.name ?? here.composing?.words ?? "Workspace"), href: "" });
  if (place.level === "flow") crumbs.push({ label: place.id === "new" ? "Something new" : (flow ?? "A drawing"), href: "" });
  if (place.level === "numbers") crumbs.push({ label: startOf(envOf(window.location.hash))?.name ?? "", href: "" });
  if (place.level === "thing") crumbs.push({ label: here.selection[0]?.name ?? "One thing", href: "" });

  const side = (
    <Sidebar businesses={businesses} place={place} needs={needs} live={live} ready={activity.ready} onFind={() => setOpen("find")} onSettings={onSettings} onGone={wide ? undefined : () => setOpen(null)} />
  );
  const back = place.level === "portfolio" && !place.space ? null : crumbs.at(-2);
  const ICON = "grid size-7 shrink-0 place-items-center rounded-item text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11";

  return (
    <div className="relative flex min-h-0 flex-1 bg-frame">
      {wide && <aside className={cn("shrink-0", shut ? "w-13" : "w-58")}>{shut ? <Rail businesses={businesses} place={place} needs={needs} live={live} waits={waits} onFind={() => setOpen("find")} onSettings={onSettings} /> : side}</aside>}
      <div className="flex min-w-0 flex-1 flex-col md:py-2 md:pr-2">
        <div className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden bg-canvas md:rounded-panel md:shadow-card", !canvas && "canvas-quiet")}>
          <header data-bar={!wide ? "lights" : shut ? "beside" : ""} className="relative z-bar flex h-11 shrink-0 items-center gap-1 border-b border-border bg-canvas px-2 md:px-3 pointer-coarse:h-14">
            {wide ? (
              <Tooltip label={shut ? "Show every name" : "Fold the places away"} keys="["><button type="button" aria-label={shut ? "Show every name" : "Fold the places away"} aria-expanded={!shut} onClick={fold} className={ICON}><PanelLeft aria-hidden="true" className="size-4" /></button></Tooltip>
            ) : (
              <button type="button" aria-label="Places" aria-expanded={open === "places"} onClick={() => setOpen("places")} className={ICON}><PanelLeft aria-hidden="true" className="size-5" /></button>
            )}
            <nav aria-label="Where you are" className="flex min-w-0 flex-1 items-center text-sm">
              {back && !wide && <a href={back.href} aria-label={`Back to ${back.label}`} className={ICON}><ChevronLeft aria-hidden="true" className="size-5" /></a>}
              {crumbs.map((c, i) => {
                const last = i === crumbs.length - 1;
                return (
                  <span key={c.label} className={cn("flex min-w-0 items-center", !last && "max-md:hidden")}>
                    {i > 0 && <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground/60 max-md:hidden" />}
                    {last ? <span aria-current="page" className="truncate px-1.5 font-medium">{c.label}</span> : <a href={c.href} className="truncate rounded-item px-1.5 py-1 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">{c.label}</a>}
                  </span>
                );
              })}
            </nav>
            {stale && (
              <p role="status" className={cn("flex shrink-0 items-center gap-2 text-sm", failing ? "text-destructive" : "text-muted-foreground")}>
                <span>As of {whenOf(since)}<span className="max-sm:sr-only">. {failing ? "Cofork isn't answering." : "Getting the latest."}</span></span>
                {failing && <button type="button" onClick={retry} className="rounded-item underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2">Try now</button>}
              </p>
            )}
            <Slot />
            {!wide && !canvas && (
              <>
                {!home && needs > 0 && <a href="#/" className={TO}><span className="sr-only">All products: </span><Needs n={needs} ready={activity.ready} /></a>}
                {place.level !== "agents" && <a href="#/agents" className={TO}>Agents<Live n={live} /></a>}
              </>
            )}
          </header>
          <main
            id="main"
            ref={main}
            tabIndex={-1}
            onClickCapture={(e) => {
              const href = (e.target as HTMLElement).closest("a")?.getAttribute("href");
              if (href?.startsWith("#")) left.current.set(key, href);
            }}
            className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto outline-none"
          >
            {here.composing && !canvas && place.level !== "workspace" ? <Making {...here.composing} /> : <div key={key} className={cn(canvas || home ? "h-full" : "pt-2 pb-8", went.way)}>{children}</div>}
          </main>
          {canvas ? <Noted className={cn("z-toast max-w-[calc(100%-1.5rem)] max-md:top-14", place.level === "business" ? "md:bottom-20" : "md:top-14")} /> : <Input key={place.space ?? ""} space={place.space} />}
        </div>
      </div>
      <ActSheet />
      <Find open={open === "find"} onOpen={(o) => setOpen(o ? "find" : null)} space={place.space} businesses={businesses} onSettings={onSettings} />
      <Dialog.Root open={open === "places" && !wide} onOpenChange={(o) => setOpen(o ? "places" : null)}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-overlay bg-foreground/15 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup className="fixed inset-y-0 left-0 z-sheet w-72 max-w-[85vw] bg-frame shadow-float outline-none transition-transform duration-200 ease-out data-ending-style:-translate-x-full data-starting-style:-translate-x-full">
            <Dialog.Title className="sr-only">Places</Dialog.Title>
            {side}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

// What a sentence is making, seen at once from what's on record. One with no panes of its own says so
// while it's written down.
function Making({ words, panes, space }: NonNullable<ReturnType<typeof getHere>["composing"]>) {
  if (panes.length) return <Bench env={previewEnv(sentence(words), panes, space)} onSettings={() => undefined} />;
  return (
    <div className="px-4 pt-3">
      <h1 className="text-lg font-medium tracking-tight">{sentence(words)}</h1>
      <p role="status" className="text-sm text-muted-foreground">Putting it together from your record…</p>
    </div>
  );
}
