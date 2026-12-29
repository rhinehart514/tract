// The screen for one flow: the drawing on the whole canvas, a small tray of boxes and one line to ask an
// agent at the foot. It's a client of the protocol like the rest of the app (docs/adr/0042): what's
// here is `look`, every change to the drawing is a `draw`, and turning it on is an act with a yes.

import { ChevronLeft, Ellipsis, Maximize, Plus, Redo2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type PointerEvent as Press } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address, Group, Thing } from "@protocol/types.ts";
import { addDays, localDay } from "@core/dates.ts";
import { boxAt, BOXES, flowWords, linkKey, readFlow, troubles, type Box, type BoxKind, type Flow, type Link } from "@core/flow.ts";
import { SORTS } from "@core/signals.ts";
import { Say } from "@/components/patterns/Say";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { toast, Toaster } from "@/components/ui/toast";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { askFor, askId, nameOf, placeQuery, useLook, useOnce, type Outcome } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Answer, type Settled } from "@/now/Answer";
import { Heard } from "@/now/Heard";
import { PostIt, sayPosted } from "@/now/PostIt";
import { hashOf } from "@/now/where";
import { AlsoUse } from "./AlsoUse";
import { Canvas, fitted, type Line, type Point, type View } from "./Canvas";
import { Card, KINDS, tagOf } from "./Card";
import { addBox, AGENTS, changed, join, newBox, patchBox, patchLink, removeBox, removeLink, sameRun } from "./edit";
import { Drawn, workIn } from "./Drawn";
import { drawingFor, textOf } from "./held";
import { layout, type Size } from "./layout";
import { AsText, kindChoices, LimitsForm, Picker, Side, type Choice, type Limits } from "./Panels";
import { readPlaces } from "./places";
import type { Drawing } from "./sync";
import { summary, troubleAt, tryFlow } from "./try";

const goTo = (hash: string): void => void (window.location.hash = hash);
const numberIn = (t: Thing | null | undefined, id: string): number => {
  const v = t?.values?.find((x) => x.id === id)?.value;
  return typeof v === "number" ? v : 0;
};
const inGroup = (things: Thing[] | undefined, id: string, value: string): Thing[] => (things ?? []).filter((t) => t.values?.some((v) => v.id === id && v.value === value));

// Inside the map: where it starts from, so nothing jumps, and the way back out.
export interface Embed {
  // Null: it fits itself.
  view: View | null;
  onOut: (v: View) => void;
}

export function FlowView({ at, embed }: { at: Address; embed?: Embed }) {
  const { space } = partsOfAddress(at);
  const { seen, error, retry, tick } = useLook(placeQuery(at));
  const thing = seen?.thing ?? null;
  const drawing = thing && textOf(thing) !== null ? drawingFor(thing) : null;
  useEffect(() => {
    document.title = `${thing?.name ?? "Flow"} · Cofork`;
  }, [thing?.name]);
  if (seen && thing && drawing) return <Board key={at} at={at} thing={thing} groups={seen.groups} tick={tick} drawing={drawing} {...(embed ? { embed } : {})} />;
  return (
    <main className="canvas-fill grid h-full place-items-center p-6" aria-busy={!error}>
      {error ? (
        <div className="max-w-sm space-y-3 rounded-panel bg-background p-5 text-sm shadow-card">
          <p>{error.message}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={retry}>Try again</Button>
            <Button size="sm" variant="ghost" onClick={() => goTo(hashOf(addressOf(space)))}>Back to {nameOf(addressOf(space))}</Button>
          </div>
        </div>
      ) : (
        <Skeleton className="h-40 w-56 rounded-panel" />
      )}
      <Toaster />
    </main>
  );
}

type Panel = { is: "text" } | { is: "box"; box: string } | { is: "turn" } | { is: "also" };
// Someone at this box: a tap away from saying they replied or paid.
function Someone({ step }: { step: Thing }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)} className="text-sm">
      <summary className="cursor-pointer rounded-item wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-2">
        <span className="font-medium">{String(step.values?.find((v) => v.id === "who")?.value ?? step.name)}</span> <span className="text-muted-foreground">{step.says}</span>
      </summary>
      {open && <div className="pt-1.5 pb-1"><Heard step={step.at} /></div>}
    </details>
  );
}
type Pick = { at: Point; after: string | null; world: Point | null; join: boolean } | { at: Point; line: Link } | null;

function Board({ at, thing, groups, tick, drawing, embed }: { at: Address; thing: Thing; groups: Group[]; tick: number; drawing: Drawing; embed?: Embed }) {
  const { space } = partsOfAddress(at);
  const state = useSyncExternalStore(drawing.subscribe, drawing.get);
  const held = textOf(thing) ?? "";
  useEffect(() => drawing.heard({ text: held, version: thing.version }), [drawing, held, thing.version]);
  // Leaving says whatever hasn't been said yet.
  useEffect(() => () => void drawing.flush(), [drawing]);

  // The text can't be unreadable here: Cofork refuses one that is, and so does the text panel.
  const flow = useMemo<Flow>(() => {
    try {
      return readFlow(state.text);
    } catch {
      return { dir: "LR", boxes: [], links: [] };
    }
  }, [state.text]);
  const places = useMemo(() => readPlaces(state.text), [state.text]);

  // Only the flow itself is watched: a browser gives one server six requests at once, and every watch
  // holds one. What's inside it comes with it, and the rest is read again each time it moves.
  const inside = (kind: string) => groups.find((g) => g.kind === kind)?.things;
  // Only the first of each comes with it: when there's more of one, it's all read.
  const useAll = (kind: string) => {
    const cut = groups.find((g) => g.kind === kind)?.more;
    const all = useOnce(cut ? { at, kind, limit: 200 } : null, tick).seen?.groups.find((g) => g.kind === kind)?.things;
    return all ?? inside(kind);
  };
  const signals = useAll("signal");
  const wakes = useAll("wake");
  const steps = useAll("step");
  // A yes changes what waits without always changing the drawing.
  const [answered, setAnswered] = useState(0);
  const waiting = useOnce({ at: addressOf(space), kind: "waiting", limit: 200 }, tick + answered).seen?.groups.find((g) => g.kind === "waiting")?.things;

  // What waits for a yes in this flow, and at which box each one stands.
  const asks = useMemo(() => {
    const boxOf = new Map((steps ?? []).map((s) => [partsOfAddress(s.at).id, String(s.values?.find((v) => v.id === "box")?.value ?? "")]));
    return (waiting ?? []).filter((w) => w.waits && w.asks?.act === "go-on" && w.asks.on === at).map((w) => ({ thing: w, box: boxOf.get(String(w.asks?.input.item)) ?? "" }));
  }, [waiting, steps, at]);

  const phone = useMedia("(max-width: 767px)");
  // Nobody has put anything anywhere: on a narrow screen it reads downwards.
  const dir: Flow["dir"] = phone && !Object.keys(places).length ? "TD" : flow.dir;
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const onSize = useCallback((id: string, s: Size) => setSizes((was) => (was[id]?.w === s.w && was[id]?.h === s.h ? was : { ...was, [id]: s })), []);
  const [room, setRoom] = useState<Size>({ w: 0, h: 0 });
  const onRoom = useCallback((s: Size) => setRoom(s), []);
  const positions = useMemo(() => layout(flow, sizes, dir, places), [flow, sizes, dir, places]);
  const [view, setView] = useState<View | null>(embed?.view ?? null);
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [pick, setPick] = useState<Pick>(null);
  const [said, setSaid] = useState("");

  const edit = useCallback((change: (f: Flow) => Flow, key?: string) => drawing.edit(changed(drawing.get().text, change), key), [drawing]);

  // ---- trying it

  const [trying, setTrying] = useState<{ text: string; frame: number } | null>(null);
  const tried = useMemo(() => (trying ? tryFlow(readFlow(trying.text)) : null), [trying?.text]); // eslint-disable-line react-hooks/exhaustive-deps
  // A change ends the try: it was of another drawing.
  const running = trying?.text === state.text && tried !== null;
  const frames = tried?.frames.length ?? 0;
  const done = running && trying.frame >= frames - 1;
  useEffect(() => {
    if (!running || done) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setTrying((x) => (x ? { ...x, frame: still ? frames - 1 : x.frame + 1 } : x)), still ? 0 : 600);
    return () => window.clearTimeout(t);
  }, [running, done, trying?.frame, frames]);
  const frame = running ? tried.frames[Math.min(trying.frame, frames - 1)] : undefined;
  const startTry = () => {
    if (running) return setTrying(null);
    if (!tryFlow(flow)) return toast.show("Join two boxes first, then try it.");
    setPanel(null);
    setSelected(null);
    setTrying({ text: state.text, frame: 0 });
  };

  // ---- adding, joining, removing

  const center = (): Point => {
    const v = view ?? fitted(positions, sizes, room);
    return { x: Math.round((room.w / 2 - v.x) / v.z - 112), y: Math.round((room.h / 2 - v.y) / v.z - 60) };
  };
  // A new box goes where the lines put it, unless it was let go somewhere. Once anything has been put by
  // hand, a new one is put by hand too, under the box it follows.
  const add = (kind: BoxKind, more: Partial<Box>, after: string | null, world: Point | null) => {
    const box = newBox(flow, kind, more);
    const hand = Object.keys(places).length > 0;
    const from = after ? positions[after] : undefined;
    const beside = from ? (dir === "LR" ? { x: from.x + 312, y: from.y } : { x: from.x, y: from.y + (sizes[after ?? ""]?.h ?? 130) + 88 }) : null;
    const put = world ?? (hand ? (beside ?? center()) : null);
    drawing.edit(
      changed(
        drawing.get().text,
        (f) => (put && dir !== f.dir ? { ...addBox(f, box, after), dir } : addBox(f, box, after)),
        (p) => (put ? { ...p, [box.id]: { x: Math.round(put.x), y: Math.round(put.y) } } : p),
      ),
    );
    setSelected(box.id);
    setPick(null);
    setSaid(`Added ${KINDS[kind].says}${after ? ` after ${boxAt(flow, after)?.title ?? ""}` : ""}.`);
  };
  const remove = (id: string) => {
    const title = boxAt(flow, id)?.title ?? id;
    edit((f) => removeBox(f, id));
    setSelected(null);
    setPanel((p) => (p?.is === "box" && p.box === id ? null : p));
    setSaid(`Removed ${title}. Undo brings it back.`);
  };
  const move = (id: string, p: Point) => drawing.edit(changed(drawing.get().text, (f) => ({ ...f, dir }), (had) => ({ ...had, [id]: p })));

  // ---- turning it on and off

  const onText = textOf(thing, "on-text");
  const on = onText !== null;
  const redrawn = on && !sameRun(state.text, onText);
  const found = useMemo(() => troubles(flow), [flow]);
  const stops = found.filter((t) => t.stops);
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<Thing | null>(null);
  const [refused, setRefused] = useState("");
  const ask = async (act: string, input: (now: Thing) => Record<string, unknown>): Promise<Outcome | null> => {
    const can = thing.can?.find((c) => c.act === act);
    if (!can) {
      setRefused("That can't be done here right now.");
      return null;
    }
    setBusy(true);
    setRefused("");
    try {
      let r = await askFor({ id: askId(), space, can, on: at, input: input(thing) });
      if (r.was === "changed") r = await askFor({ id: askId(), space, can: r.can, on: at, input: input(thing) });
      if (r.was === "refused") setRefused(r.says);
      else if (r.was === "stale") setRefused(r.says);
      else if (r.was === "waiting") setPlan({ at: r.at, kind: "want", name: can.label, says: can.then, version: r.waits.digest, waits: r.waits });
      else if (r.was === "done") toast.show(r.says);
      return r;
    } catch (e) {
      setRefused(`${(e as Error).message} Nothing was done.`);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const openTurn = () => {
    setTrying(null);
    setPlan(null);
    setRefused("");
    setPanel({ is: "turn" });
  };
  const turnOn = async (l: Limits) => {
    if (busy) return;
    await drawing.flush();
    const { text, error } = drawing.get();
    if (error) return setRefused(error);
    await ask("turn-on", () => ({ text, a_day: l.a_day, spend: l.spend, until: l.until }));
  };
  // The offer to turn it on carries the drawing: after an edit it takes a moment to catch up.
  const offered = (thing.can?.find((c) => c.act === "turn-on")?.input as { properties?: { text?: { const?: string } } } | undefined)?.properties?.text?.const;
  const ready = !state.unsaved && offered === state.text;
  const limits: Limits = { a_day: numberIn(thing, "a-day") || 10, spend: thing.values?.some((v) => v.id === "spend") ? numberIn(thing, "spend") : 5, until: ((u) => (u && u >= localDay() ? u : addDays(localDay(), 30)))(textOf(thing, "until")) };

  // ---- saying what should happen

  const [words, setWords] = useState("");
  const [asked, setAsked] = useState<{ work: Address; words: string } | null>(null);
  const talk = thing.can?.find((c) => c.act === "describe");
  const tell = async () => {
    if (!talk || !words.trim() || busy) return;
    await drawing.flush();
    const { error } = drawing.get();
    if (error) return toast.show(error);
    setBusy(true);
    try {
      const said = words.trim();
      let r = await askFor({ id: askId(), space, can: talk, on: at, input: { words: said } });
      if (r.was === "changed") r = await askFor({ id: askId(), space, can: r.can, on: at, input: { words: said } });
      if (r.was === "done") {
        const work = workIn(r.says);
        if (work) setAsked({ work, words: said });
        else toast.show(r.says);
        setWords("");
      } else if (r.was === "waiting") {
        setWords("");
        setPlan({ at: r.at, kind: "want", name: talk.label, says: talk.then, version: r.waits.digest, waits: r.waits });
        setPanel({ is: "turn" });
      } else toast.show(r.was === "changed" ? "What this does has changed. Press it again." : r.says);
    } catch (e) {
      toast.show(`${(e as Error).message} Your words are still here.`);
    } finally {
      setBusy(false);
    }
  };

  // ---- words said yes to, which are theirs to post

  // Kept by Cofork until the person says they went out, so they're here after a reload and on any device.
  const posts = useMemo(() => (waiting ?? []).filter((w) => w.state?.id === "post" && w.links?.some((l) => l.as === "in" && l.to === at)), [waiting, at]);
  const sent = async (t: Thing, posted: boolean) => {
    const r = await sayPosted(space, t, posted);
    toast.show(r.says);
    if (r.done) setAnswered((n) => n + 1);
  };
  const settled = (s: Settled) => {
    setAnswered((n) => n + 1);
    if (!s.yes) toast.show("You said no. Nothing changed.");
    else if (typeof s.input.words !== "string") toast.show(s.says);
    const work = s.yes ? workIn(s.says) : null;
    if (work && typeof s.input.words === "string") setAsked({ work, words: s.input.words });
    // What's to be posted is at the foot of the drawing: nothing should cover it.
    if (s.yes && typeof s.input.words === "string") setPanel(null);
  };

  // Out to the map, from where the drawing sits now.
  const out = (v: View | null = view) => embed?.onOut(v ?? fitted(positions, sizes, room));

  // ---- keys

  useKeys((e) => {
    const typing = e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable]");
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !typing) {
      e.preventDefault();
      if (e.shiftKey) drawing.redo();
      else drawing.undo();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y" && !typing) {
      e.preventDefault();
      drawing.redo();
    } else if (e.key === "Escape" && !e.defaultPrevented && !typing) {
      if (running) setTrying(null);
      else if (panel) setPanel(null);
      else if (selected) setSelected(null);
      else out();
    }
  });

  // ---- what's drawn

  const sorts = useMemo(() => [...new Set([...Object.keys(SORTS), ...(signals ?? []).map((s) => String(s.values?.find((v) => v.id === "sort")?.value ?? "")).filter(Boolean)])], [signals]);
  const lines: Line[] = flow.links.map((l) => {
    const ifRule = l.rule !== null;
    const walked = running ? (tried.crossed[linkKey(l)] ?? 0) : 0;
    const share = l.rate !== null && l.rate < 100 ? `${l.guess ? "~" : ""}${Math.round(l.rate)}%` : "";
    return {
      link: l,
      says: l.tie ? "" : running ? (done && walked ? String(walked) : "") : ifRule ? (l.rule ?? "") : share,
      busy: !l.tie && (running ? (frame?.moved.includes(linkKey(l)) ?? false) : on && numberIn(thing, `been:${l.b}`) > 0),
    };
  });

  const card = (b: Box) => (
    <Card
      box={b}
      flow={flow}
      sorts={sorts}
      came={(signals ?? []).filter((s) => s.values?.some((v) => v.id === "sort" && v.value === b.sort)).length}
      here={numberIn(thing, `here:${b.id}`)}
      been={numberIn(thing, `been:${b.id}`)}
      paid={numberIn(thing, "paid")}
      tried={running ? { here: frame?.at[b.id] ?? 0, reached: done ? (tried.reached[b.id] ?? 0) : 0, took: (to) => (tried.crossed[linkKey(flow.links.find((l) => l.a === b.id && l.b === to) ?? { a: b.id, b: to, rate: null, guess: false, rule: null, tie: false })] ?? 0) } : null}
      troubles={running ? (done ? [troubleAt(tried, b.id)].filter(Boolean) : []) : found.filter((t) => t.box === b.id).map((t) => t.says)}
      asks={asks.filter((a) => a.box === b.id).length}
      working={inGroup(wakes, "box", b.id).filter((w) => w.state?.id === "taken" || w.state?.id === "open").length}
      onPatch={(patch, key) => edit((f) => patchBox(f, b.id, patch), key)}
      onRule={(to, rule) => edit((f) => ((l) => (l ? patchLink(f, l, { rule }) : f))(f.links.find((x) => !x.tie && x.a === b.id && x.b === to)))}
      onDelete={() => remove(b.id)}
      onOpen={() => setPanel({ is: "box", box: b.id })}
    />
  );

  // ---- the lists at a point

  const choices = (): Choice[] => {
    if (!pick || "line" in pick) return [];
    const after = pick.after ? boxAt(flow, pick.after) : undefined;
    const to = after && pick.join ? flow.boxes.filter((b) => b.id !== after.id && b.kind !== "signal" && !flow.links.some((l) => !l.tie && l.a === after.id && l.b === b.id)) : [];
    return [
      ...kindChoices((kind) => add(kind, {}, pick.after, pick.world)).filter((c) => !pick.after || c.id !== "signal"),
      ...to.map((b) => ({ id: `to:${b.id}`, label: `Join to “${b.title}”`, run: () => (edit((f) => join(f, after?.id ?? "", b.id)), setPick(null), setSaid(`Joined to ${b.title}.`)) })),
    ];
  };

  // ---- the tray: press to add after what's picked, or drag onto the canvas

  const [ghost, setGhost] = useState<{ label: string; x: number; y: number } | null>(null);
  const tray = (label: string, put: (after: string | null, world: Point | null) => void) => {
    const down = (e: Press<HTMLButtonElement>) => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      let far = false;
      const move = (x: PointerEvent) => {
        far ||= Math.hypot(x.clientX - e.clientX, x.clientY - e.clientY) > 6;
        if (far) setGhost({ label, x: x.clientX, y: x.clientY });
      };
      const up = (x: PointerEvent) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        setGhost(null);
        if (!far) return;
        const under = document.elementFromPoint(x.clientX, x.clientY);
        if (under?.closest("[data-tray]")) return;
        const over = under?.closest<HTMLElement>("[data-box]")?.dataset.box ?? null;
        const v = view ?? fitted(positions, sizes, room);
        setView(v);
        put(over, over ? null : { x: (x.clientX - v.x) / v.z - 112, y: (x.clientY - v.y) / v.z - 20 });
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    };
    // A drag ends somewhere else, so this is only ever a press.
    return { onPointerDown: down, onClick: () => put(selected, null) };
  };

  const name = (b: Box) => {
    const to = flow.links.filter((l) => l.a === b.id && !l.tie).map((l) => boxAt(flow, l.b)?.title ?? l.b);
    return `${KINDS[b.kind].says}: ${b.title}${b.job ? `, ${b.job}` : ""}${b.val !== null ? `, ${b.val}` : ""}. ${to.length ? `Then ${to.join(" or ")}.` : "Nothing follows."}`;
  };
  const faded = running && done ? (id: string) => !tried.reached[id] : null;
  const off = thing.can?.some((c) => c.act === "turn-off");
  const productName = nameOf(addressOf(space));
  const open = panel?.is === "box" ? boxAt(flow, panel.box) : undefined;
  // What's beside the drawing on a wide screen: the drawing and what's under it move over.
  const beside = panel !== null && (panel.is !== "box" || open !== undefined);
  // A narrow screen keeps the boxes behind one button.
  const [adding, setAdding] = useState(false);
  const icon = "size-9 bg-background shadow-card pointer-coarse:size-11";
  const pill = "h-9 bg-background px-3.5 text-foreground shadow-card pointer-coarse:h-11";

  return (
    <main className="canvas-fill relative h-full overflow-hidden">
      <h1 className="sr-only">{thing.name}</h1>
      <div className={cn("absolute inset-0", beside && "md:right-[25.5rem]")}>
      <Canvas
        boxes={flow.boxes}
        dir={dir}
        lines={lines}
        at={positions}
        sizes={sizes}
        onSize={onSize}
        view={view}
        room={room}
        onRoom={onRoom}
        onView={setView}
        selected={selected}
        onSelect={setSelected}
        onMove={move}
        onJoin={(a, b) => {
          edit((f) => join(f, a, b));
          setSaid(`Joined ${boxAt(flow, a)?.title ?? a} to ${boxAt(flow, b)?.title ?? b}.`);
        }}
        onAdd={(from, world, screen) => setPick({ at: screen, after: from, world, join: world === null })}
        onLine={(link, screen) => setPick({ at: screen, line: link })}
        onDelete={remove}
        name={name}
        faded={faded}
        {...(embed ? { onFar: out } : {})}
      >
        {card}
      </Canvas>
      </div>

      {/* On a phone the name has a line to itself, so it isn't cut to a few letters. */}
      <div className="pointer-events-none absolute inset-x-2 top-2 z-bar flex items-start gap-1.5 max-md:flex-wrap md:inset-x-3 md:top-3 [&>*]:pointer-events-auto">
        <nav aria-label="Where you are" className="flex h-9 min-w-0 items-center gap-1 rounded-full bg-background pr-3.5 pl-1 text-sm shadow-card pointer-coarse:h-11">
          <Button variant="ghost" size="icon" className="size-7 shrink-0 pointer-coarse:size-9" aria-label={embed ? "Back to the map" : `Back to ${productName}`} onClick={() => (embed ? out() : goTo(hashOf(addressOf(space))))}>
            <ChevronLeft />
          </Button>
          <span className="hidden max-w-32 truncate text-muted-foreground md:block">{productName}</span>
          <span aria-hidden="true" className="hidden text-muted-foreground md:block">/</span>
          <span className="truncate font-medium">{thing.name}</span>
          {thing.state && (
            <span className={cn("shrink-0 pl-1.5 text-xs max-md:hidden", thing.state.tone === "bad" ? "text-destructive" : thing.state.tone === "good" ? "text-success" : "text-muted-foreground")}>{thing.state.label}</span>
          )}
        </nav>
        <div className="flex-1 max-md:basis-full" />
        {!embed && (
          <Button variant="ghost" className={cn(pill, "max-md:hidden")} onClick={() => goTo("#/map")}>
            Map
          </Button>
        )}
        <Button variant="ghost" className={cn(pill, running && "bg-primary text-primary-foreground hover:bg-primary/85 hover:text-primary-foreground")} aria-pressed={running} onClick={startTry}>
          {running ? "Stop" : "Try it"}
        </Button>
        <Button variant="ghost" size="icon" className={icon} aria-label="Undo" disabled={!state.undo} onClick={() => drawing.undo()}>
          <Undo2 />
        </Button>
        <Button variant="ghost" size="icon" className={cn(icon, "max-md:hidden")} aria-label="Redo" disabled={!state.redo} onClick={() => drawing.redo()}>
          <Redo2 />
        </Button>
        <Button variant="ghost" size="icon" className={cn(icon, "max-md:hidden")} aria-label="Fit it all in" onClick={() => setView(null)}>
          <Maximize />
        </Button>
        <Button variant="ghost" className={cn(pill, "max-md:hidden")} aria-pressed={panel?.is === "text"} onClick={() => setPanel(panel?.is === "text" ? null : { is: "text" })}>
          As text
        </Button>
        <Menu>
          <MenuTrigger aria-label="More" className="grid size-9 shrink-0 place-items-center rounded-full bg-background text-muted-foreground shadow-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:size-11">
            <Ellipsis className="size-4" aria-hidden="true" />
          </MenuTrigger>
          <MenuContent align="end">
            {!embed && <MenuItem className="md:hidden" onClick={() => goTo("#/map")}>Map</MenuItem>}
            <MenuItem className="md:hidden" onClick={() => setPanel({ is: "text" })}>As text</MenuItem>
            <MenuItem className="md:hidden" onClick={() => setView(null)}>Fit it all in</MenuItem>
            <MenuItem className="md:hidden" disabled={!state.redo} onClick={() => drawing.redo()}>Redo</MenuItem>
            <MenuItem onClick={() => setPanel({ is: "also" })}>Also use on…</MenuItem>
            <MenuItem
              onClick={() => {
                setView(null);
                drawing.edit(changed(drawing.get().text, (f) => f, () => ({})));
              }}
            >
              Tidy up
            </MenuItem>
            {thing.can?.some((c) => c.act === "put-away") && (
              <MenuItem onClick={() => void ask("put-away", () => ({})).then((r) => r?.was === "done" && goTo(hashOf(addressOf(space))))}>Put it away</MenuItem>
            )}
          </MenuContent>
        </Menu>
        {off && (
          <Button variant="ghost" className={pill} aria-disabled={busy} onClick={() => void ask("turn-off", () => ({}))}>
            Turn off
          </Button>
        )}
        {(!on || redrawn) && (
          <Button className="h-9 shrink-0 shadow-card pointer-coarse:h-11" onClick={openTurn}>
            {on ? (
              <>
                <span className="max-md:hidden">Turn on the changes</span>
                <span className="md:hidden">Update</span>
              </>
            ) : (
              "Turn on"
            )}
          </Button>
        )}
      </div>

      <div className={cn("pointer-events-none absolute inset-x-2 bottom-2 z-bar mx-auto flex max-w-2xl flex-col items-center gap-2 md:bottom-3 [&>*]:pointer-events-auto", beside && "md:right-[25.5rem]")}>
        {running && (
          <p role="status" className="max-w-full rounded-tile bg-primary px-4 py-2 text-sm text-primary-foreground">
            {done ? summary(flow, tried) : `Day ${frame?.day ?? 1}. Twelve made-up people on their way.`}
          </p>
        )}
        {/* One at a time, so the drawing stays in view. */}
        {posts[0] && (
          <>
            {posts.length > 1 && <p className="rounded-full bg-background px-3 py-1 text-xs font-medium shadow-card">{posts.length} to post</p>}
            <PostIt
              key={posts[0].at}
              words={String(posts[0].values?.find((v) => v.id === "words")?.value ?? "")}
              url={((u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null))(posts[0].values?.find((v) => v.id === "url")?.value)}
              onSent={(posted) => posts[0] && void sent(posts[0], posted)}
            />
          </>
        )}
        {asked && <Drawn work={asked.work} words={asked.words} onClose={() => setAsked(null)} />}
        {(state.error || state.mine !== null) && (
          <div role="alert" className="flex max-w-full flex-wrap items-center gap-2 rounded-tile bg-background px-4 py-2 text-sm shadow-float ring-1 ring-border">
            {state.error ? (
              <>
                <span className="text-destructive">{state.error}</span>
                <Button size="sm" variant="secondary" onClick={() => void drawing.flush()}>Try again</Button>
              </>
            ) : (
              <>
                <span>{asked ? "Redrawn as you said." : "Someone else redrew this. You're seeing theirs."}</span>
                <Button size="sm" variant="secondary" onClick={() => drawing.edit(state.mine ?? state.text)}>{asked ? "Undo" : "Put mine back"}</Button>
                <Button size="sm" variant="ghost" onClick={() => drawing.keepTheirs()}>{asked ? "Keep it" : "Keep theirs"}</Button>
              </>
            )}
          </div>
        )}
        {!running && found.some((t) => t.box === null) && (
          <p className="max-w-full rounded-tile bg-background px-4 py-2 text-sm text-destructive shadow-card">{found.filter((t) => t.box === null).map((t) => t.says).join(" ")}</p>
        )}
        {!flow.boxes.length && <p className="rounded-tile bg-background px-4 py-2 text-sm shadow-card">Pick a box below to start.</p>}
        {!running && (!phone || adding || !talk) && (
          <div data-tray role="toolbar" aria-label="Add a box" onClick={() => setAdding(false)} className="flex max-w-full gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] max-md:max-h-60 max-md:flex-wrap max-md:justify-center max-md:overflow-y-auto max-md:rounded-panel max-md:bg-background max-md:p-2 max-md:shadow-float max-md:ring-1 max-md:ring-border">
            {Object.entries(AGENTS).map(([agent, job]) => (
              <button key={agent} type="button" {...tray(agent, (after, world) => add("agent", { title: agent, job }, after, world))} aria-label={`Add agent ${agent}: ${job}`} className={cn("h-9 shrink-0 cursor-grab touch-pan-x rounded-tl-none rounded-tr-tile rounded-br-tile rounded-bl-tile px-3 text-xs font-medium text-primary-foreground shadow-card outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11", tagOf(agent))}>
                {agent}
              </button>
            ))}
            {(Object.keys(BOXES) as BoxKind[]).filter((k) => k !== "agent").map((k) => (
              <button key={k} type="button" {...tray(KINDS[k].says, (after, world) => add(k, {}, k === "signal" ? null : after, world))} aria-label={`Add ${KINDS[k].says}: ${BOXES[k]}`} className="flex h-9 shrink-0 cursor-grab touch-pan-x items-center gap-1.5 rounded-full bg-background px-3 text-xs font-medium whitespace-nowrap shadow-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11">
                <span aria-hidden="true" className={cn("size-2 rounded-full", KINDS[k].dot)} />
                {KINDS[k].says}
              </button>
            ))}
          </div>
        )}
        {talk && !running && (
          <form
            className="flex w-full items-center gap-2 rounded-full bg-background py-1 pr-1 pl-1 md:pl-4 shadow-float ring-1 ring-border focus-within:ring-2 focus-within:ring-selection"
            onSubmit={(e) => {
              e.preventDefault();
              void tell();
            }}
          >
            <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 rounded-full md:hidden pointer-coarse:size-11" aria-label="Add a box" aria-expanded={adding} onClick={() => setAdding(!adding)}>
              <Plus className={cn("transition-transform", adding && "rotate-45")} />
            </Button>
            <input value={words} maxLength={500} onChange={(e) => setWords(e.target.value)} onFocus={() => setAdding(false)} aria-label="Say what should change" placeholder="Say what should change" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none pointer-coarse:h-11 pointer-coarse:text-base" />
            <Button type="submit" size="sm" variant="secondary" aria-disabled={!words.trim() || busy} className="aria-disabled:opacity-50 pointer-coarse:h-11">
              Change it
            </Button>
          </form>
        )}
      </div>

      {panel?.is === "also" && (
        <Side title="Also use on…" onClose={() => setPanel(null)}>
          <AlsoUse flow={{ at, name: thing.name }} drawn={async () => (await drawing.flush(), drawing.get())} />
        </Side>
      )}
      {panel?.is === "text" && (
        <Side title="As text" onClose={() => setPanel(null)}>
          <AsText text={state.text} onText={(t) => drawing.edit(t, "text")} />
        </Side>
      )}
      {panel?.is === "box" && open && (
        <Side title={open.title} onClose={() => setPanel(null)}>
          {asks.filter((a) => a.box === open.id).map((a) => (
            <Answer key={a.thing.at} thing={a.thing} onSettled={settled} />
          ))}
          {inGroup(wakes, "box", open.id).slice(0, 10).map((w) => (
            <section key={w.at} className="space-y-1 rounded-tile bg-surface p-3">
              <h3 className="text-sm font-medium wrap-anywhere">{w.name}</h3>
              <p className="text-xs wrap-anywhere text-muted-foreground">{w.says}</p>
              {(w.more ?? []).filter((m) => m.startsWith("The words:") || m.startsWith("Their words:")).map((m) => <p key={m} className="text-sm wrap-anywhere whitespace-pre-wrap">{m}</p>)}
            </section>
          ))}
          {inGroup(steps, "box", open.id).slice(0, 20).map((s) => (
            <Someone key={s.at} step={s} />
          ))}
          {!asks.some((a) => a.box === open.id) && !inGroup(wakes, "box", open.id).length && !inGroup(steps, "box", open.id).length && <p className="text-sm text-muted-foreground">Nothing is here now.</p>}
        </Side>
      )}
      {panel?.is === "turn" && (
        <Side title={plan?.name ?? (on ? "Turn on the changes" : "Turn it on")} onClose={() => (setPanel(null), setPlan(null))}>
          {plan ? (
            <Answer
              key={plan.at}
              thing={plan}
              onSettled={(s) => {
                setPlan(null);
                setPanel(null);
                settled(s);
              }}
            />
          ) : stops.length ? (
            <>
              <p className="text-sm">Before it can be turned on:</p>
              <ul className="space-y-2 text-sm">
                {stops.map((t) => (
                  <li key={`${t.box}${t.says}`}>{t.says}</li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">It acts on what happens from now on, inside these three limits. Cofork sends nothing.</p>
              <LimitsForm start={limits} busy={busy || !ready} onSend={(l) => ready && void turnOn(l)} />
              {!ready && <p role="status" className="text-xs text-muted-foreground">Saving your last change.</p>}
            </>
          )}
          <p role="alert" className="text-sm text-destructive empty:hidden">{refused}</p>
        </Side>
      )}

      {pick && !("line" in pick) && <Picker at={pick.at} label={pick.after ? `What comes after ${boxAt(flow, pick.after)?.title ?? ""}` : "Add a box"} choices={choices()} onClose={() => setPick(null)} />}
      {pick && "line" in pick && (() => {
        const l = flow.links.find((x) => !x.tie && x.a === pick.line.a && x.b === pick.line.b && x.rule === pick.line.rule);
        if (!l) return null;
        return (
          <Picker at={pick.at} label={`Line to ${boxAt(flow, l.b)?.title ?? l.b}`} onClose={() => setPick(null)} choices={[{ id: "remove", label: "Remove this line", run: () => (edit((f) => ((x) => (x ? removeLink(f, x) : f))(f.links.find((y) => !y.tie && y.a === l.a && y.b === l.b && y.rule === l.rule))), setPick(null), setSaid("Line removed.")) }]}>
            <form
              className="space-y-1 p-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                const typed = new FormData(e.currentTarget).get("v");
                const value = typeof typed === "string" ? typed.trim() : "";
                const rate = Number(value.replace("%", ""));
                edit((f) => ((x) => (x ? patchLink(f, x, l.rule !== null ? { rule: value || "otherwise" } : value && Number.isFinite(rate) ? { rate: Math.min(100, Math.max(0, rate)), guess: true } : { rate: 100, guess: false }) : f))(f.links.find((y) => !y.tie && y.a === l.a && y.b === l.b && y.rule === l.rule)));
                setPick(null);
              }}
            >
              <label className="block space-y-1 text-xs text-muted-foreground">
                {l.rule !== null ? "Go this way when" : "Of 100, how many go this way"}
                <input name="v" autoComplete="off" defaultValue={l.rule ?? (l.rate === 100 ? "" : String(l.rate ?? ""))} className="h-8 w-full rounded-item bg-surface px-2 text-sm text-foreground ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11 pointer-coarse:text-base" />
              </label>
            </form>
          </Picker>
        );
      })()}

      {ghost && (
        <div aria-hidden="true" className="pointer-events-none fixed z-toast rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground" style={{ left: ghost.x + 8, top: ghost.y + 8 }}>
          {ghost.label}
        </div>
      )}
      {/* The same drawing in words, for whoever isn't looking at it. */}
      <section aria-label="The flow in words" className="sr-only">
        <ol>
          {flowWords(flow).map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ol>
      </section>
      <Say>{said}</Say>
      <Toaster />
    </main>
  );
}
