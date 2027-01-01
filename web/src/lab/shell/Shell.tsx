// The whole app's frame: one line saying where you are (which is also how you go somewhere else), the
// place itself, Activity at the edge and the one input at the bottom. A drawing takes the whole screen and
// brings its own input. Portfolio, business and workspace
// are the same space at different distances: going in grows toward you, Escape goes one out.

import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import { useKeys } from "@/hooks/useKeys";
import { modalOpen } from "@/lib/focus";
import { placeQuery, useStale, useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { experimentsHash, hashOf, numbersHash, onCanvas, type Level, type Place } from "@/now/where";
import { useActivity } from "../activity/useActivity";
import { Activity } from "../activity/Activity";
import { Input, Noted } from "../input/Input";
import { ActSheet } from "../acts/ActSheet";
import { ACTIVITY, askInput, getHere, pick, setHere, useHere } from "./ctx";
import { useBusinesses } from "./data";
import { Bench } from "@/environment/Environment";
import { previewEnv } from "@/environment/useEnv";
import { sentence } from "./words";
import "./lab.css";

const DEPTH: Record<Level, number> = { portfolio: 0, business: 1, numbers: 2, experiments: 2, workspace: 2, flow: 2, thing: 2 };

export function Shell({ place, waiting, onSettings, children }: { place: Place; waiting: boolean; onSettings: () => void; children: ReactNode }) {
  const businesses = useBusinesses();
  const here = useHere();
  const activity = useActivity();
  const [open, setOpen] = useState<"switch" | "activity" | null>(null);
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
  useEffect(() => {
    const on = () => setOpen("activity");
    window.addEventListener(ACTIVITY, on);
    return () => window.removeEventListener(ACTIVITY, on);
  }, []);
  useKeys((e) => {
    if (e.key !== "Escape" || e.defaultPrevented || modalOpen()) return;
    if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable],[role=menu]")) return;
    if (open) return setOpen(null);
    if (getHere().selection.length) return pick(null);
    if (place.level !== "portfolio") window.location.hash = place.out;
  });

  // Said on every screen, and in the tab: nothing old is read as how things are.
  const { stale, retry } = useStale();
  useEffect(() => {
    if (!stale) return;
    const title = document.title;
    document.title = `Not up to date · ${title}`;
    return () => void (document.title = title);
  }, [stale, key]);

  const canvas = onCanvas(place);
  // The drawing's own look, shared with the drawing itself.
  const flow = useLook(place.level === "flow" && place.space && place.id && place.id !== "new" ? placeQuery(addressOf(place.space, "flow", place.id)) : null).seen?.thing?.name;
  const business = businesses.find((b) => b.space === place.space)?.name ?? place.space;
  // What Activity lists as something to do, not the records folded into those.
  // With no move to make, what still waits on a yes is counted: it's never called quiet.
  const needs = activity.moves.length || activity.waiting.filter((w) => w.waits).length;
  const live = activity.running.filter((w) => w.state?.id === "running").length;
  const crumbs: { label: string; href: string }[] = [{ label: "Home", href: "#/" }];
  // An environment over every business is kept in one, and isn't "in" it.
  if (place.space && !(place.level === "workspace" && here.all)) crumbs.push({ label: business ?? "", href: hashOf(place.space) });
  if (place.level === "workspace") crumbs.push({ label: sentence(here.workspace?.name ?? here.composing?.words ?? "Workspace"), href: "" });
  if (place.level === "experiments") crumbs.push({ label: "Experiments", href: "" });
  if (place.level === "flow") crumbs.push({ label: place.id === "new" ? "Something new" : (flow ?? "A drawing"), href: "" });
  if (place.level === "numbers") crumbs.push({ label: "Where things stand", href: "" });
  if (place.level === "thing") crumbs.push({ label: here.selection[0]?.name ?? "One thing", href: "" });

  return (
    <div className={cn("canvas-fill relative flex min-h-0 flex-1 flex-col", canvas ? "bg-none!" : "canvas-quiet")}>
      <header className="relative z-bar flex h-12 shrink-0 items-center gap-2 px-3 sm:px-5 pointer-coarse:h-14">
        <nav aria-label="Where you are" className="flex min-w-0 flex-1 items-center text-sm">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <span key={c.label} className={cn("flex min-w-0 items-center", !last && "max-sm:hidden")}>
                {i > 0 && <span aria-hidden className="px-1 text-muted-foreground/60 max-sm:hidden">/</span>}
                {last ? (
                  <button type="button" aria-expanded={open === "switch"} onClick={() => setOpen(open === "switch" ? null : "switch")} className="flex min-w-0 items-center gap-1 rounded-item px-1.5 py-1 font-medium outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">
                    <span className="truncate">{c.label}</span>
                    <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ) : (
                  <a href={c.href} className="truncate rounded-item px-1.5 py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">{c.label}</a>
                )}
              </span>
            );
          })}
        </nav>
        {stale && (
          <p role="status" className="flex shrink-0 items-center gap-2 text-sm text-destructive">
            <span className="max-sm:sr-only">Not up to date. Tract stopped answering.</span>
            <button type="button" onClick={retry} className="rounded-item underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2">Try now</button>
          </p>
        )}
        <button type="button" onClick={() => setOpen(open === "activity" ? null : "activity")} aria-expanded={open === "activity"} className="flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">
          <span aria-hidden className={cn("size-1.5 rounded-full", live ? "lab-live bg-claude" : needs ? "bg-foreground" : "bg-border")} />
          <span className={needs || live ? "text-foreground" : "text-muted-foreground"}>{live ? `${live} working` : needs ? `${needs} need you` : activity.ready ? "Quiet" : "Activity"}</span>
          <span className="sr-only">Activity:</span>
          {live > 0 && needs > 0 && <span className="text-muted-foreground max-sm:hidden">{needs} need you</span>}
        </button>
        {open === "switch" && <Switcher businesses={businesses} place={place} onClose={() => setOpen(null)} onSettings={onSettings} />}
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
        {here.composing && !canvas && place.level !== "workspace" ? (
          <Making {...here.composing} />
        ) : (
          <div key={key} className={cn(canvas ? "h-full" : "pb-8", went.way)}>{children}</div>
        )}
      </main>
      {canvas ? <Noted className={cn("top-14 z-toast", place.level === "business" && "md:right-3 md:left-auto md:max-w-sm md:translate-x-0")} /> : <Input key={place.space ?? ""} space={place.space} />}
      <ActSheet />
      {/* A link to what waits on you opens it here. */}
      {(open === "activity" || waiting) && <Activity data={activity} all={waiting} onClose={() => (setOpen(null), waiting && window.location.replace("#/"))} />}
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

function Switcher({ businesses, place, onClose, onSettings }: { businesses: { space: string; name: string }[]; place: Place; onClose: () => void; onSettings: () => void }) {
  const flows = useLook(useMemo(() => ({ kind: "flow", limit: 100 }), []));
  const drawn = useMemo(() => (flows.seen?.groups.flatMap((g) => g.things) ?? []).map((t) => ({ ...partsOfAddress(t.at), at: t.at, name: t.name })), [flows.seen]);
  const looked = useLook(useMemo(() => ({ kind: "workspace", limit: 100 }), []));
  const open = useMemo(() => (looked.seen?.groups.flatMap((g) => g.things) ?? []).map((t) => ({ ...partsOfAddress(t.at), at: t.at, name: t.name })).filter((w) => w.id !== "main"), [looked.seen]);
  const wanted = useLook(useMemo(() => ({ kind: "goal", limit: 200 }), []));
  const goals = useMemo(() => (wanted.seen?.groups.flatMap((g) => g.things) ?? []).filter((g) => g.state?.id !== "away").map((t) => ({ ...partsOfAddress(t.at), at: t.at, name: t.name })), [wanted.seen]);
  const row = "flex w-full items-center rounded-item px-2.5 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3";
  const link = (href: string, label: string, cls: string, current: boolean) => (
    <a href={href} onClick={onClose} aria-current={current ? "page" : undefined} className={cn(row, cls, current && "bg-muted")}>
      <span className="truncate">{label}</span>
    </a>
  );
  return (
    <>
      <button type="button" aria-label="Close" tabIndex={-1} className="fixed inset-0 cursor-default" onClick={onClose} />
      <div className="lab-rise absolute top-12 left-3 z-popover max-h-[70vh] w-[min(22rem,calc(100%-1.5rem))] overflow-y-auto rounded-panel bg-background p-1.5 shadow-float sm:left-5">
        {link("#/", "Home", "font-medium", place.level === "portfolio" && !/[?&]at=/.test(window.location.hash))}
        {link("#/?at=env%2Fstand", "Where they all stand", "pl-6", place.level === "portfolio" && /[?&]at=/.test(window.location.hash))}
        {businesses.map((b) => (
          <div key={b.space} className="mt-1">
            {link(hashOf(b.space), b.name, "font-medium", place.level === "business" && place.space === b.space)}
            {place.space === b.space && (
              <>
                <div>{link(numbersHash(b.space), "Where things stand", "pl-6", place.level === "numbers")}</div>
                <div>{link(experimentsHash(b.space), "Experiments", "pl-6", place.level === "experiments")}</div>
                {goals.filter((g) => g.space === b.space).slice(0, 4).map((g) => (
                  <div key={g.at}>{link(hashOf(g.at), sentence(g.name), "pl-6 text-muted-foreground", place.id === g.at)}</div>
                ))}
                {drawn.filter((w) => w.space === b.space).slice(0, 6).map((w) => (
                  <div key={w.at}>{link(hashOf(w.at), w.name, "pl-6 text-muted-foreground", place.level === "flow" && place.id === w.id)}</div>
                ))}
                <div>{link(hashOf(`${b.space}/flow/new`), "Draw another", "pl-6 text-muted-foreground", place.level === "flow" && place.id === "new")}</div>
              </>
            )}
            {open.filter((w) => w.space === b.space).slice(0, place.space === b.space ? 6 : 0).map((w) => (
              <div key={w.at}>{link(hashOf(w.at), sentence(w.name), "pl-6 text-muted-foreground", place.space === w.space && place.id === w.id)}</div>
            ))}
          </div>
        ))}
        <div className="mt-1.5 border-t border-border pt-1.5">
          <button type="button" className={row} onClick={() => { onClose(); askInput("New business: "); }}>Start a business</button>
          <button type="button" className={row} onClick={() => { onClose(); onSettings(); }}>Settings</button>
        </div>
      </div>
    </>
  );
}
