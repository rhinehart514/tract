// One workspace on the canvas: its surfaces laid out on the room there is, moved and sized by hand or
// by key, what's picked across them, who else is working on it, and the one input. Everything done here
// is a change or an act like any agent's; nothing is kept that only this screen knows.

import { PanelRight, Plus, Rows2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as Press, type ReactNode } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address, Can, Thing } from "@protocol/types.ts";
import { briefOf, foldsOf, glanceOf, type Brief } from "@core/brief.ts";
import { localDay } from "@core/dates.ts";
import type { Shows, Surface } from "@core/workspace.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Say } from "@/components/patterns/Say";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { modalOpen } from "@/lib/focus";
import { nameOf, placeQuery, useOnce, type Outcome } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Answer } from "@/now/Answer";
import { addressIn, hashOf, MAP, trail } from "@/now/where";
import { ActForm, needsWords } from "./ActForm";
import { ask, madeAt, press, why } from "./ask";
import { Bar, type Armed, type BarHandle, type Chip, type Done } from "./Bar";
import { Card, HEAD, type CardHandlers } from "./Card";
import { acrossFor, afterOf, beside, boxes, dropAt, folding, moved, snap, type Box, needOf } from "./grid";
import { plainly, type Do, type Here } from "./here";
import { ACCEPT, wordsOf, type Words } from "./files";
import { Inspector, type Working } from "./Inspector";
import { KINDS, VERB_IDS, VERBS, type Command, type VerbId } from "./intent";
import { keepWorkspace } from "./last";
import { makeWorkspace } from "./make";
import { changed, STAYS, touched } from "./presence";
import { ADDABLE, starter, STARTING } from "./starts";
import { pickKey, type Picked } from "./types";
import { fitted, useActs, type Act } from "./useActs";
import { dataOf, useWorkspace } from "./useWorkspace";

// The words as they were on screen when these were written over them.
const overOf = (patch: Record<string, unknown>, s: Surface | undefined): { over?: string } => (typeof patch.text === "string" && s?.text !== undefined ? { over: s.text } : {});
const goTo = (hash: string): void => void (window.location.hash = hash);
const NONE: Thing[] = [];
const INSPECTOR = "tract:inspector";
const INSPECTOR_W = 304;
const PAD = 40;
const kept = (): boolean | null => {
  try {
    const v = localStorage.getItem(INSPECTOR);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
};
const withoutHeight = <T extends Surface>(s: T): T => {
  const next = { ...s };
  delete next.h;
  return next;
};
// A name for an address nobody has read yet.
const spelled = (id: string): string => ((s) => s.charAt(0).toUpperCase() + s.slice(1))(id.replace(/-/g, " "));
const keep = (open: boolean): void => {
  try {
    localStorage.setItem(INSPECTOR, open ? "1" : "0");
  } catch {
    // Kept for this page only.
  }
};
const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && Boolean(t.closest("input:not([type=range],[type=checkbox],[type=radio],[type=button]),textarea,select,[contenteditable],[role=menu]"));

interface Shell {
  // The button that opens the rail, when it's folded away.
  menu: ReactNode;
  rail: () => void;
  onTick: (tick: number) => void;
  onFocus: (on: boolean) => void;
  onStart: () => void;
  onSettings: () => void;
}
export function WorkspaceScreen({ space, id, ...shell }: { space: string; id: string } & Shell) {
  return id === "new" ? <NewWorkspace key={space} space={space} {...shell} /> : <Open key={`${space}/${id}`} space={space} id={id} {...shell} />;
}

// What every workspace screen knows about the businesses.
const useBusinesses = () => {
  const root = useOnce(placeQuery("")).seen;
  return useMemo(() => (root?.groups.find((g) => g.kind === "product")?.things ?? []).map((t) => ({ at: t.at, name: t.name })), [root]);
};
const commandsOf = (space: string): Command[] => [
  { id: "new-workspace", label: "New workspace" },
  { id: "business", label: `Everything in ${nameOf(space)}` },
  { id: "everything", label: "Go to everything" },
  { id: "map", label: "Open the map" },
  { id: "start", label: "Start a business" },
  { id: "bring", label: "Bring in a business you have" },
  { id: "settings", label: "Settings" },
  { id: "rail", label: "Show or hide the rail" },
  { id: "inspector", label: "Show or hide the inspector" },
  { id: "keys", label: "Keys" },
];
const goCommand = (space: string, id: string, shell: Shell): boolean => {
  if (id === "new-workspace") goTo(hashOf(addressOf(space, "workspace", "new")));
  else if (id === "business") goTo(`#/in/${encodeURIComponent(space)}?at=all`);
  else if (id === "everything") goTo("#/");
  else if (id === "map") goTo(MAP);
  else if (id === "start") shell.onStart();
  else if (id === "settings") shell.onSettings();
  else if (id === "rail") shell.rail();
  else return false;
  return true;
};

// A workspace not made yet: a few ways to begin, and the input already waiting.
function NewWorkspace({ space, ...shell }: { space: string } & Shell) {
  const bar = useRef<BarHandle>(null);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");
  const businesses = useBusinesses();
  const { acts } = useActs();
  const name = businesses.find((b) => b.at === space)?.name ?? nameOf(space);
  useEffect(() => {
    document.title = `New workspace · ${name} · Cofork`;
    bar.current?.focus();
  }, [name]);
  const make = async (called: string, goal: string, shows?: Shows) => {
    if (busy) return;
    setBusy(true);
    setBad("");
    const s = shows ? starter({ id: "", name: "", goal: "", away: false, from: null, n: 0, surfaces: [] }, shows) : null;
    try {
      const r = await makeWorkspace(space, called, goal, s ? [s] : []);
      if ("at" in r) return goTo(hashOf(r.at));
      setBad(r.refused);
    } catch (e) {
      setBad((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-(--canvas)">
      <header className="flex h-12 shrink-0 items-center gap-1 px-3 sm:px-4 pointer-coarse:h-14">
        {shell.menu}
        <nav aria-label="Where you are" className="flex min-w-0 items-center text-sm">
          <a href={hashOf(space)} className="truncate rounded-item px-1 text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">{name}</a>
          <span aria-hidden="true" className="px-1 text-foreground/70">/</span>
          <h1 className="truncate px-1 font-medium text-foreground">New workspace</h1>
        </nav>
      </header>
      <main id="main" className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4">
        <ul aria-label="Start with" className="w-full max-w-sm">
          {STARTING.filter((s) => !s.file).map((s) => (
            <li key={s.label}>
              <button type="button" disabled={busy} onClick={() => (s.shows ? void make(s.label, "", s.shows) : bar.current?.focus())} className="flex min-h-11 w-full items-center rounded-item px-3 text-left text-sm text-foreground outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60">
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      </main>
      <div className="shrink-0 px-3 pb-3 sm:px-4 sm:pb-5">
        <Bar ref={bar} space={space} chips={[{ id: "at", says: `${name} / New workspace` }]} armed={null} onDisarm={() => undefined} acts={acts} commands={[]} businesses={[]} picked={0} first busy={busy} onDo={(d) => d.is === "workspace" && void make(d.name, d.goal)} onEscape={() => window.history.back()}>
          <p role="alert" className="pb-2 text-center text-xs text-destructive empty:hidden">{bad}</p>
        </Bar>
      </div>
    </div>
  );
}

interface Note {
  says: string;
  bad?: boolean;
}

function Open({ space, id, ...shell }: { space: string; id: string } & Shell) {
  const ws = useWorkspace(space, id);
  const { at: wsAt, view, groups } = ws;
  const businesses = useBusinesses();
  const business = businesses.find((b) => b.at === space)?.name ?? nameOf(space);
  const { acts, of } = useActs();
  const { onTick } = shell;
  useEffect(() => onTick(ws.tick), [onTick, ws.tick]);
  useEffect(() => keepWorkspace(space, id), [space, id]);
  useEffect(() => {
    document.title = `${ws.old ? "Not up to date · " : ""}${business}: ${view && view.name !== business ? view.name : "Main"} · Cofork`;
  }, [view, business, ws.old]);

  // ---- the room there is

  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const wide = useMedia("(min-width: 1280px)");
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Come here from somewhere else in the app: the name takes the focus, so a reader hears where it is.
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const prev = trail.place;
    trail.place = addressIn(window.location.hash);
    if (prev !== null && prev !== trail.place) title.current?.focus({ preventScroll: true });
  }, [space, id]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setSize((s) => ((w, h) => (s.w === w && s.h === h ? s : { w, h }))(el.clientWidth - (el.clientWidth < 600 ? 24 : PAD), el.clientHeight));
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // ---- the inspector

  const [pinned, setPinned] = useState<boolean | null>(kept);
  const [dismissed, setDismissed] = useState(false);
  const [picks, setPicks] = useState<ReadonlyMap<string, Picked>>(new Map());
  // There when something is picked, or when somebody opened it to stay.
  // Opening it moves the cards, so it waits out a double-click: the second one lands where the first did.
  const picking = picks.size > 0;
  const [settledOn, setSettledOn] = useState(picking);
  useEffect(() => {
    const t = window.setTimeout(() => setSettledOn(picking), picking ? 260 : 0);
    return () => window.clearTimeout(t);
  }, [picking]);
  const inspecting = pinned === true || (picking && settledOn && !dismissed && pinned === null);
  const showInspector = useCallback((open: boolean) => {
    setPinned(open);
    setDismissed(!open);
    keep(open);
  }, []);
  const docked = wide && inspecting;
  const across = size.w ? acrossFor(size.w, size.w + (docked ? INSPECTOR_W : 0)) : 12;
  const narrow = across === 1;

  // ---- what's drawn, and in what order

  const [order, setOrder] = useState<{ id: string; after: string | null; opens: boolean } | null>(null);
  const [sizing, setSizing] = useState<{ id: string; w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [full, setFull] = useState<string | null>(null);
  const [scroll, setScroll] = useState(0);
  const byId = useMemo(() => new Map(groups.map((g) => [g.kind, g])), [groups]);
  // What each comes to: of all it finds, which only the server has; what's being written or dragged here is
  // summed up here. One that has nothing for anyone folds itself, but only between visits: never
  // while somebody is reading it.
  const briefs = useMemo(() => new Map((view?.surfaces ?? []).map((s) => ((g): [string, Brief] => [s.id, s.look && g?.brief ? g.brief : briefOf(s, g?.things ?? NONE, g?.total ?? 0, localDay(), g?.says)])(byId.get(s.id)))), [view, byId]);
  const [glancing, setGlancing] = useState(false);
  const [quiet, setQuiet] = useState<ReadonlySet<string> | null>(null);
  if (quiet === null && view && groups.length >= view.surfaces.length) setQuiet(new Set(view.surfaces.filter((s) => briefs.get(s.id)?.quiet).map((s) => s.id)));
  // One that somebody needed for a while stays open for the rest of the visit, even once it's quiet again.
  if (quiet && [...quiet].some((x) => briefs.get(x)?.quiet === false)) setQuiet(new Set([...quiet].filter((x) => briefs.get(x)?.quiet !== false)));
  // The card somebody is typing in. Nobody else's folding takes it out from under their hands.
  const [inHand, setInHand] = useState<string | null>(null);
  useEffect(() => {
    const look = () => {
      const on = document.activeElement;
      setInHand(on?.matches("input,textarea,[contenteditable=true]") ? (on.closest("[data-surface]")?.getAttribute("data-surface") ?? null) : null);
    };
    // Once the focus has landed: between two boxes of one card it's briefly nowhere.
    const later = () => requestAnimationFrame(look);
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", later);
      document.removeEventListener("focusout", later);
    };
  }, []);
  const folded = useMemo(
    () => new Map((view?.surfaces ?? []).flatMap((s) => ((b) => (b && full !== s.id && inHand !== s.id && !(order?.id === s.id && order.opens) && (glancing || (s.fold ?? (quiet?.has(s.id) === true && foldsOf(s, b)))) ? [[s.id, b.must.length] as const] : []))(briefs.get(s.id)))),
    [view, briefs, glancing, quiet, full, inHand, order],
  );
  const glance = useMemo(() => glanceOf((view?.surfaces ?? []).map((surface) => ({ surface, brief: briefs.get(surface.id) as Brief }))), [view, briefs]);
  const { onFocus } = shell;
  useEffect(() => {
    onFocus(full !== null);
    return () => onFocus(false);
  }, [onFocus, full]);
  const holds = useMemo(() => new Map(groups.map((g) => [g.kind, g.total || g.things.length])), [groups]);
  const needs = useMemo(() => new Map((view?.surfaces ?? []).flatMap((s) => ((n) => (n === null ? [] : [[s.id, n] as const]))(needOf(s, holds.get(s.id) ?? 0, across)))), [view, holds, across]);
  const surfaces = useMemo(() => {
    let s: (Surface & { long?: true })[] = view?.surfaces ?? [];
    // Before anybody has arranged a business's own, only what has something in it is there.
    if (view?.n === 0) s = s.filter((x) => holds.get(x.id));
    // In one column a card of numbers is as tall as what's in it: a page that scrolls inside a page is no use to a thumb.
    if (across === 1) s = s.map((x) => (x.shows === "model" ? withoutHeight(x) : x));
    if (order) s = moved(s, order.id, order.after);
    if (sizing) s = s.map((x) => (x.id === sizing.id ? { ...x, w: sizing.w, h: sizing.h } : x));
    return folding(s, folded, across);
  }, [view, order, sizing, holds, across, folded]);
  const laid = useMemo(() => boxes(surfaces, size.w || 1, across, needs), [surfaces, size.w, across, needs]);
  const [glide, setGlide] = useState(false);
  const placed = size.w > 0 && surfaces.length > 0;
  useEffect(() => {
    if (!placed) return;
    const f = requestAnimationFrame(() => setGlide(true));
    return () => cancelAnimationFrame(f);
  }, [placed]);

  const things = useMemo(() => new Map(groups.flatMap((g) => g.things.map((t) => [t.at, t] as const))), [groups]);
  const surfaceAt = useCallback((s: string) => addressOf(space, "surface", `${id}.${s}`), [space, id]);
  const picked = useMemo(() => new Set(picks.keys()), [picks]);
  const [active, setActive] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  // ---- who else is here

  const data = useMemo(() => dataOf(ws.seen?.thing), [ws.seen]);
  const [tags, setTags] = useState<ReadonlyMap<string, { name: string; until: number }>>(new Map());
  const before = useRef<{ n: number; surfaces: Surface[] } | null>(null);
  useEffect(() => {
    if (!data || data.n === before.current?.n) return;
    const was = before.current;
    before.current = data;
    const by = touched(was, data, data.history ?? [], Date.now());
    if (!by.size) return;
    const t = window.setTimeout(() => {
      const until = Date.now() + STAYS;
      setTags((m) => new Map([...m, ...[...by].map(([k, name]) => [k, { name, until }] as const)]));
      // What an agent added is brought into sight if nothing here has the keyboard.
      const added = was ? changed(was.surfaces, data.surfaces).find((x) => !was.surfaces.some((y) => y.id === x) && by.has(x)) : undefined;
      if (added && (!document.activeElement || document.activeElement === document.body)) canvas.current?.querySelector(`[data-surface="${CSS.escape(added)}"]`)?.scrollIntoView({ block: "nearest" });
    }, 0);
    return () => window.clearTimeout(t);
  }, [data]);
  useEffect(() => {
    if (!tags.size) return;
    const t = window.setTimeout(() => setTags((m) => new Map([...m].filter(([, v]) => v.until > Date.now()))), Math.max(200, Math.min(...[...tags.values()].map((v) => v.until)) - Date.now()));
    return () => window.clearTimeout(t);
  }, [tags]);

  const work = useOnce({ at: space, kind: "work", limit: 30 }, ws.tick).seen;
  const working = useMemo<Working[]>(
    () =>
      (work?.groups.flatMap((g) => g.things) ?? [])
        .filter((w) => ["running", "open", "queued", "paused"].includes(w.state?.id ?? "") && (w.data as { into?: string } | undefined)?.into === wsAt)
        .map((w) => ({
          at: w.at,
          name: w.name,
          by: w.by?.name ?? w.state?.label ?? "An agent",
          busy: w.state?.id === "running",
          says: w.says,
          // Holding it, going on and stopping are done from here; the rest is on the run itself.
          can: (w.can ?? []).filter((c) => ["pause", "resume-run", "stop"].includes(c.act)),
        })),
    [work, wsAt],
  );

  // ---- picking

  // A verb waiting in the input for its words.
  const [armed, setArmed] = useState<Armed | null>(null);

  const pick = useCallback((p: Picked | null, more = false) => {
    setDismissed(false);
    setArmed(null);
    setPicks((m) => {
      if (!p) return new Map();
      const k = pickKey(p);
      if (!more) return new Map([[k, p]]);
      const next = new Map(m);
      if (next.has(k)) next.delete(k);
      else next.set(k, p);
      return next;
    });
  }, []);

  // ---- saying things

  const bar = useRef<BarHandle>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [plan, setPlan] = useState<Thing | null>(null);
  const [form, setForm] = useState<{ act: Act; on: Address } | null>(null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    if (!note || note.bad) return;
    const t = window.setTimeout(() => setNote(null), 9000);
    return () => window.clearTimeout(t);
  }, [note]);

  // What was just made or asked for, brought into sight once it's here.
  const [coming, setComing] = useState<string | null>(null);
  const here = coming !== null && (view?.surfaces.some((x) => x.id === coming) ?? false);
  useEffect(() => {
    if (!coming || !here) return;
    const f = requestAnimationFrame(() => {
      canvas.current?.querySelector<HTMLElement>(`[data-surface="${CSS.escape(coming)}"]`)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      setActive(coming);
      setComing(null);
    });
    return () => cancelAnimationFrame(f);
  }, [coming, here]);

  const settle = useCallback(
    (r: Outcome, label: string) => {
      if (r.was === "waiting") return setPlan({ at: r.at, kind: "want", name: label, says: label, version: r.waits.digest, waits: r.waits });
      if (r.was === "done") {
        setNote({ says: plainly(r.says) });
        const made = madeAt(r.says);
        if (made?.kind === "surface" && made.space === space && made.id.startsWith(`${id}.`)) setComing(made.id.slice(id.length + 1));
        if (made?.kind === "workspace" && !(made.space === space && made.id === id)) goTo(hashOf(addressOf(made.space, "workspace", made.id)));
        return;
      }
      setNote({ says: why(r), bad: true });
    },
    [space, id],
  );
  const run = useCallback(
    async (label: string, how: () => Promise<Outcome>) => {
      setBusy(true);
      setPlan(null);
      setNote({ says: `${label}…` });
      try {
        // What's still on its way is said first, so an act sees the workspace as it's drawn.
        settle(await how(), label);
      } catch (e) {
        setNote({ says: `${(e as Error).message} It may not have been sent.`, bad: true });
      }
      setBusy(false);
    },
    [settle],
  );
  const undo = useCallback(() => {
    // An offer to undo something is over once something is.
    toast.clear();
    void ws.undo().then((says) => setNote({ says }), (err: Error) => setNote({ says: err.message, bad: true }));
  }, [ws]);

  const add = useCallback(
    (shows: Shows, o: Partial<Surface> = {}) => {
      if (!view) return;
      const about = [...picks.values()].find((p) => !p.part)?.at;
      const kind = about ? partsOfAddress(about).kind : "";
      const s = starter(view, shows, { ...(about && (shows === "proof" || (shows === "preview" && kind === "copy") || (shows === "loop" && kind === "flow")) ? { at: [about] } : {}), ...o });
      if (!s) {
        setNote({ says: shows === "made" ? "Say what it should do, and an agent builds it." : "Pick what it should show first.", bad: true });
        return;
      }
      ws.arrange([{ put: s, ...(active && view.surfaces.some((x) => x.id === active) ? { after: active } : {}) }]);
      setActive(s.id);
      requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.querySelector<HTMLElement>(`[data-surface="${CSS.escape(s.id)}"]`)?.focus()));
    },
    [view, picks, active, ws],
  );

  // What a verb is about: what's picked, or else the surface that has the keyboard.
  const targets = useCallback(
    (surface?: string): Picked[] => {
      const s = view?.surfaces.find((x) => x.id === surface);
      if (surface && s) return [{ at: surfaceAt(s.id), name: s.name }];
      if (picks.size) return [...picks.values()];
      const a = view?.surfaces.find((x) => x.id === active);
      return a ? [{ at: surfaceAt(a.id), name: a.name }] : [];
    },
    [view, picks, active, surfaceAt],
  );

  const runVerb = useCallback(
    (verb: VerbId, words: string, on: Picked[], to?: Shows) => {
      const mine = on.filter((p) => partsOfAddress(p.at).space === space);
      const first = mine[0]?.at;
      const rest = [...new Set(on.map((p) => p.at).filter((a) => a !== first))];
      const parts = on.filter((p) => p.part).map((p) => `“${p.name}”`);
      const how = [words, parts.length ? `About ${parts.join(", ")}.` : ""].filter(Boolean).join(" ");
      const target = first ?? wsAt;
      const give: Record<string, unknown> =
        verb === "explore" ? { looking: how, into: wsAt }
        : verb === "compare" ? { with: rest, how, into: wsAt }
        : verb === "fork" || verb === "simulate" ? { how, into: wsAt }
        : verb === "transform" ? { to, how, into: wsAt }
        : { how, about: rest, into: wsAt, on: rest };
      const input = fitted(of(verb), give);
      // Two things compared are put side by side at once; anything said about them goes to an agent.
      void run(VERBS[verb].label, async () => {
        await ws.flush();
        return press({ space, act: verb, on: target, input });
      });
    },
    [space, wsAt, of, run, ws],
  );
  // From a key, a menu or a button: what can happen at once does; what takes words or a yes is put in
  // the input, with what will happen written under it.
  const verb = useCallback(
    (v: VerbId, surface?: string) => {
      const on = targets(surface);
      const one = on.length === 1 ? on[0] : undefined;
      const k = one ? partsOfAddress(one.at) : null;
      const s = k?.kind === "surface" ? view?.surfaces.find((x) => surfaceAt(x.id) === one?.at) : undefined;
      const instant =
        (v === "compare" && on.filter((p) => !p.part).length >= 2) ||
        (v === "fork" && (on.length === 0 || k?.kind === "surface")) ||
        (v === "simulate" && (s?.shows === "model" || k?.kind === "idea"));
      if (instant) return runVerb(v, "", on);
      // Kept, so what it's about doesn't change between here and Enter.
      if (surface) setPicks(new Map(on.map((p) => [pickKey(p), p])));
      setArmed({ verb: v });
      requestAnimationFrame(() => bar.current?.focus());
    },
    [targets, view, surfaceAt, runVerb],
  );

  // Said plainly and done here: no agent, no waiting, one press to take it back.
  const doHere = (d: Do): void => {
    const back = { label: "Undo", run: undo };
    if (d.undo) return undo();
    if (d.to) return goTo(hashOf(d.to));
    if (d.hash) return goTo(d.hash);
    if (d.take) return take(d.take, true);
    if (d.fill !== undefined) return handlers.fill(d.fill);
    if (d.acts) {
      const acts = d.acts;
      return void run(d.says, async () => {
        const all = await Promise.all(acts.map((a) => ask({ space, act: a.act, on: a.on })));
        return all.find((r) => r.was !== "done") ?? (all[0] as Outcome);
      });
    }
    if (d.ops) {
      ws.arrange(d.ops);
      toast.show(d.says, back);
    }
    if (d.show) setComing(d.show);
  };
  const around = useMemo<Here>(() => {
    const one = [...picks.keys()].find((k) => k.startsWith(surfaceAt("")));
    return { surfaces, active: one ? (one.slice(surfaceAt("").length).split("#")[0] ?? null) : active, businesses: businesses.filter((b) => b.at !== space), working: working.map((w) => ({ at: w.at, name: w.name, by: w.by, can: w.can.map((c) => c.act) })) };
  }, [picks, surfaces, surfaceAt, active, businesses, space, working]);

  const onDo = (d: Done) => {
    const on = [...picks.values()];
    setArmed(null);
    setNote(null);
    // Whatever was open above the input is put down, not answered: it still waits with the rest.
    setPlan(null);
    setForm(null);
    if (d.is === "do") return doHere(d);
    if (d.is === "agent") {
      const mine = on.filter((p) => partsOfAddress(p.at).space === space);
      const parts = on.filter((p) => p.part).map((p) => `“${p.name}”`);
      const how = [d.words, parts.length ? `About ${parts.join(", ")}.` : ""].filter(Boolean).join(" ");
      return void run("Ask", async () => {
        await ws.flush();
        return press({ space, act: "direct", on: mine[0]?.at ?? wsAt, input: fitted(of("direct"), { how, about: on.map((p) => p.at).filter((a) => a !== mine[0]?.at), into: wsAt }) });
      });
    }
    if (d.is === "verb") {
      const v = targets();
      // "This" with nothing picked is nobody's guess to make.
      if (d.verb === "transform" && !d.words && !v.length) return setNote({ says: "Click what to turn into something else, then say it again.", bad: true });
      const wants = d.verb === "reuse" || (d.verb === "transform" && !d.to) || (d.verb === "compare" && !d.words && v.filter((p) => !p.part).length < 2);
      if (!wants) return runVerb(d.verb, d.words, v, d.to);
      setArmed({ verb: d.verb });
      bar.current?.focus();
      if (d.verb === "compare") setNote({ says: "Pick two or more to put side by side, or say what to compare.", bad: true });
      return;
    }
    if (d.is === "reuse") {
      const from = targets().find((p) => ["surface", "workspace", "flow"].includes(partsOfAddress(p.at).kind))?.at ?? wsAt;
      const there = partsOfAddress(d.business).space;
      return void run(VERBS.reuse.label, async () => {
        await ws.flush();
        return press({ space: there, act: "reuse", on: there, input: { from } });
      });
    }
    if (d.is === "add") return add(d.shows);
    if (d.is === "open") return "url" in d ? bringLink(d.url) : bringWords([{ name: "Pasted", text: d.text }]);
    if (d.is === "preview") return add("preview", { url: d.url, name: new URL(d.url).hostname.replace(/^www\./, "") });
    if (d.is === "note") return add("document", { text: d.text.slice(0, 100_000), name: (d.text.split("\n")[0] ?? "").replace(/^#+\s*/, "").slice(0, 60) || "Notes" });
    // A business of its own, asked for where businesses are made: its plan is read before the yes.
    if (d.is === "bring") return void run("Bring it in", () => ask({ space: "~", act: "bring-in", input: { from: d.url } }));
    if (d.is === "workspace")
      return void run("New workspace", async () => {
        const r = await makeWorkspace(space, d.name, d.goal);
        if (!("at" in r)) return { was: "refused", says: r.refused };
        goTo(hashOf(r.at));
        return { was: "done", says: "", at: r.at, undo: null };
      });
    if (d.is === "go") return goTo(hashOf(d.to));
    if (d.is === "command") {
      if (d.id === "inspector") return showInspector(!inspecting);
      if (d.id === "keys") return setHelp(true);
      if (d.id === "bring") {
        const act = of("bring-in");
        if (act) setForm({ act, on: "~" });
        return;
      }
      goCommand(space, d.id, shell);
      return;
    }
    const act = of(d.id);
    if (!act) return;
    const target = on.find((p) => partsOfAddress(p.at).space === space)?.at ?? wsAt;
    if (needsWords(act)) return setForm({ act, on: target });
    void run(act.label, () => ask({ space, act: act.id, on: target }));
  };

  // ---- anything from outside

  // Each stands on its own: one that can't be read is said, and the rest still come in.
  const bringAll = (read: () => Promise<{ words: Words[]; wrong: string[] }>): void =>
    void run("Opening it", async () => {
      const { words, wrong } = await read();
      await ws.flush();
      let last: Outcome | null = null;
      for (const w of words) {
        const got = await ask({ space, act: "import", on: wsAt, input: { name: w.name, text: w.text, ...(w.part ? { part: true } : {}) } });
        if (got.was === "done") last = got;
        else wrong.push(`${w.name}: ${"says" in got ? got.says : "it couldn't be brought in just now."}`);
        if (w.left) wrong.push(w.left);
      }
      if (!last) return { was: "refused", says: wrong.join(" ") || "There was nothing in it to work with." };
      return wrong.length ? { ...last, says: `${last.says} ${wrong.join(" ")}` } : last;
    });
  const bringWords = (words: Words[]): void => bringAll(() => Promise.resolve({ words, wrong: [] }));
  const bringLink = (url: string): void => void run("Reading it", async () => (await ws.flush(), ask({ space, act: "import", on: wsAt, input: { url } })));
  const bringFiles = (files: File[]): void => {
    if (!files.length) return;
    setNote({ says: files.length === 1 ? `Opening ${files[0]?.name ?? "it"}…` : `Opening ${files.length} files…` });
    bringAll(async () => {
      const all = await Promise.allSettled(files.map(wordsOf));
      return { words: all.flatMap((r) => (r.status === "fulfilled" ? r.value : [])), wrong: all.flatMap((r) => (r.status === "rejected" ? [(r.reason as Error).message] : [])) };
    });
  };
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  // A link or picture dragged from Cofork's own page isn't something from outside.
  const own = useRef(false);
  const carries = (e: DragEvent) => !own.current && (e.dataTransfer.types.includes("Files") || e.dataTransfer.types.includes("text/uri-list"));
  useEffect(() => {
    const from = () => { own.current = true; };
    const done = () => { own.current = false; };
    // Let go beside the workspace, a file would otherwise take the whole window to itself.
    const stay = (e: globalThis.DragEvent) => {
      if (!e.defaultPrevented && e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "none";
      }
    };
    window.addEventListener("dragstart", from);
    window.addEventListener("dragend", done);
    window.addEventListener("dragover", stay);
    window.addEventListener("drop", stay);
    return () => {
      window.removeEventListener("dragstart", from);
      window.removeEventListener("dragend", done);
      window.removeEventListener("dragover", stay);
      window.removeEventListener("drop", stay);
    };
  }, []);
  // A file on the clipboard, pasted anywhere here.
  const bringPasted = useRef(bringFiles);
  useLayoutEffect(() => {
    bringPasted.current = bringFiles;
  });
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      // Cells copied from a spreadsheet carry a picture of themselves too: the words are what's wanted.
      if (!files.length || e.clipboardData?.getData("text/plain")) return;
      e.preventDefault();
      bringPasted.current(files);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  const inspectorAct = useCallback(
    (on: Address, can: Can) => {
      const known = of(can.act);
      const act: Act = { id: can.act, label: can.label, then: can.then, instant: can.needs === "nothing", input: can.input ?? known?.input ?? {} };
      if (needsWords(act)) return setForm({ act, on });
      void run(can.label, () => ask({ space: partsOfAddress(on).space, act: can.act, on }));
    },
    [of, run],
  );

  const take = useCallback(
    // `stay`: asked for in the input, so the keyboard stays there.
    (s: string, stay = false) => {
      const name = view?.surfaces.find((x) => x.id === s)?.name ?? s;
      const next = view ? (beside(laid.boxes, s, "ArrowRight") ?? beside(laid.boxes, s, "ArrowLeft") ?? beside(laid.boxes, s, "ArrowDown") ?? beside(laid.boxes, s, "ArrowUp")) : null;
      ws.arrange([{ drop: s }]);
      setPicks((m) => new Map([...m].filter(([k]) => !k.startsWith(surfaceAt(s)))));
      setFull((f) => (f === s ? null : f));
      if (!stay) requestAnimationFrame(() => (next ? canvas.current?.querySelector<HTMLElement>(`[data-surface="${CSS.escape(next)}"]`) : null)?.focus());
      toast.show(`Took away ${name}`, { label: "Undo", run: () => void ws.undo().then((says) => setNote({ says })) });
    },
    [view, laid, ws, surfaceAt],
  );
  const shift = useCallback(
    (s: string, by: -1 | 1) => {
      // Past what's beside it on screen, where the folded ones sit under the rest.
      const i = surfaces.findIndex((x) => x.id === s);
      const next = surfaces[i + by];
      if (i < 0 || !next) return;
      ws.arrange([{ move: s, after: by < 0 ? (surfaces[i - 2]?.id ?? null) : next.id }, ...(folded.has(s) && !folded.has(next.id) ? [{ set: { id: s, fold: false } }] : [])], `move:${s}`);
      requestAnimationFrame(() => canvas.current?.querySelector<HTMLElement>(`[data-surface="${CSS.escape(s)}"]`)?.scrollIntoView({ block: "nearest" }));
    },
    [surfaces, folded, ws],
  );
  const resize = useCallback(
    (s: string, dw: number, dh: number) => {
      const b = laid.boxes.find((x) => x.id === s);
      if (!b || !view?.surfaces.some((x) => x.id === s)) return;
      const now = snap(b, size.w, across);
      ws.arrange([{ set: { id: s, w: Math.max(2, Math.min(12, now.w + dw)), h: Math.max(2, Math.min(24, now.h + dh)) } }], `size:${s}`);
    },
    [laid, view, ws, size.w, across],
  );

  // ---- hands on a card

  const live = useRef({ laid, view, size, across, take, shift, resize, pick, verb, ws, full, run, space, settle, glancing, folded });
  useLayoutEffect(() => {
    live.current = { laid, view, size, across, take, shift, resize, pick, verb, ws, full, run, space, settle, glancing, folded };
  });
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const [handlers] = useState<CardHandlers>(() => {
    const cardOf = (s: string) => canvas.current?.querySelector<HTMLElement>(`[data-surface="${CSS.escape(s)}"]`);
    // Followed on the window until it lifts, so it's never lost outside the card.
    const follow = (move: (e: PointerEvent) => void, up: (kept: boolean) => void) => {
      const end = (kept: boolean) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", lift);
        window.removeEventListener("pointercancel", drop);
        window.removeEventListener("keydown", esc, true);
        cancel.current = null;
        up(kept);
      };
      const lift = () => end(true);
      const drop = () => end(false);
      const esc = (e: KeyboardEvent) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        end(false);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", lift);
      window.addEventListener("pointercancel", drop);
      window.addEventListener("keydown", esc, true);
      cancel.current = () => end(false);
    };
    return {
      grab(s, e: Press) {
        if (e.button !== 0) return;
        const el = cardOf(s);
        const from = live.current.laid.boxes.find((b) => b.id === s);
        const c = canvas.current;
        if (!el || !from || !c) return;
        // Holding it back would also hold back the focus a click gives.
        e.preventDefault();
        el.focus({ preventScroll: true });
        const r = c.getBoundingClientRect();
        const hold = { x: e.clientX - r.left - from.x, y: e.clientY - r.top - from.y };
        const start = { x: e.clientX, y: e.clientY };
        let going = false;
        let over = "";
        let to: string | null | undefined;
        // One that had folded itself, put among the open ones, is wanted: it opens where it's put.
        const { folded: was, glancing: all } = live.current;
        let opens = false;
        follow(
          (m) => {
            if (!going) {
              if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < 4) return;
              going = true;
              setDragging(s);
            }
            const sc = scroller.current;
            if (sc) {
              const v = sc.getBoundingClientRect();
              if (m.clientY > v.bottom - 110) sc.scrollTop += 14;
              else if (m.clientY < v.top + 40) sc.scrollTop -= 14;
            }
            const now = c.getBoundingClientRect();
            const p = { x: m.clientX - now.left, y: m.clientY - now.top };
            // Its own transform and nothing else, so it keeps up with the hand.
            el.style.transform = `translate3d(${p.x - hold.x}px, ${p.y - hold.y}px, 0)`;
            const hit = dropAt(live.current.laid.boxes, s, p);
            if (!hit || hit.over === over) return;
            over = hit.over;
            to = hit.after;
            opens = was.has(s) && !all && hit.over !== "end" && !was.has(hit.over.slice(0, -2));
            setOrder({ id: s, after: hit.after, opens });
          },
          (keptIt) => {
            setDragging(null);
            setOrder(null);
            const list = live.current.view?.surfaces ?? [];
            if (!going) return;
            // The click that ends a drag picks nothing.
            const eat = (ev: Event) => ev.stopPropagation();
            window.addEventListener("click", eat, { capture: true, once: true });
            window.setTimeout(() => window.removeEventListener("click", eat, true), 0);
            if (keptIt && to !== undefined && (opens || to !== afterOf(list, s))) live.current.ws.arrange([{ move: s, after: to }, ...(opens ? [{ set: { id: s, fold: false } }] : [])]);
          },
        );
      },
      size(s, e: Press, edge) {
        if (e.button !== 0) return;
        const from = live.current.laid.boxes.find((b) => b.id === s);
        if (!from) return;
        e.preventDefault();
        e.stopPropagation();
        const start = { x: e.clientX, y: e.clientY };
        let now: { w: number; h: number } | null = null;
        const was = snap(from, live.current.size.w, live.current.across);
        follow(
          (m) => {
            const next = snap({ w: from.w + (edge === "y" ? 0 : m.clientX - start.x), h: from.h + (edge === "x" ? 0 : m.clientY - start.y) }, live.current.size.w, live.current.across);
            if (next.w === (now ?? was).w && next.h === (now ?? was).h) return;
            now = next;
            setSizing({ id: s, ...next });
          },
          (keptIt) => {
            setSizing(null);
            if (keptIt && now) live.current.ws.arrange([{ set: { id: s, ...(edge === "y" ? {} : { w: now.w }), ...(edge === "x" ? {} : { h: now.h }) } }]);
          },
        );
      },
      pick: (p, more) => live.current.pick(p, more),
      open: (p) => {
        live.current.pick(p);
        setPinned((x) => (x === false ? null : x));
      },
      change: (s, patch, o) => live.current.ws.arrange([{ set: { ...patch, id: s }, ...overOf(patch, live.current.view?.surfaces.find((x) => x.id === s)) }], o?.key === undefined ? undefined : `${s}:${o.key}`),
      arrange: (ops) => live.current.ws.arrange(ops),
      // A surface's asking is never its own yes: what needs one is read by a person first.
      ask: async (act, on, input) => {
        const r = await ask({ space: partsOfAddress(on).space, act, on, ...(input ? { input } : {}) });
        live.current.settle(r, act);
        return r;
      },
      verb: (v, s) => live.current.verb(v, s),
      move: (s, by) => live.current.shift(s, by),
      resize: (s, dw, dh) => live.current.resize(s, dw, dh),
      take: (s) => live.current.take(s),
      fill: (s) => {
        setFull(s);
        setScroll(scroller.current?.scrollTop ?? 0);
        if (s) requestAnimationFrame(() => cardOf(s)?.focus());
      },
      active: (s) => setActive(s),
      fold: (s, to) => {
        // Opening one from a glance is going back to work, on that one.
        if (!to && live.current.glancing) setGlancing(false);
        const kept = live.current.view?.surfaces.find((x) => x.id === s)?.fold;
        if (to || kept !== undefined || !live.current.glancing) live.current.ws.arrange([{ set: { id: s, fold: to } }], `fold:${s}`);
        setQuiet((q) => new Set([...(q ?? [])].filter((x) => x !== s)));
        if (!to) setComing(s);
        requestAnimationFrame(() => cardOf(s)?.focus({ preventScroll: true }));
      },
    };
  });

  // ---- keys

  const verbsHere = useMemo(() => VERB_IDS.filter((v) => of(v)), [of]);
  useKeys((e) => {
    if (modalOpen() || e.defaultPrevented) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      bar.current?.focus();
      return;
    }
    if (typing(e.target)) return;
    if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      undo();
      return;
    }
    const card = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>("[data-surface]") : null;
    const s = card?.dataset.surface ?? null;
    const onCard = card !== null && e.target === card;
    const focusCard = (x: string) => {
      const el = canvas.current?.querySelector<HTMLElement>(`[data-surface="${CSS.escape(x)}"]`);
      el?.focus();
      el?.scrollIntoView({ block: "nearest" });
    };
    if (e.key === "Escape") {
      // One level at a time.
      if (armed) setArmed(null);
      else if (plan || form) {
        setPlan(null);
        setForm(null);
      }
      else if (full) setFull(null);
      else if (picks.size) setPicks(new Map());
      else if (card && !onCard && s) focusCard(s);
      else if (card) card.blur();
      else return;
      e.preventDefault();
      return;
    }
    if (mod) return;
    if (e.altKey) {
      if (!onCard || !s || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      if (e.shiftKey) resize(s, e.key === "ArrowRight" ? (across < 12 ? 6 : 1) : e.key === "ArrowLeft" ? (across < 12 ? -6 : -1) : 0, e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0);
      else shift(s, e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1);
      return;
    }
    const k = e.key.toLowerCase();
    if (e.key === "/") bar.current?.focus();
    else if (e.key === "?") setHelp(true);
    else if (e.key === "]") showInspector(!inspecting);
    else if (e.key.startsWith("Arrow") && (onCard || e.target === document.body)) {
      const to = s ? beside(laid.boxes, s, e.key as "ArrowLeft") : (laid.boxes[0]?.id ?? null);
      if (!to) return;
      focusCard(to);
    } else if (e.key === "Enter" && onCard) card?.querySelector<HTMLElement>("header + div :is(a,button,input,textarea,select,[tabindex='0'])")?.focus();
    else if (e.key === " " && onCard && s) pick({ at: surfaceAt(s), name: view?.surfaces.find((x) => x.id === s)?.name ?? s }, e.shiftKey);
    else if (k === "f" && s) handlers.fill(full ? null : s);
    else if (k === "g") setGlancing((g) => !g);
    else if (k === "z" && onCard && s) handlers.fold(s, !folded.has(s));
    else if ((e.key === "Backspace" || e.key === "Delete") && onCard && s) take(s);
    else {
      const v = verbsHere.find((x) => VERBS[x].key === k);
      if (!v || e.shiftKey) return;
      verb(v);
    }
    e.preventDefault();
  });

  // ---- what's shown

  const chips: Chip[] = [
    { id: "at", says: `${business} / ${id === "main" ? "Main" : (view?.name ?? spelled(id))}` },
    ...(armed ? [{ id: "verb", says: `${VERBS[armed.verb].label}${armed.to ? ` ${KINDS.find((k) => k.shows === armed.to)?.label.toLowerCase() ?? ""}` : ""}`, off: () => setArmed(null) }] : []),
    ...[...picks.entries()].slice(0, 6).map(([key, p]) => ({ id: key, says: p.name, off: () => setPicks((m) => new Map([...m].filter(([x]) => x !== key))) })),
    ...(picks.size > 6 ? [{ id: "more", says: `${picks.size - 6} more` }] : []),
  ];
  const agents = [...new Set([...working.filter((w) => w.busy).map((w) => w.by), ...[...tags.values()].map((t) => t.name)])];
  const failed = !view && ws.error;
  const inspector = view && (
    <Inspector
      picks={[...picks.values()]}
      verbs={verbsHere}
      onVerb={(v) => verb(v)}
      onDrop={(key) => setPicks((m) => new Map([...m].filter(([x]) => x !== key)))}
      onAct={inspectorAct}
      onAskAbout={() => bar.current?.focus()}
      workspace={{ name: view.name, goal: view.goal, things }}
      history={ws.history}
      working={working}
      onGoal={(goal) => ws.arrange([{ call: { goal } }])}
      onUndo={(n) => void ws.undo(n).then((says) => setNote({ says }))}
      onRun={(w, c) => void run(c.label, () => ask({ space, act: c.act, on: w }))}
      onClose={() => showInspector(false)}
    />
  );
  const bottom = 96;
  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1"
      onDragOver={(e) => {
        if (!carries(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        if (!carries(e)) return;
        e.preventDefault();
        const files = [...e.dataTransfer.files];
        const url = e.dataTransfer.getData("text/uri-list").split("\n").find((l) => /^https?:/i.test(l))?.trim();
        if (files.length) bringFiles(files);
        else if (url) bringLink(url);
      }}
    >
      {over && (
        <div className="pointer-events-none absolute inset-3 z-overlay grid place-items-center rounded-panel bg-background/85 ring-2 ring-selection">
          <p className="text-base font-medium text-foreground">Drop it here to work with it</p>
        </div>
      )}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-(--canvas)">
        <header className="flex h-12 shrink-0 items-center gap-1 px-3 sm:px-4 pointer-coarse:h-14">
          {shell.menu}
          <nav aria-label="Where you are" className="flex min-w-0 flex-1 items-center text-sm">
            {id === "main" ? (
              <h1 ref={title} tabIndex={-1} className="truncate rounded-item px-1 font-medium text-foreground outline-none">{view?.name ?? business}</h1>
            ) : (
              <>
                <a href={hashOf(addressOf(space, "workspace", "main"))} className="max-w-1/3 shrink-0 truncate rounded-item px-1 text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 max-sm:hidden pointer-coarse:py-3">{business}</a>
                <span aria-hidden="true" className="px-1 text-foreground/70 max-sm:hidden">/</span>
                <h1 ref={title} tabIndex={-1} className="truncate rounded-item px-1 font-medium text-foreground outline-none">{view?.name ?? spelled(id)}</h1>
              </>
            )}
            {view?.goal && <span className="ml-2 min-w-0 truncate text-foreground/70 max-md:hidden">{view.goal}</span>}
          </nav>
          {agents.length > 0 && (
            <ul aria-label="Agents here" className="flex min-w-0 shrink gap-1 max-sm:hidden">
              {agents.slice(0, 3).map((a) => (
                <li key={a} className={cn("max-w-40 truncate rounded-full rounded-bl-none px-2 py-0.5 text-xs text-primary-foreground", /claude/i.test(a) ? "bg-claude" : "bg-(--agent-1)")}>{a}</li>
              ))}
            </ul>
          )}
          {(ws.unsent || ws.old !== null) && (
            <button type="button" onClick={ws.retry} className="shrink-0 rounded-full px-2 text-xs font-medium text-destructive outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">
              {ws.unsent ? "Not saved yet" : "Not up to date"}
            </button>
          )}
          {view && surfaces.length > 1 && (
            <Tooltip label={glancing ? "Open it up" : "At a glance"} keys="G">
              <button type="button" aria-pressed={glancing} aria-label={glance.says ? `At a glance: ${glance.says}` : "At a glance"} onClick={() => setGlancing(!glancing)} className={cn("flex h-8 min-w-0 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs text-foreground/70 outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11", glancing && "bg-background text-foreground", glance.failed > 0 && "text-destructive")}>
                <Rows2 className="size-4 shrink-0" aria-hidden="true" />
                {glance.says && <span className="truncate tabular-nums max-sm:sr-only">{glance.says}</span>}
              </button>
            </Tooltip>
          )}
          <Menu>
            <MenuTrigger aria-label="Add to the workspace" className="grid size-8 shrink-0 place-items-center rounded-full text-foreground/70 outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:size-11">
              <Plus className="size-4" aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem className="pointer-coarse:min-h-11" onClick={() => file.current?.click()}>A file…</MenuItem>
              {ADDABLE.map((s) => (
                <MenuItem key={s} className="pointer-coarse:min-h-11" onClick={() => add(s)}>{KINDS.find((k) => k.shows === s)?.label}</MenuItem>
              ))}
            </MenuContent>
          </Menu>
          <Tooltip label="Inspector" keys="]">
            <Button variant="ghost" size="icon" className="size-8 shrink-0 pointer-coarse:size-11" aria-label="Inspector" aria-pressed={inspecting} onClick={() => showInspector(!inspecting)}><PanelRight /></Button>
          </Tooltip>
        </header>

        <input ref={file} type="file" multiple accept={ACCEPT} aria-label="Files to open here" className="hidden" onChange={(e) => { bringFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <div
          ref={scroller}
          id="main"
          role="main"
          aria-busy={!view && !failed}
          className={cn("min-h-0 flex-1 overflow-x-hidden px-3 pt-3 sm:px-5", full ? "overflow-y-hidden" : "overflow-y-auto")}
          onClick={(e) => {
            const t = e.target as HTMLElement;
            if (t === e.currentTarget || t === canvas.current) setPicks(new Map());
          }}
        >
          {failed ? (
            <ErrorState message={failed.message} onRetry={ws.retry} />
          ) : (
            <div ref={canvas} className="relative" style={{ height: laid.height + bottom + 40 }}>
              {!view && [0, 1, 2].map((i) => <Skeleton key={i} className="mb-3.5 h-52 rounded-panel bg-background" />)}
              {view && size.w > 0 && surfaces.map((s) => {
                const b = laid.boxes.find((x) => x.id === s.id) as Box;
                const g = byId.get(s.id);
                const isFull = full === s.id;
                const tag = tags.get(s.id)?.name ?? null;
                return (
                  <Card
                    key={s.id}
                    surface={s}
                    space={space}
                    at={surfaceAt(s.id)}
                    n={data?.n ?? 0}
                    box={isFull ? { id: s.id, x: 0, y: Math.max(0, scroll - 12), w: size.w, h: Math.max(HEAD * 4, size.h - bottom - 16) } : b}
                    things={g?.things ?? NONE}
                    total={g?.total ?? 0}
                    brief={briefs.get(s.id) as Brief}
                    folded={folded.has(s.id)}
                    picked={picked}
                    selected={picked.has(surfaceAt(s.id))}
                    tag={tag}
                    full={isFull}
                    active={active === s.id}
                    dragging={dragging === s.id}
                    glide={glide && sizing?.id !== s.id}
                    narrow={narrow}
                    verbs={verbsHere}
                    renaming={renaming === s.id}
                    setRenaming={setRenaming}
                    h={handlers}
                  />
                );
              })}
            </div>
          )}
          {/* Nothing yet, or only what waits on them: a few ways to begin. */}
          {view && (surfaces.length === 0 || (view.n === 0 && surfaces.every((x) => x.id === "waiting"))) && (
            <ul aria-label="Start with" className={cn("absolute inset-x-0 mx-auto w-full max-w-sm px-4", !surfaces.length && "top-1/3")} style={surfaces.length ? { top: laid.height + 84 } : undefined}>
              {STARTING.map((s) => (
                <li key={s.label}>
                  <button type="button" onClick={() => (s.file ? file.current?.click() : s.shows ? add(s.shows) : bar.current?.write(view.goal))} className="flex min-h-11 w-full items-center rounded-item px-3 text-left text-sm text-foreground outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60">{s.label}</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-bar px-3 pb-3 sm:px-4 sm:pb-5", inspecting && !wide && "sm:pr-80")}>
          <Bar ref={bar} space={space} chips={chips} armed={armed} onDisarm={() => setArmed(null)} acts={acts} commands={commandsOf(space)} businesses={businesses.filter((b) => b.at !== space)} picked={picks.size} here={around} first={false} busy={busy} onDo={onDo} onEscape={() => setPicks(new Map())}>
            {form ? (
              <div className="mb-2">
                <ActForm key={`${form.act.id} ${form.on}`} act={form.act} about={form.on === "~" ? "A repo on GitHub, a folder on this computer, or a website" : `About ${nameOf(form.on)}`} busy={busy} onClose={() => setForm(null)} onSend={(input) => {
                  setForm(null);
                  // The form showed what it does beside the button: pressing it is the yes.
                  void run(form.act.label, () => press({ space: partsOfAddress(form.on).space, act: form.act.id, on: form.on, input }));
                }} />
              </div>
            ) : plan ? (
              <section aria-label="Read this before you say yes" className="mb-2 max-h-[60dvh] space-y-3 overflow-y-auto rounded-panel bg-background p-4 shadow-float ring-1 ring-border">
                <div className="flex items-center gap-3">
                  <h2 className="flex-1 text-sm font-medium text-foreground">Go ahead with this?</h2>
                  <Button size="sm" variant="ghost" className="-mr-2 pointer-coarse:min-h-11" onClick={() => { setPlan(null); setNote({ says: "It waits with the rest of what waits on you." }); }}>Later</Button>
                </div>
                <Answer key={plan.version} thing={plan} onSettled={(x) => { setPlan(null); setNote({ says: `${x.yes ? "You said yes." : "You said no."} ${plainly(x.says)}` }); }} />
              </section>
            ) : null}
            {(ws.refused || (note && !plan && !form)) && (
              <p className={cn("mx-auto mb-2 flex w-fit max-w-full items-start gap-2 rounded-tile bg-background px-3 py-2 text-xs wrap-anywhere shadow-card", note?.bad || ws.refused ? "text-destructive" : "text-foreground")}>
                <span>{ws.refused ? `Not taken: ${ws.refused}` : note?.says}</span>
                <button type="button" className="shrink-0 rounded-item text-muted-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11" onClick={() => { setNote(null); ws.forget(); }}>Close</button>
              </p>
            )}
          </Bar>
        </div>
        <Say>{ws.refused ? `Not taken: ${ws.refused}` : (note?.says ?? (tags.size ? `${[...new Set([...tags.values()].map((t) => t.name))].join(", ")} changed ${tags.size === 1 ? (view?.surfaces.find((s) => tags.has(s.id))?.name ?? "something") : `${tags.size} surfaces`}.` : ""))}</Say>
      </div>

      {inspecting && inspector && (
        <div className={cn("shrink-0", wide ? "w-76 border-l border-border" : "absolute top-0 right-0 bottom-0 z-overlay w-76 shadow-float max-sm:top-auto max-sm:bottom-28 max-sm:left-0 max-sm:h-[60dvh] max-sm:w-full max-sm:overflow-hidden max-sm:rounded-t-panel")}>
          {inspector}
        </div>
      )}

      <Sheet open={help} onOpenChange={setHelp} title="Keys" className="max-w-sm">
        <dl className="space-y-1 p-5 text-sm">
          {[...verbsHere.map((v) => [VERBS[v].key.toUpperCase(), VERBS[v].label]), ["⌘K or /", "The input"], ["⌘ Enter", "Hand it to an agent"], ["Arrows", "Between surfaces"], ["Enter", "Go into one"], ["Space", "Pick it"], ["⌥ Arrows", "Move it"], ["⌥⇧ Arrows", "Resize it"], ["F", "Full screen"], ["Z", "Fold it to a line"], ["G", "Everything at a glance"], ["Backspace", "Take it away"], ["⌘Z", "Undo"], ["[  ]", "Rail, inspector"], ["M", "Map"], ["Esc", "Back one level"]].map(([k, v]) => (
            <div key={v} className="flex justify-between gap-4 py-1">
              <dt className="text-foreground">{v}</dt>
              <dd><kbd className="text-muted-foreground">{k}</kbd></dd>
            </div>
          ))}
        </dl>
      </Sheet>
    </div>
  );
}
