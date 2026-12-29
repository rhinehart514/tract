// The map (docs/specs/growth-map.md): every loop in every business, from as far out as all of them to
// as close as one loop's own boxes, which are the flow canvas itself. One continuous movement, at #/map.

import { ChevronLeft, Maximize } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent as Press } from "react";
import type { Address, Thing } from "@protocol/types.ts";
import { partsOfAddress } from "@protocol/client.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { toast, Toaster } from "@/components/ui/toast";
import { useGestures, type View } from "@/flow/camera";
import { beside } from "@/flow/Canvas";
import { FlowView } from "@/flow/FlowView";
import { Side } from "@/flow/Panels";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { modalOpen } from "@/lib/focus";
import { askFor, askId, client } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Answer } from "@/now/Answer";
import { useMapData } from "./data";
import { fixOf, needOf, onTheWay, stateWord, type Fix, type Over } from "./model";
import { arrange, around, between, canvasView, fit, inside, mapView, PHONE, remember, steady, WIDE, type Rect, type Room, type Spot } from "./place";
import { PersonPanel } from "./Person";
import { Scene } from "./Scene";
import { Sentence } from "./Sentence";
import { madeUp, tryAll, type TriedAll } from "./tryall";

const MIN = 0.02;
const MAX = 2.4;
const FLY = 450;
// From this size on screen a loop's boxes are read and changed where they are: that's the canvas.
const READS = 0.6;

const stored = <T extends object>(key: string, fallback: T, from: () => Storage = () => localStorage): T => {
  try {
    return { ...fallback, ...(JSON.parse(from().getItem(key) ?? "{}") as Partial<T>) };
  } catch {
    return fallback;
  }
};
const store = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A private window keeps nothing: it's arranged the same way again anyway.
  }
};
// Where the person was looking, so coming back finds it.
let keptView: View | null = null;

const onHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};
const paramOf = (hash: string, name: string): string => new URLSearchParams(hash.split("?")[1] ?? "").get(name) ?? "";

export function MapScreen() {
  const data = useMapData();
  const hash = useSyncExternalStore(onHash, () => window.location.hash);
  const focus = paramOf(hash, "in");
  const phone = useMedia("(max-width: 767px)");
  const shape = phone ? PHONE : WIDE;

  // ---- where everything sits

  const [kept, setKept] = useState(() => stored<{ businesses: string[]; loops: string[] }>("tract:map:order", { businesses: [], loops: [] }));
  const [moved, setMoved] = useState(() => stored<Record<string, { x: number; y: number }>>("tract:map:moved", {}));
  const order = useMemo(() => steady(kept.businesses, data.businesses.map((b) => ({ key: b.space, day: "" }))), [kept, data.businesses]);
  const loopOrder = useMemo(() => steady(kept.loops, [...data.loops].reverse().map((l) => ({ key: l.at, day: l.day }))), [kept, data.loops]);
  // Each one's turn is kept the moment it's first seen, so a later one can't get in ahead of it.
  if (data.ready && (order.some((k) => !kept.businesses.includes(k)) || loopOrder.some((k) => !kept.loops.includes(k))))
    setKept({ businesses: remember(kept.businesses, order), loops: remember(kept.loops, loopOrder) });
  useEffect(() => store("tract:map:order", kept), [kept]);
  const businesses = useMemo(() => order.flatMap((s) => data.businesses.find((b) => b.space === s) ?? []), [order, data.businesses]);
  const loops = useMemo(() => loopOrder.flatMap((at) => data.loops.find((l) => l.at === at) ?? []), [loopOrder, data.loops]);
  // Positions dragged on a wide screen mean nothing on a phone, which keeps one row.
  const placed = useMemo(() => arrange(order, loops, phone ? {} : moved, shape), [order, loops, moved, shape, phone]);

  // ---- looking around

  const root = useRef<HTMLElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(keptView);
  const room: Room = useMemo(() => ({ ...size, top: phone ? 112 : 76, foot: phone ? 84 : 88 }), [size, phone]);
  const flying = useRef(0);
  const stopFlying = () => cancelAnimationFrame(flying.current);
  const now: View = view ?? { x: 0, y: 0, z: 0.1 };
  useEffect(() => {
    if (view) keptView = view;
  }, [view]);
  useEffect(() => () => cancelAnimationFrame(flying.current), []);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const see = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const r = new ResizeObserver(see);
    r.observe(el);
    see();
    return () => r.disconnect();
  }, []);

  const businessRect = (space: string): Rect | null => {
    const a = placed.areas.get(space);
    // A phone holds it across, from its top, however tall it is.
    return a && phone ? { ...a, h: Math.min(a.h, (a.w * (room.h - room.top - room.foot)) / Math.max(1, room.w - 24)) } : (a ?? null);
  };
  const allRect = () => around([...placed.areas.values()]);
  const home = (): View => {
    // A phone opens on one that has something in it.
    const first = phone ? businessRect(order.find((o) => data.loops.some((l) => l.space === o)) ?? order[0] ?? "") : null;
    return fit(first ?? allRect(), room, 0.62);
  };
  const fly = (to: View, then?: () => void) => {
    stopFlying();
    const from = view ?? to;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setView(to);
      then?.();
      return;
    }
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / FLY));
      setView(between(from, to, k * k * (3 - 2 * k), size));
      if (k < 1) flying.current = requestAnimationFrame(step);
      else then?.();
    };
    flying.current = requestAnimationFrame(step);
  };

  // ---- going into a loop, and back out

  const [entry, setEntry] = useState<View | null>(null);
  const pushed = useRef(false);
  const enter = (at: string, from: View) => {
    const loop = loops.find((l) => l.at === at);
    const cell = placed.cells.get(at);
    if (!loop || !cell) return;
    const i = inside(loop.flow, loop.text, shape.cell);
    const v = canvasView(from, cell, i);
    // Too small to read, the canvas fits it for itself.
    setEntry(v.z >= 0.5 ? v : null);
    pushed.current = true;
    window.location.hash = `#/map?in=${encodeURIComponent(at)}`;
  };
  const open = (at: string) => {
    const cell = placed.cells.get(at);
    if (!cell) return;
    const to = fit(cell, { ...room, top: 64, foot: 24 }, MAX);
    fly(to, () => enter(at, to));
  };
  const out = (v: View) => {
    const loop = loops.find((l) => l.at === focus);
    const cell = placed.cells.get(focus);
    if (loop && cell) setView(mapView(v, cell, inside(loop.flow, loop.text, shape.cell)));
    if (pushed.current) window.history.back();
    else window.location.hash = "#/map";
  };
  // Out of a loop, however it was left: drift back to its business.
  const was = useRef(focus);
  useEffect(() => {
    const from = was.current;
    was.current = focus;
    if (!from || focus) return;
    pushed.current = false;
    const space = data.loops.find((l) => l.at === from)?.space;
    const rect = space ? businessRect(space) : null;
    if (rect) fly(fit(rect, room, 0.8), () => root.current?.querySelector<HTMLElement>(`[data-loop="${CSS.escape(from)}"]`)?.focus({ preventScroll: true }));
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  // The first look: what was asked for by the address, where it was left, or all of it.
  const [landed, setLanded] = useState(false);
  const pointed = paramOf(hash, "at");
  const wanted = focus || pointed;
  if (!landed && data.ready && size.w && (!wanted || placed.cells.has(wanted) || !data.loops.some((l) => l.at === wanted))) {
    const cell = placed.cells.get(wanted);
    setLanded(true);
    if (cell) setView(fit(cell, room, MAX));
    else if (!view) setView(home());
  }
  // Asked to show another one while already here.
  useEffect(() => {
    const cell = pointed ? placed.cells.get(pointed) : null;
    if (!landed || !cell) return;
    const f = requestAnimationFrame(() => fly(fit(cell, room, MAX)));
    return () => cancelAnimationFrame(f);
  }, [pointed]); // eslint-disable-line react-hooks/exhaustive-deps

  const looked = (next: View) => {
    stopFlying();
    setView(next);
    if (focus || next.z <= now.z) return;
    // Close enough to read its boxes, with it in the middle: that's the canvas.
    for (const l of loops) {
      const cell = placed.cells.get(l.at);
      if (!cell) continue;
      const x = next.x + cell.x * next.z;
      const y = next.y + cell.y * next.z;
      const w = cell.w * next.z;
      if (x > size.w / 2 || x + w < size.w / 2 || y > size.h / 2 || y + cell.h * next.z < size.h / 2) continue;
      if (inside(l.flow, l.text, shape.cell).s * next.z >= READS || w >= size.w * 1.3) enter(l.at, next);
      return;
    }
  };
  const gestures = useGestures(surface, { view: now, onView: looked, min: MIN, max: MAX });

  // A drag pans from anywhere; a press that didn't move is a press.
  const dragged = useRef(false);
  const pan = (e: Press) => {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest("[data-still]"))) return;
    stopFlying();
    const from = { ...gestures.now.current };
    dragged.current = false;
    gestures.follow(
      e,
      (x) => {
        dragged.current = true;
        gestures.apply({ ...from, x: from.x + x.clientX - e.clientX, y: from.y + x.clientY - e.clientY });
      },
      () => {
        if (!dragged.current) return;
        // On a phone a swipe settles on a business.
        const at = gestures.now.current;
        const one = businessRect(order[0] ?? "");
        if (!phone || !one || Math.abs(at.z / fit(one, room).z - 1) > 0.25) return;
        const mids = order.flatMap((s) => (placed.areas.get(s) ? [{ s, x: (placed.areas.get(s)?.x ?? 0) * at.z + at.x + ((placed.areas.get(s)?.w ?? 0) * at.z) / 2 }] : []));
        const start = mids.map((m) => ({ ...m, d: Math.abs(m.x - (at.x - from.x) - size.w / 2) })).sort((a, b) => a.d - b.d)[0];
        const step = Math.abs(at.x - from.x) > 50 ? (at.x < from.x ? 1 : -1) : 0;
        const next = order[Math.max(0, Math.min(order.length - 1, order.indexOf(start?.s ?? "") + step))];
        const rect = next ? businessRect(next) : null;
        if (rect) fly({ ...fit(rect, room), ...(Math.abs(at.x - from.x) > Math.abs(at.y - from.y) ? {} : { y: at.y }) });
      },
    );
  };
  const hold = (e: Press, space: string) => {
    if (e.button !== 0 || phone || e.pointerType === "touch") return;
    const a = placed.areas.get(space);
    if (!a) return;
    dragged.current = false;
    let put = { x: a.x, y: a.y };
    gestures.follow(
      e,
      (x) => {
        dragged.current = true;
        put = { x: Math.round(a.x + (x.clientX - e.clientX) / gestures.now.current.z), y: Math.round(a.y + (x.clientY - e.clientY) / gestures.now.current.z) };
        setMoved((m) => ({ ...m, [space]: put }));
      },
      () => {
        if (dragged.current) setMoved((m) => (store("tract:map:moved", { ...m, [space]: put }), { ...m, [space]: put }));
      },
    );
  };

  // ---- what's picked

  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [person, setPerson] = useState<string | null>(null);
  const [plan, setPlan] = useState<{ thing: Thing; space: string } | null>(null);
  const [over, setOver] = useState<Over>(0);
  const onLoop = (at: string, add: boolean) => {
    if (!add) return open(at);
    setPicked((p) => (p.has(at) ? new Set([...p].filter((x) => x !== at)) : new Set([...p, at])));
  };
  const onBusiness = (space: string) => {
    const rect = businessRect(space);
    if (rect) fly(fit(rect, room, 0.8));
  };
  const spotsNow = useRef<Spot[]>([]);
  const onSpots = useCallback((s: Spot[]) => void (spotsNow.current = s), []);
  const dotAt = (x: number, y: number, reach: number): string | null => {
    let best: string | null = null;
    let near = reach;
    for (const s of spotsNow.current) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= near) [best, near] = [s.person, d];
    }
    return best;
  };

  // ---- trying all of it

  const [trying, setTrying] = useState<{ all: TriedAll; frame: number } | null>(null);
  const done = trying !== null && trying.frame >= trying.all.length - 1;
  useEffect(() => {
    if (!trying || done) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setTrying((x) => (x ? { ...x, frame: still ? x.all.length - 1 : x.frame + 1 } : x)), still ? 0 : 500);
    return () => window.clearTimeout(t);
  }, [trying, done]);
  const tryIt = () => {
    if (trying) return setTrying(null);
    const all = tryAll(loops, data.feeding);
    if (!all.loops.size) return;
    setPerson(null);
    setTrying({ all, frame: 0 });
    // From one loop into the next is only seen from far enough back.
    fly(fit(allRect(), room, 0.62));
  };

  // ---- what to do next

  const waits = useMemo(() => {
    const out = new Map<string, number>();
    for (const w of data.waits) out.set(w.loop, (out.get(w.loop) ?? 0) + 1);
    return out;
  }, [data.waits]);
  const fix = useMemo(() => fixOf(data.next, data.waits), [data.next, data.waits]);
  // One press: a person to answer is opened, something to ask for is asked, and the rest is looked at.
  const doFix = async (f: Fix) => {
    const cell = f.loop ? placed.cells.get(f.loop) : undefined;
    if (cell) fly(fit(cell, room, 1));
    if (f.person) {
      const who = data.people.find((p) => p.loop === f.loop && p.id === f.person);
      return who ? setPerson(who.at) : f.loop ? open(f.loop) : undefined;
    }
    const space = partsOfAddress(f.on).space;
    // Turning on is read and pressed in the loop itself.
    if (!f.can || f.can.act === "turn-on") return f.loop ? open(f.loop) : onBusiness(space);
    const input = Object.fromEntries(Object.entries((f.can.input?.properties ?? {}) as Record<string, { default?: unknown }>).flatMap(([k, v]) => (v.default === undefined ? [] : [[k, v.default]])));
    try {
      // The offer as it is on the thing: `next` only filled it in.
      const can = (await (await client()).look({ at: f.on })).thing?.can?.find((c) => c.act === f.can?.act);
      if (!can) return void toast.show("That can't be asked for any more.");
      const r = await askFor({ id: askId(), space, can, on: f.on, input });
      if (r.was === "waiting") setPlan({ space, thing: { at: r.at, kind: "want", name: f.can.label, says: f.can.then, version: r.waits.digest, waits: r.waits } });
      // The name it was saved under is for agents, not for reading.
      else toast.show("says" in r ? r.says.replace(/^Saved as \S+\. /, "Saved. ") : "That changed. Press it again.");
    } catch (e) {
      toast.show(`${(e as Error).message} Nothing was done.`);
    }
  };
  const news = useMemo(() => (over ? new Map(loops.map((l) => [l.at, l.lately[over]])) : null), [over, loops]);

  // ---- keys

  const zoomBy = (by: number) => gestures.zoom({ x: size.w / 2, y: size.h / 2 }, by);
  useKeys((e) => {
    if (focus || modalOpen() || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[role=radio]")) return;
    if (e.key === "+" || e.key === "=") zoomBy(1.3);
    else if (e.key === "-") zoomBy(1 / 1.3);
    else if (e.key === "0" || e.key === "m") fly(fit(allRect(), room, 0.62));
    else if (e.key === "Escape") {
      if (person) setPerson(null);
      else if (trying) setTrying(null);
      else if (picked.size) setPicked(new Set());
      else fly(fit(allRect(), room, 0.62));
    } else return;
    e.preventDefault();
  });
  const reveal = (at: string) => {
    const cell = placed.cells.get(at);
    if (!cell) return;
    const x = now.x + cell.x * now.z;
    const y = now.y + cell.y * now.z;
    const dx = x < 12 ? 12 - x : Math.min(0, size.w - 12 - (x + cell.w * now.z));
    const dy = y < room.top ? room.top - y : Math.min(0, size.h - room.foot - (y + cell.h * now.z));
    if (dx || dy) setView({ ...now, x: now.x + dx, y: now.y + dy });
  };
  const onKeys = (e: KeyboardEvent, at: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onLoop(at, e.shiftKey);
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const to = beside(Object.fromEntries([...placed.cells]), at, e.key);
      if (!to) return;
      reveal(to);
      root.current?.querySelector<HTMLElement>(`[data-loop="${CSS.escape(to)}"]`)?.focus({ preventScroll: true });
    }
  };

  useEffect(() => {
    if (!focus) document.title = "Map · Cofork";
  }, [focus]);

  // ---- what the sentence is about

  const picks = loops.filter((l) => picked.has(l.at));
  // The one under the middle of the screen: by its nearest edge, not its centre, or a tall business loses
  // to a short neighbour while filling the screen.
  const off = (from: number, len: number, at: number) => Math.max(from - at, 0, at - from - len);
  const middle = businesses
    .map((b) => ({ b, a: placed.areas.get(b.space) }))
    .map(({ b, a }) => ({ b, d: a ? Math.hypot(off(now.x + a.x * now.z, a.w * now.z, size.w / 2), off(now.y + a.y * now.z, a.h * now.z, size.h / 2)) : Infinity }))
    .sort((a, b) => a.d - b.d)[0]?.b;
  const business = businesses.find((b) => b.space === picks[0]?.space) ?? middle ?? null;
  const who = person ? data.people.find((p) => p.at === person) : undefined;
  const whoLoop = who ? loops.find((l) => l.at === who.loop) : undefined;
  const aside = (who !== undefined && whoLoop !== undefined) || plan !== null;
  const pill = "h-9 bg-background px-3.5 text-foreground shadow-card pointer-coarse:h-11";

  return (
    <main ref={root} className="canvas-fill relative h-full min-w-0 flex-1 overflow-hidden">
      <h1 className="sr-only">Map of your businesses</h1>
      <div
        ref={surface}
        aria-hidden={focus ? true : undefined}
        inert={Boolean(focus)}
        data-map
        data-zoom={now.z.toFixed(3)}
        className="absolute inset-0 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing"
        style={{ backgroundImage: "radial-gradient(var(--canvas-dot) 1px, transparent 1px)", backgroundSize: "16px 16px", backgroundPosition: `${now.x}px ${now.y}px` }}
        onPointerDownCapture={gestures.finger}
        onPointerDown={(e) => {
          dragged.current = false;
          pan(e);
        }}
        onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
        onClickCapture={(e) => {
          // The end of a drag isn't a press, and a dot is pressed before what's under it.
          if (dragged.current) return void (e.stopPropagation(), e.preventDefault(), (dragged.current = false));
          if (!e.detail) return;
          const l = gestures.local(e);
          const hit = dotAt(l.x, l.y, window.matchMedia("(pointer: coarse)").matches ? 18 : 9);
          if (!hit) return;
          e.stopPropagation();
          setPerson(hit);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setPicked(new Set());
        }}
      >
        {view && (
          <Scene
            businesses={businesses}
            loops={loops}
            feeding={data.feeding}
            people={data.people}
            waits={waits}
            news={news}
            placed={placed}
            shape={shape}
            view={view}
            room={size}
            selected={picked}
            person={person}
            tried={trying}
            onLoop={onLoop}
            onBusiness={onBusiness}
            onHold={hold}
            onKeys={onKeys}
            onSpots={onSpots}
          />
        )}
      </div>

      {!focus && (
        <>
          <div className={cn("pointer-events-none absolute inset-x-2 top-2 z-bar flex flex-wrap items-start gap-1.5 md:inset-x-3 md:top-3 md:flex-nowrap [&>*]:pointer-events-auto", aside && "md:right-[25.5rem]")}>
            <Button variant="ghost" size="icon" className="size-9 bg-background shadow-card pointer-coarse:size-11" aria-label="Back to Everything" onClick={() => (window.location.hash = "#/")}>
              <ChevronLeft />
            </Button>
            {fix && !trying && (
              <div aria-label="Most worth fixing" role="group" className="flex min-h-9 min-w-0 items-center gap-2 rounded-full bg-background py-0.5 pr-1 pl-3.5 shadow-card max-md:order-last max-md:w-full md:max-w-xl">
                <p className="min-w-0 flex-1 truncate py-1 text-sm max-md:whitespace-normal">
                  <span className="text-muted-foreground">{data.businesses.find((b) => b.space === fix.space)?.name ?? fix.space}: </span>
                  {fix.says}
                </p>
                <Button size="sm" className="shrink-0 pointer-coarse:h-11" onClick={() => void doFix(fix)}>
                  {fix.button}
                </Button>
              </div>
            )}
            {trying && (
              <p role="status" className="min-h-9 min-w-0 content-center rounded-full bg-primary px-4 text-sm text-primary-foreground max-md:order-last max-md:w-full max-md:py-2">
                Made up: {madeUp(trying.all)} pretend people, saying yes to everything{done ? "." : "…"}
              </p>
            )}
            <div className="flex-1" />
            {loops.length > 0 && (
              <>
                <SegmentedControl label="Over" className="shrink-0 bg-background shadow-card pointer-coarse:py-2" options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "0", label: "All" }]} value={String(over)} onValueChange={(v) => setOver(Number(v) as Over)} />
                <Button variant="ghost" className={cn(pill, trying && "bg-primary text-primary-foreground hover:bg-primary/85 hover:text-primary-foreground")} aria-pressed={trying !== null} onClick={tryIt}>
                  {trying ? "Stop" : "Try all"}
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon" className="size-9 bg-background shadow-card max-md:hidden" aria-label="Fit it all in" onClick={() => fly(fit(allRect(), room, 0.62))}>
              <Maximize />
            </Button>
          </div>

          <div className={cn("pointer-events-none absolute inset-x-2 bottom-2 z-bar mx-auto flex max-w-2xl flex-col items-center gap-2 md:bottom-3 [&>*]:pointer-events-auto", aside && "max-md:hidden md:right-[25.5rem]")}>
            {data.ready && !trying && (
              <Sentence
                business={business}
                picked={picks}
                loops={loops}
                onClear={() => setPicked(new Set())}
                onDrawn={(at: Address) => {
                  pushed.current = true;
                  setEntry(null);
                  window.location.hash = `#/map?in=${encodeURIComponent(at)}`;
                }}
              />
            )}
          </div>

          {who && whoLoop && (
            <PersonPanel
              key={who.at}
              person={who}
              loop={whoLoop}
              waits={data.waits}
              tick={data.tick}
              onAnswered={data.again}
              onOpenLoop={() => (setPerson(null), open(whoLoop.at))}
              onClose={() => setPerson(null)}
            />
          )}
          {plan && (
            <Side title={plan.thing.name} onClose={() => setPlan(null)}>
              <Answer thing={plan.thing} onSettled={() => (setPlan(null), data.again())} />
            </Side>
          )}

          {!data.ready && !data.error && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-busy="true" aria-label="Reading the map">
              <Skeleton className="h-40 w-56 rounded-panel" />
            </div>
          )}
          {(data.error && !data.ready) || data.stale ? (
            <div role="alert" className="absolute inset-x-2 top-28 z-overlay mx-auto flex max-w-sm items-center gap-2 rounded-tile bg-background px-4 py-2 text-sm shadow-float ring-1 ring-border md:top-16">
              <span className="min-w-0 flex-1">{data.stale ? "Not up to date: Cofork stopped answering." : data.error?.message}</span>
              <Button size="sm" variant="secondary" onClick={data.retry}>Try again</Button>
            </div>
          ) : null}

          {/* The same picture as lists, for whoever isn't looking at it. */}
          <nav aria-label="The map as a list" className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:top-16 focus-within:left-3 focus-within:z-popover focus-within:max-h-[70%] focus-within:w-80 focus-within:overflow-y-auto focus-within:rounded-panel focus-within:bg-background focus-within:p-3 focus-within:text-sm focus-within:shadow-float">
            <ul>
              {businesses.map((b) => (
                <li key={b.space}>
                  <button type="button" onClick={() => onBusiness(b.space)}>
                    {b.name}
                    {b.earned ? `, earned ${b.earned}` : ""}
                  </button>
                  <ul>
                    {loops.filter((l) => l.space === b.space).map((l) => (
                      <li key={l.at}>
                        <button type="button" onClick={() => open(l.at)}>
                          {l.name}: {stateWord[l.state]}, {l.in} in, {l.won} {l.wonAs}
                          {needOf(l, waits.get(l.at) ?? 0) ? `, ${needOf(l, waits.get(l.at) ?? 0)?.says}` : ""}
                        </button>
                        {data.feeding.filter((f) => f.from === l.at).map((f) => (
                          <p key={f.to}>
                            Starts {loops.find((x) => x.at === f.to)?.name}
                            {f.n ? `, ${f.n} so far` : ""}
                          </p>
                        ))}
                        <ul>
                          {data.people.filter((p) => p.loop === l.at && onTheWay(p)).slice(0, 50).map((p) => (
                            <li key={p.at}>
                              <button type="button" onClick={() => setPerson(p.at)}>
                                {p.name}: {p.says}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </nav>
        </>
      )}

      {focus && (
        <div className="absolute inset-0 z-overlay bg-canvas motion-safe:transition-opacity motion-safe:starting:opacity-0">
          <FlowView key={focus} at={focus} embed={{ view: entry, onOut: out }} />
        </div>
      )}
      {!focus && <Toaster />}
    </main>
  );
}
