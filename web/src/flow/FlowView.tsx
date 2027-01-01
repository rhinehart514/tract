// The screen for one flow, which for a business is the business itself: every step a tile you can see all
// at once, or a card up close, with what moves through it moving. Say what should change and it changes,
// run it and watch what your guesses come to, and turn it on for real. It's a client of the protocol like
// the rest of the app (docs/adr/0042, 0059): what's here is `look`, every change to the drawing is a
// `draw`, and turning it on is an act with a yes.

import { Ellipsis, Maximize, Minimize, Plus, Undo2 } from "lucide-react";
import { animate } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as Press } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address, Group, Thing } from "@protocol/types.ts";
import { addDays, localDay } from "@core/dates.ts";
import { boxAt, BOXES, dollars, filled, flowWords, linkKey, LISTED, outs, readFlow, troubles, type Box, type BoxKind, type Flow, type Link } from "@core/flow.ts";
import { SORTS } from "@core/signals.ts";
import { Say } from "@/components/patterns/Say";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { toast, Toaster } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { moveOf, receiptWords, sayChange, useNext } from "@/lab/shell/data";
import { askFor, askId, nameOf, placeQuery, sayMine, useLook, useOnce, type Outcome } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Answer, type Settled } from "@/now/Answer";
import { Heard } from "@/now/Heard";
import { PostIt, sayPosted } from "@/now/PostIt";
import { hashOf } from "@/now/where";
import { AlsoUse } from "./AlsoUse";
import { Canvas, type Line, type Point } from "./Canvas";
import { Card } from "./Card";
import { newIn } from "./Mini";
import { News } from "./News";
import { addBox, AGENTS, changed, join, newBox, patchBox, patchLink, removeBox, removeLink, sameRun, over } from "./edit";
import { Drawn, workIn } from "./Drawn";
import { drawingFor, textOf } from "./held";
import { LetterPanel, ListPanel } from "./Inside";
import { factsOf, useLists } from "./lists";
import { KINDS, Mark, Tile, ruleSays } from "./looks";
import { AsText, kindChoices, LimitsForm, Picker, Side, type Choice, type Limits } from "./Panels";
import { readPlaces } from "./places";
import { shapeOfRun } from "./practice";
import { putIn, said as understood } from "./said";
import { suggestions } from "./suggest";
import type { Drawing } from "./sync";
import { summary, troubleAt, tryFlow, whoWent, worth, wrongWith } from "./try";
import { usePractice } from "./usePractice";
import { useReveal } from "./useReveal";
import { ALL, useStage } from "./useStage";
import { going as workGoing, useWork } from "./useWork";

const goTo = (hash: string): void => void (window.location.hash = hash);
const numberIn = (t: Thing | null | undefined, id: string): number => {
  const v = t?.values?.find((x) => x.id === id)?.value;
  return typeof v === "number" ? v : 0;
};
const inGroup = (things: Thing[] | undefined, id: string, value: string): Thing[] => (things ?? []).filter((t) => t.values?.some((v) => v.id === id && v.value === value));

// Its name is said here only where nothing above it says so.
export function FlowView({ at, named = false }: { at: Address; named?: boolean }) {
  const { space } = partsOfAddress(at);
  const { seen, error, retry, tick } = useLook(placeQuery(at));
  const thing = seen?.thing ?? null;
  const drawing = thing && textOf(thing) !== null ? drawingFor(thing) : null;
  useEffect(() => {
    document.title = `${named ? nameOf(addressOf(space)) : (thing?.name ?? "Flow")} · Cofork`;
  }, [thing?.name, named, space]);
  if (seen && thing && drawing) return <Board key={at} at={at} thing={thing} groups={seen.groups} tick={tick} drawing={drawing} named={named} />;
  return (
    <div className="canvas-fill grid h-full place-items-center p-6" aria-busy={!error}>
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
    </div>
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

// A number that runs up to what it is.
function Count({ to }: { to: number }) {
  const el = useRef<HTMLSpanElement>(null);
  const was = useRef(0);
  // Said once by React, and by the run after that.
  const [from] = useState(() => dollars(0));
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const run = animate(was.current, to, { duration: still ? 0 : 0.6, ease: "easeOut", onUpdate: (v) => ((was.current = v), el.current && (el.current.textContent = dollars(Math.round(v)))) });
    return () => run.stop();
  }, [to]);
  return <span ref={el}>{from}</span>;
}

function Board({ at, thing, groups, tick, drawing, named }: { named: boolean; at: Address; thing: Thing; groups: Group[]; tick: number; drawing: Drawing }) {
  const { space } = partsOfAddress(at);
  const state = useSyncExternalStore(drawing.subscribe, drawing.get);
  const held = textOf(thing) ?? "";
  useEffect(() => drawing.heard({ text: held, version: thing.version }), [drawing, held, thing.version]);
  // Leaving says whatever hasn't been said yet.
  useEffect(() => () => void drawing.flush(), [drawing]);

  // The text can't be unreadable here: Tract refuses one that is, and so does the text panel.
  const flow = useMemo<Flow>(() => {
    try {
      return readFlow(state.text);
    } catch {
      return { dir: "LR", boxes: [], links: [] };
    }
  }, [state.text]);
  const places = useMemo(() => readPlaces(state.text), [state.text]);
  const on = textOf(thing, "on-text") !== null;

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
  const holding = useMemo(() => [...new Set(flow.boxes.flatMap((b) => (b.sort === LISTED && b.holds ? [b.holds] : [])))], [flow]);
  const lists = useLists(space, holding, tick);
  const row = lists.get(holding[0] ?? "")?.rows[0];
  const facts = useMemo(() => factsOf(row), [row]);

  // What waits for a yes in this flow, and at which box each one stands.
  const asks = useMemo(() => {
    const boxOf = new Map((steps ?? []).map((s) => [partsOfAddress(s.at).id, String(s.values?.find((v) => v.id === "box")?.value ?? "")]));
    return (waiting ?? []).filter((w) => w.waits && w.asks?.act === "go-on" && w.asks.on === at).map((w) => ({ thing: w, box: boxOf.get(String(w.asks?.input.item)) ?? "" }));
  }, [waiting, steps, at]);

  // ---- what's drawn, and where it's seen from

  const [asked, setAsked] = useState<{ work: Address; words: string } | null>(null);
  const work = useWork(asked?.work ?? null);
  // While Claude writes, each box goes on as its line is finished.
  // A change that's ready is drawn where it would go, while the drawing is still the one it was made for.
  const moves = useNext(space, tick + answered).moves;
  const [passed, setPassed] = useState<readonly string[]>([]);
  const offer = useMemo(() => moves.map(moveOf).find((m) => m.change?.at === at && m.change.id !== "changed" && m.change.was === state.text && !passed.includes(m.change.id)) ?? null, [moves, at, state.text, passed]);
  const offering = offer?.change && !asked ? offer.change : null;
  const made = useMemo(() => {
    if (!offering) return null;
    const now = readFlow(offering.text);
    return offering.drops.length ? { flow, fresh: null, drops: offering.drops } : { flow: now, fresh: newIn(now, flow), drops: [] as string[] };
  }, [offering, flow]);
  const drawn = useMemo(() => (work.sketch ? over(flow, work.sketch) : (made?.flow ?? flow)), [flow, work.sketch, made]);
  const { shown, latest, building, show } = useReveal(drawn, "all");
  const seenFlow = useMemo<Flow>(() => ({ ...drawn, boxes: drawn.boxes.filter((b) => shown.has(b.id)), links: drawn.links.filter((l) => shown.has(l.a) && shown.has(l.b)) }), [drawn, shown]);

  const phone = useMedia("(max-width: 767px)");
  // Nobody has put anything anywhere: on a narrow screen it reads downwards.
  const dir: Flow["dir"] = phone && !Object.keys(places).length ? "TD" : flow.dir;
  const ids = seenFlow.boxes.map((b) => b.id);
  const { sizes, onSize, room, onRoom, cards, at: positions, cam, setCam, fits, tiles, view, hold, look, glide } = useStage({ drawn, ids, dir, places, phone });

  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [pick, setPick] = useState<Pick>(null);
  const [said, setSaid] = useState("");
  // What just happened, on the line at the top until something else does.
  const [line, setLine] = useState("");
  const tell = (says: string) => (setSaid(says), setLine(says));

  const edit = useCallback((change: (f: Flow) => Flow, key?: string) => drawing.edit(changed(drawing.get().text, change), key), [drawing]);

  // Being built: look at each one as it arrives, then at all of it.
  const wasBuilding = useRef(false);
  useEffect(() => {
    if (building) {
      wasBuilding.current = true;
      if (latest) look({ is: "on", ids: [latest, ...drawn.links.filter((l) => l.b === latest).map((l) => l.a).slice(0, 1)] });
      return;
    }
    if (!wasBuilding.current) return;
    const t = window.setTimeout(() => {
      wasBuilding.current = false;
      look(ALL);
    }, 500);
    return () => window.clearTimeout(t);
  }, [building, latest, drawn.links, look]);

  // ---- running it in practice

  const counts = useMemo(() => Object.fromEntries(flow.boxes.flatMap((b) => ((n) => (n ? [[b.id, n]] : []))(lists.get(b.holds ?? "")?.total ?? 0))), [flow, lists]);
  const tried = useMemo(() => tryFlow(flow, counts), [flow, counts]);
  const practice = usePractice({
    // On a phone, where it stops for a yes is all there is room for. On anything wider it's in view already.
    onLook: (near, stopped) => (!stopped || phone) && look({ is: "on", ids: near }),
    onEnd: () => look(ALL),
  });
  const { run, stop } = practice;
  // Once it's over, a new price or a new guess changes what it came to where it stands. Anything else
  // that changed makes it another drawing, which hasn't been run.
  const same = run !== null && (run.text === state.text || (run.done && run.shape === shapeOfRun(flow)));
  useEffect(() => {
    if (run && !same) stop();
  }, [run, same, stop]);
  const going = same && !run.done;
  const ran = same && run.done ? tried : null;
  const [everRan, setEverRan] = useState(false);
  const came = ran ? worth(flow, ran.paid) : null;
  const play = () => {
    if (going) return stop();
    if (!tried) return toast.show("Join two boxes first, then run it.");
    setPanel(null);
    setSelected(null);
    setLine("");
    setCam({ is: "on", ids: [] });
    setEverRan(true);
    practice.start(flow, state.text, tried, facts);
  };

  // ---- what really moves, while it's on

  const been = useRef<Record<string, number> | null>(null);
  const [live, setLive] = useState<Record<string, { n: number; run: string }>>({});
  useEffect(() => {
    const now = Object.fromEntries(flow.boxes.map((b) => [b.id, numberIn(thing, `been:${b.id}`)]));
    const was = been.current;
    been.current = now;
    if (!was) return;
    const trips = flow.links.flatMap((l) => {
      const more = (now[l.b] ?? 0) - (was[l.b] ?? 0);
      // Which way they came isn't said: the first box that has had somebody is as near as it gets.
      const from = flow.links.find((x) => !x.tie && x.b === l.b && (now[x.a] ?? 0) > 0);
      return !l.tie && more > 0 && from === l ? [[linkKey(l), { n: more, run: `live ${now[l.b]}` }] as const] : [];
    });
    if (trips.length) setLive(Object.fromEntries(trips));
  }, [thing, flow]);

  // ---- adding, joining, removing

  // A new box goes where the lines put it, unless it was let go somewhere. Once anything has been put by
  // hand, a new one is put by hand too, under the box it follows.
  const add = (kind: BoxKind, more: Partial<Box>, after: string | null, world: Point | null) => {
    const box = newBox(flow, kind, more);
    const hand = Object.keys(places).length > 0;
    const from = after ? cards[after] : undefined;
    const beside = from ? (dir === "LR" ? { x: from.x + 312, y: from.y } : { x: from.x, y: from.y + (sizes[after ?? ""]?.h ?? 130) + 88 }) : null;
    const low = Math.max(0, ...Object.entries(cards).map(([id, p]) => p.y + (sizes[id]?.h ?? 130)));
    const put = world ?? (hand ? (beside ?? { x: Math.min(0, ...Object.values(cards).map((p) => p.x)), y: low + 40 }) : null);
    show([box.id]);
    drawing.edit(
      changed(
        drawing.get().text,
        (f) => (put && dir !== f.dir ? { ...addBox(f, box, after), dir } : addBox(f, box, after)),
        (p) => (put ? { ...p, [box.id]: { x: Math.round(put.x), y: Math.round(put.y) } } : p),
      ),
    );
    setSelected(box.id);
    setPick(null);
    // Put down by hand, nothing moves under them. Anything else is looked at where it landed.
    if (!world) setCam({ is: "on", ids: [...(after ? [after] : []), box.id] });
    tell(`Added ${KINDS[kind].says}${after ? ` after ${boxAt(flow, after)?.title ?? ""}` : ""}.`);
  };
  const remove = (id: string) => {
    const title = boxAt(flow, id)?.title ?? id;
    edit((f) => removeBox(f, id));
    setSelected(null);
    setPanel((p) => (p?.is === "box" && p.box === id ? null : p));
    tell(`Removed ${title}. Undo brings it back.`);
  };
  const move = (id: string, p: Point) => drawing.edit(changed(drawing.get().text, (f) => ({ ...f, dir }), (had) => ({ ...had, [id]: p })));
  const undo = () => (drawing.undo(), setLine("Put back."), setCam(ALL));
  const enter = (id: string) => {
    setSelected(id);
    setCam({ is: "on", ids: [id, ...outs(flow, id).slice(0, 1).map((l) => l.b)] });
  };
  // Steps worth putting on a line, by what they're for.
  const putIns = (l: Link): Choice[] =>
    (
      [
        ["yes", "Ask me first", {}],
        ["wait", "Wait a day", { title: "Give it a day", val: 1 }],
        ["agent", "Check each one", { title: "Checker", job: "Check each one is still right before it goes on", asks: false }],
        ["agent", "Find out more", { title: "Finder", job: "Find the owner's name and one true thing about them", asks: false }],
      ] as [BoxKind, string, Partial<Box>][]
    ).map(([kind, label, more]) => ({
      id: label,
      label,
      dot: KINDS[kind].dot,
      run: () => {
        const box = newBox(flow, kind, more);
        edit((f) => ((x) => (x ? putIn(f, x, box) : f))(f.links.find((y) => !y.tie && y.a === l.a && y.b === l.b && y.rule === l.rule)));
        setPick(null);
        setSelected(box.id);
        setCam({ is: "on", ids: [l.a, box.id] });
        tell(kind === "yes" ? "It stops there and asks you." : "It's in. Run it to see it work.");
      },
    }));

  // ---- turning it on and off

  const onText = textOf(thing, "on-text");
  const redrawn = onText !== null && !sameRun(state.text, onText);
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
    stop();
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

  const writing = asked !== null && workGoing(work.thing);
  const [words, setWords] = useState("");
  const typing = useRef<HTMLInputElement>(null);
  const talk = thing.can?.find((c) => c.act === "describe");
  const build = async (typed: string) => {
    const saying = typed.trim();
    if (!saying || busy) return;
    // Small changes need nobody: they're made as you press Enter.
    const at1 = understood(saying, flow);
    if (at1) {
      setWords("");
      if ("act" in at1) return at1.act === "run" ? play() : at1.act === "undo" ? undo() : (drawing.redo(), setLine("Done again."));
      setCam({ is: "on", ids: at1.focus ? [at1.focus] : [] });
      const grew = at1.flow.boxes.length > flow.boxes.length;
      edit(() => at1.flow);
      tell(at1.says);
      if (!grew) window.setTimeout(() => look(ALL), 1400);
      return;
    }
    // It draws over what's here now: a second one started from the same place would undo the first.
    if (writing) return toast.show("Claude is still on the last one. Your words are here for when it's done.");
    if (!talk) return toast.show("That takes an agent, and none can draw here yet.");
    await drawing.flush();
    const { error } = drawing.get();
    if (error) return toast.show(error);
    setBusy(true);
    stop();
    try {
      let r = await askFor({ id: askId(), space, can: talk, on: at, input: { words: saying } });
      if (r.was === "changed") r = await askFor({ id: askId(), space, can: r.can, on: at, input: { words: saying } });
      if (r.was === "done") {
        const made = workIn(r.says);
        if (made) {
          setAsked({ work: made, words: saying });
          setLine("");
          setCam((c) => (c.is === "held" ? ALL : c));
        } else toast.show(r.says);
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
  // Done and on the canvas: what it says about it goes on the line, and its box goes.
  const answer = work.thing?.state?.id === "done" ? work.thing.says : "";
  const landed = asked !== null && answer !== "" && state.mine !== null;
  useEffect(() => {
    if (!landed) return;
    const t = window.setTimeout(() => {
      setLine(answer);
      drawing.keepTheirs();
      setAsked(null);
    });
    return () => window.clearTimeout(t);
  }, [landed, answer, drawing]);

  // What couldn't be drawn is still theirs: the words come back to change or try again.
  const close = () => {
    if (asked && work.thing?.state?.id !== "done") setWords((now) => now || asked.words);
    setAsked(null);
  };

  // ---- the change that's ready

  const take = async () => {
    if (!offer || !offering || busy) return;
    setBusy(true);
    // Drawn like anything they'd draw themselves, so undo takes it back.
    drawing.edit(offering.text);
    tell(offer.move);
    try {
      await drawing.flush();
      const { error } = drawing.get();
      const r = error ? { says: error, bad: true } : await sayChange(offer, offer.press.filter((p) => p.is === "want" && p.act === "turn-on"));
      if (r.bad) toast.show(r.says);
      else if (offer.press.some((p) => p.is === "want" && p.act === "turn-on")) setLine("It's in, and running inside the same limits.");
      else setLine("It's in. Nothing runs until you turn it on.");
    } catch (e) {
      toast.show(`${(e as Error).message} It's drawn, and the old one is still running.`);
    } finally {
      setBusy(false);
      setAnswered((n) => n + 1);
    }
  };
  const leave = () => {
    if (!offering) return;
    const { id } = offering;
    setPassed((was) => [...was, id]);
    void sayMine({ space, act: "pass", on: at, input: { idea: id } }).then(
      (r) => (r.was === "done" ? setAnswered((n) => n + 1) : toast.show(receiptWords(r).says)),
      (e: Error) => toast.show(e.message),
    );
  };

  // ---- words said yes to, which are theirs to post

  // Kept by Tract until the person says they went out, so they're here after a reload and on any device.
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

  // ---- keys

  // One thing at a time: nothing is offered over practice, an open panel or words to post.
  const showing = offer && offering && !same && !panel && !pick && !posts.length && !building ? offer : null;
  useKeys((e) => {
    const inField = e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable]");
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && key === "k") {
      e.preventDefault();
      typing.current?.focus();
    } else if (showing && !inField && !e.metaKey && !e.ctrlKey && !e.altKey && (key === "y" || key === "n")) {
      e.preventDefault();
      if (key === "y") void take();
      else leave();
    } else if ((e.metaKey || e.ctrlKey) && key === "z" && !inField) {
      e.preventDefault();
      if (e.shiftKey) drawing.redo();
      else undo();
    } else if ((e.metaKey || e.ctrlKey) && key === "y" && !inField) {
      e.preventDefault();
      drawing.redo();
    } else if (e.key === "Escape" && !e.defaultPrevented && !inField) {
      // One step back at a time, and out of the business only once there's nothing left to close.
      if (going) stop();
      else if (panel) setPanel(null);
      else if (selected) setSelected(null);
      else if (cam.is !== "all") setCam(ALL);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  });

  // ---- what's drawn

  const sorts = useMemo(() => [...new Set([...Object.keys(SORTS).filter((s) => s !== LISTED), ...(signals ?? []).map((s) => String(s.values?.find((v) => v.id === "sort")?.value ?? "")).filter((s) => s && s !== LISTED)])], [signals]);
  const lines: Line[] = seenFlow.links.map((l) => {
    const key = linkKey(l);
    const walked = ran ? (ran.crossed[key] ?? 0) : 0;
    const share = l.rate !== null && l.rate < 100 ? `${l.guess ? "~" : ""}${Math.round(l.rate)}%` : "";
    return {
      link: l,
      says: l.tie ? "" : ran ? (walked ? String(walked) : "") : l.rule !== null ? ruleSays(l.rule) : share,
      busy: !l.tie && on && !same && inGroup(wakes, "box", l.b).some((w) => w.state?.id === "taken"),
      moving: same ? run.moving[key] : live[key],
      walked: !l.tie && (same ? (ran ? walked > 0 : run.walked.includes(key)) : on && numberIn(thing, `been:${l.b}`) > 0 && numberIn(thing, `been:${l.a}`) > 0),
    };
  });
  const countAt = (id: string): number | null => (same ? (ran ? (ran.reached[id] ?? 0) : (run.counts[id] ?? null)) : on ? numberIn(thing, `been:${id}`) || null : null);

  const face = (b: Box) => {
    if (tiles) return <Tile box={b} flow={flow} count={countAt(b.id)} down={dir === "TD"} zoom={view.z} />;
    const list = lists.get(b.holds ?? "");
    return (
      <Card
        box={b}
        flow={drawn}
        sorts={sorts}
        came={(signals ?? []).filter((s) => s.values?.some((v) => v.id === "sort" && v.value === b.sort)).length}
        here={numberIn(thing, `here:${b.id}`)}
        been={numberIn(thing, `been:${b.id}`)}
        paid={numberIn(thing, "paid")}
        run={same ? { count: countAt(b.id) ?? 0, waits: run.waits.includes(b.id), typed: run.typed[b.id] ?? null, took: ran ? (to) => flow.links.filter((l) => !l.tie && l.a === b.id && l.b === to).reduce((n, l) => n + (ran.crossed[linkKey(l)] ?? 0), 0) : null } : null}
        troubles={ran ? [troubleAt(ran, b.id)].filter(Boolean) : found.filter((t) => t.box === b.id && !(b.sort === LISTED && !b.holds)).map((t) => t.says)}
        asks={asks.filter((a) => a.box === b.id).length}
        working={inGroup(wakes, "box", b.id).filter((w) => w.state?.id === "taken" || w.state?.id === "open").length}
        list={list ? { total: list.total, names: list.rows.slice(0, 3).map((r) => r.name) } : b.holds ? { total: 0, names: [] } : null}
        letter={b.says ? filled(flow, b.says, facts) : null}
        onPatch={(patch, key) => edit((f) => patchBox(f, b.id, patch), key)}
        onRule={(to, rule) => edit((f) => ((l) => (l ? patchLink(f, l, { rule }) : f))(f.links.find((x) => !x.tie && x.a === b.id && x.b === to)))}
        onShare={(to, rate) => edit((f) => ((l) => (l ? patchLink(f, l, { rate, guess: true }) : f))(f.links.find((x) => !x.tie && x.a === b.id && x.b === to)), `share:${b.id}>${to}`)}
        onDelete={() => remove(b.id)}
        onOpen={() => setPanel({ is: "box", box: b.id })}
        onYes={() => practice.yes(b.id)}
      />
    );
  };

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

  const stage = useRef<HTMLDivElement>(null);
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
        const r = stage.current?.getBoundingClientRect();
        // Let go over tiles, it goes where the lines put it: their places aren't the cards' places.
        put(over, over || tiles ? null : { x: (x.clientX - (r?.left ?? 0) - view.x) / view.z - 112, y: (x.clientY - (r?.top ?? 0) - view.y) / view.z - 20 });
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    };
    // A drag ends somewhere else, so this is only ever a press.
    return { onPointerDown: down, onClick: () => put(selected, null) };
  };

  const name = (b: Box) => {
    const to = flow.links.filter((l) => l.a === b.id && !l.tie).map((l) => boxAt(flow, l.b)?.title ?? l.b);
    const n = countAt(b.id);
    return `${KINDS[b.kind].says}: ${b.title}${b.job ? `, ${b.job}` : ""}${b.val !== null ? `, ${b.val}` : ""}. ${n !== null ? `${n} got here${same ? " in practice" : ""}. ` : ""}${to.length ? `Then ${to.join(" or ")}.` : "Nothing follows."}`;
  };
  const off = thing.can?.some((c) => c.act === "turn-off");
  const open = panel?.is === "box" ? boxAt(flow, panel.box) : undefined;
  // What's beside the drawing on a wide screen: the drawing and what's under it move over.
  const beside = panel !== null && (panel.is !== "box" || open !== undefined);
  // The boxes themselves are behind one button: saying it is quicker.
  const [adding, setAdding] = useState(false);
  const icon = "size-9 bg-background shadow-card pointer-coarse:size-11";
  const pill = "h-9 bg-background px-3.5 text-foreground shadow-card pointer-coarse:h-11";

  const asking = going && run.waits.length > 0;
  const lineNow = writing
    ? ""
    : going
      ? asking
        ? "It stops here for your yes. In practice nothing is sent."
        : "Practice. Nothing is sent."
      : ran && came
        ? (wrongWith(flow, ran) ?? (came.money ? `If ${came.buyers} of ${whoWent(ran)} say yes. Change anything and watch it move.` : summary(flow, ran)))
        : line || (on ? (thing.state?.label ?? "On") : (stops.find((t) => t.box === null)?.says ?? `${thing.state?.label ?? "Only a drawing"}. Nothing runs yet.`));
  const real = on && !same ? numberIn(thing, "amount") : 0;
  const money = came?.money ? { n: came.money, says: `${came.per ? `${came.per}, ` : ""}if your guesses are right` } : real ? { n: real, says: "came in" } : null;
  const next = suggestions(flow);
  // One thing to press next: run it, say yes, then turn it on.
  const ready1 = everRan && ran !== null && !stops.length && (!on || redrawn);
  const chip = "h-9 shrink-0 rounded-item bg-background px-3.5 text-sm whitespace-nowrap shadow-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11";

  return (
    <div className="canvas-fill relative h-full overflow-hidden">
      <h1 className="sr-only">{thing.name}</h1>
      <div ref={stage} className={cn("absolute inset-0", beside && "md:right-[25.5rem]")}>
        <Canvas
          boxes={seenFlow.boxes}
          dir={dir}
          lines={lines}
          at={positions}
          sizes={sizes}
          onSize={onSize}
          view={view}
          room={room}
          onRoom={onRoom}
          onView={hold}
          selected={selected}
          onSelect={setSelected}
          onMove={move}
          onJoin={(a, b) => {
            edit((f) => join(f, a, b));
            tell(`Joined ${boxAt(flow, a)?.title ?? a} to ${boxAt(flow, b)?.title ?? b}.`);
          }}
          onAdd={(from, world, screen) => setPick({ at: screen, after: from, world, join: world === null })}
          onLine={(link, screen) => setPick({ at: screen, line: link })}
          onDelete={remove}
          name={name}
          faded={ran ? (id) => !ran.reached[id] : made?.drops.length ? (id) => made.drops.includes(id) : null}
          fresh={made?.fresh ?? null}
          tiles={tiles}
          glide={glide}
          onEnter={enter}
          onPast={(way, id) => (way === "out" ? setCam(ALL) : id && enter(id))}
          ring={(id) => (same && run.waits.includes(id) ? "waits" : same && run.busy.includes(id) ? "busy" : !same && asks.some((a) => a.box === id) ? "waits" : !same && inGroup(wakes, "box", id).some((w) => w.state?.id === "taken") ? "busy" : null)}
        >
          {face}
        </Canvas>
      </div>

      <div className={cn("pointer-events-none absolute inset-x-2 top-2 z-bar flex items-start gap-1.5 max-md:flex-wrap md:inset-x-3 md:top-3 [&>*]:pointer-events-auto", beside && "md:right-[25.5rem]")}>
        <div className="min-w-0 max-w-md rounded-tile bg-background px-3 py-2 text-sm shadow-card max-md:order-last max-md:flex-1">
          {named && <p className="truncate font-medium">{thing.name}</p>}
          <p role="status" className="line-clamp-3 text-muted-foreground max-md:line-clamp-2">{lineNow || (writing ? "Claude is drawing." : "")}</p>
        </div>
        <div className="flex-1 max-md:hidden" />
        {money && (
          <div className="shrink-0 rounded-tile bg-background px-3 py-1.5 text-right shadow-card max-md:order-last">
            <p className="text-2xl leading-tight font-medium tracking-tight tabular-nums"><Count to={money.n} /></p>
            <p className="text-xs text-muted-foreground">{money.says}</p>
          </div>
        )}
        <div className="flex gap-1.5 max-md:ml-auto max-md:w-full max-md:justify-end">
          <Tooltip label="Undo" keys="⌘Z">
            <Button variant="ghost" size="icon" className={cn(icon, !state.undo && "max-md:hidden")} aria-label="Undo" disabled={!state.undo} onClick={undo}>
              <Undo2 />
            </Button>
          </Tooltip>
          {!(cam.is === "all" && fits) && (
            <Tooltip label={tiles ? "Look closer" : "See all of it"}>
              <Button variant="ghost" size="icon" className={icon} aria-label={tiles ? "Look closer" : "See all of it"} onClick={() => (tiles ? ((id) => id !== undefined && enter(id))(selected ?? ids[0]) : setCam(ALL))}>
                {tiles ? <Maximize /> : <Minimize />}
              </Button>
            </Tooltip>
          )}
          <Menu>
            <MenuTrigger aria-label="More" className="grid size-9 shrink-0 place-items-center rounded-item bg-background text-muted-foreground shadow-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:size-11">
              <Ellipsis className="size-4" aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem disabled={!state.redo} onClick={() => drawing.redo()}>Redo</MenuItem>
              <MenuItem onClick={() => setPanel({ is: "text" })}>As text</MenuItem>
              <MenuItem onClick={() => setPanel({ is: "also" })}>Also use on…</MenuItem>
              <MenuItem
                onClick={() => {
                  setCam(ALL);
                  drawing.edit(changed(drawing.get().text, (f) => f, () => ({})));
                }}
              >
                Tidy up
              </MenuItem>
              <MenuItem onClick={() => goTo(hashOf(addressOf(space, "flow", "new")))}>Draw another</MenuItem>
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
            <Button variant={ready1 ? "default" : "ghost"} className={ready1 ? "h-9 shrink-0 shadow-card pointer-coarse:h-11" : pill} onClick={openTurn}>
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
      </div>

      <div className={cn("pointer-events-none absolute inset-x-2 bottom-2 z-bar mx-auto flex max-w-2xl flex-col items-center gap-2 md:bottom-3 [&>*]:pointer-events-auto", beside && "md:right-[25.5rem]")}>
        {/* One at a time, so the drawing stays in view. */}
        {posts[0] && (
          <>
            {posts.length > 1 && <p className="rounded-item bg-background px-3 py-1 text-xs font-medium shadow-card">{posts.length} to post</p>}
            <PostIt
              key={posts[0].at}
              words={String(posts[0].values?.find((v) => v.id === "words")?.value ?? "")}
              url={((u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null))(posts[0].values?.find((v) => v.id === "url")?.value)}
              onSent={(posted) => posts[0] && void sent(posts[0], posted)}
            />
          </>
        )}
        {asked && <Drawn work={asked.work} thing={work.thing} words={asked.words} onClose={close} />}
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
        {adding && (
          <div data-tray role="toolbar" aria-label="Add a box" onClick={() => setAdding(false)} className="flex max-h-60 w-full flex-wrap justify-center gap-1.5 overflow-y-auto rounded-panel bg-background p-2 shadow-float ring-1 ring-border">
            {Object.entries(AGENTS).map(([agent, job]) => (
              <button key={agent} type="button" {...tray(agent, (after, world) => add("agent", { title: agent, job }, after, world))} aria-label={`Add agent ${agent}: ${job}`} className="flex h-9 shrink-0 cursor-grab touch-pan-x items-center gap-2 rounded-item bg-background pr-3 pl-1 text-xs font-medium ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11">
                <Mark box={newBox(flow, "agent", { title: agent, job })} flow={flow} className="size-7 rounded-full" />
                {agent}
              </button>
            ))}
            {(Object.keys(BOXES) as BoxKind[]).filter((k) => k !== "agent").map((k) => (
              <button key={k} type="button" {...tray(KINDS[k].says, (after, world) => add(k, {}, k === "signal" ? null : after, world))} aria-label={`Add ${KINDS[k].says}: ${BOXES[k]}`} className="flex h-9 shrink-0 cursor-grab touch-pan-x items-center gap-2 rounded-item bg-background pr-3 pl-1 text-xs font-medium whitespace-nowrap ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11">
                <Mark box={newBox(flow, k)} flow={flow} className="size-7 rounded-full" />
                {KINDS[k].says}
              </button>
            ))}
          </div>
        )}
        {showing && !adding && (
          <section aria-label="A change that's ready" className="w-full max-w-xl space-y-2.5 rounded-panel bg-background p-3.5 shadow-float ring-1 ring-border">
            <div className="space-y-0.5">
              <h2 className="text-sm font-medium text-balance">{showing.move}</h2>
              <p className="text-sm text-muted-foreground">{showing.why}</p>
            </div>
            {showing.change && <News change={showing.change} />}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" aria-disabled={busy} className="pointer-coarse:min-h-11" onClick={() => void take()}>{showing.label}</Button>
              <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={leave}>Not this</Button>
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">{showing.change?.keeps}</p>
            </div>
          </section>
        )}
        {!writing && !adding && !showing && (
          <div role="group" aria-label="What to try next" className="flex w-full gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] md:justify-center">
            {/* The card has its own, when it can be seen. */}
            {asking && (phone || tiles || cam.is === "held" || run.waits.length > 1) ? (
              <Button className="h-9 shrink-0 shadow-card pointer-coarse:h-11" onClick={() => practice.yes()}>{run.waits.length === 1 ? `Say yes to ${(run.counts[run.waits[0] ?? ""] ?? 0).toLocaleString()}` : "Say yes to all"}</Button>
            ) : null}
            {going ? (
              <button type="button" className={chip} onClick={stop}>Stop</button>
            ) : (
              <>
                {/* Words written for somebody come before anything else there is to try. */}
                {asks.length > 0 && <Button className="h-9 shrink-0 shadow-card pointer-coarse:h-11" onClick={() => setPanel({ is: "box", box: asks[0]?.box ?? "" })}>{asks.length === 1 ? "Read the one that's ready" : `Read the ${asks.length} that are ready`}</Button>}
                {flow.links.length > 0 && <Button variant={ready1 || on ? "ghost" : "default"} className={ready1 || on ? pill : "h-9 shrink-0 shadow-card pointer-coarse:h-11"} onClick={play}>{same ? "Run it again" : on ? "Practice run" : "Run it"}</Button>}
                {!flow.boxes.length && <p className={cn(chip, "flex items-center")}>Say what you want to sell, or press + for a box.</p>}
                {next.map((w) => (
                  <button key={w} type="button" className={chip} onClick={() => void build(w)}>{w}</button>
                ))}
                {holding.length + flow.boxes.filter((b) => b.sort === LISTED).length > 0 && (
                  <button type="button" className={chip} onClick={() => (setWords("Also sell to "), typing.current?.focus())}>Also sell to…</button>
                )}
              </>
            )}
          </div>
        )}
        <form
          className="flex w-full items-center gap-2 rounded-panel bg-background p-1 shadow-float ring-1 ring-border focus-within:ring-2 focus-within:ring-selection"
          onSubmit={(e) => {
            e.preventDefault();
            void build(words);
          }}
        >
          <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 rounded-full pointer-coarse:size-11" aria-label="Add a box" aria-expanded={adding} onClick={() => setAdding(!adding)}>
            <Plus className={cn("transition-transform", adding && "rotate-45")} />
          </Button>
          <input ref={typing} value={words} maxLength={500} onChange={(e) => setWords(e.target.value)} onFocus={() => setAdding(false)} aria-label="Say what should change" placeholder="Say what should change" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none pointer-coarse:h-11 pointer-coarse:text-base" />
          <Button type="submit" size="sm" variant="secondary" aria-disabled={!words.trim() || busy} className="aria-disabled:opacity-50 pointer-coarse:h-11">
            Build
          </Button>
        </form>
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
          {open.kind === "signal" && open.sort === LISTED && <ListPanel key={open.id} space={space} flowAt={at} box={open} list={lists.get(open.holds ?? "") ?? null} saved={() => drawing.flush()} onHold={(holds) => edit((f) => patchBox(f, open.id, { holds }))} />}
          {open.kind === "agent" && !asks.some((a) => a.box === open.id) && <LetterPanel key={open.id} flow={flow} box={open} facts={facts} real={row !== undefined} onSays={(says) => edit((f) => patchBox(f, open.id, { says }), `says:${open.id}`)} />}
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
          {!(open.kind === "agent" || open.sort === LISTED) && !asks.some((a) => a.box === open.id) && !inGroup(wakes, "box", open.id).length && !inGroup(steps, "box", open.id).length && <p className="text-sm text-muted-foreground">Nothing is here now.</p>}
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
              <p className="text-sm text-muted-foreground">It acts on what happens from now on, inside these three limits. Tract sends nothing.</p>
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
          <Picker at={pick.at} label={`Put a step before ${boxAt(flow, l.b)?.title ?? l.b}`} onClose={() => setPick(null)} choices={[...putIns(l), { id: "remove", label: "Remove this line", run: () => (edit((f) => ((x) => (x ? removeLink(f, x) : f))(f.links.find((y) => !y.tie && y.a === l.a && y.b === l.b && y.rule === l.rule))), setPick(null), setSaid("Line removed.")) }]}>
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
        <div aria-hidden="true" className="pointer-events-none fixed z-toast rounded-item bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground" style={{ left: ghost.x + 8, top: ghost.y + 8 }}>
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
    </div>
  );
}
