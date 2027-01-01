// One business, as the thing it is (docs/adr/0060). What's here is the model Tract worked out, arranged
// for whatever you asked: say what you're after and the same parts move to answer it. Pick any part to
// change it, try it another way or take it out, and drag back through the days it's had. It's a client of
// the protocol like the rest of the app: everything here is a look, and everything done is an act.

import { ArrowUp, History, Minimize, X } from "lucide-react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { addressOf } from "@protocol/client.ts";
import type { Address } from "@protocol/types.ts";
import { addDays, fullDay } from "@core/dates.ts";
import type { Move } from "@core/moves.ts";
import { cash, folded, STANDS, type Model } from "@core/operating.ts";
import type { StepData } from "@core/path.ts";
import type { Offer, Viewed } from "@core/view.ts";
import { Say } from "@/components/patterns/Say";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useGestures, type View as Camera } from "@/flow/camera";
import { Drawn, workIn } from "@/flow/Drawn";
import { News } from "@/flow/News";
import { useWork } from "@/flow/useWork";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { note } from "@/lab/shell/ctx";
import { moveOf, receiptWords, sayChange, useLookAt, useNext, useOnceAt } from "@/lab/shell/data";
import { modalOpen } from "@/lib/focus";
import { inkOf } from "@/lib/ink";
import { nameOf, sayMine } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { Fig } from "./Figs";
import { Lines } from "./Lines";
import { PartNode, STAND, strip } from "./Parts";
import { Picked } from "./Picked";
import { arrange, PHONE } from "./places";
import { hear, worthAsking } from "./say";
import { Time, type Days } from "./Time";

const goTo = (hash: string): void => void (window.location.hash = hash);
interface Read {
  model: Model;
  days: Days;
}
// Room over the picture for what it says.
const TOP = { bare: 76, asked: 100 };

// `part`: the address was of a part, or of a step on one, so it opens with that close up.
export function Business({ space, words, part = null }: { space: string; words: string | null; part?: string | null }) {
  const now = useLookAt(addressOf(space, "business", "now"));
  const [day, setDay] = useState<string | null>(null);
  const then = useOnceAt(day ? addressOf(space, "business", day) : null);
  const view = useLookAt(words ? addressOf(space, "view", words) : null);
  useEffect(() => {
    document.title = `${nameOf(addressOf(space))} · Cofork`;
  }, [space, now.seen]);
  const read = now.seen?.thing?.data as unknown as Read | undefined;
  const past = then.seen?.thing?.data as unknown as Read | undefined;
  // What was there stays until what was asked for is here, so nothing blinks between two days.
  const [held, setHeld] = useState<Model | null>(null);
  const model = day ? (past?.model ?? held) : (read?.model ?? null);
  if (model && model !== held) setHeld(model);
  const viewed = (view.seen?.thing?.data as unknown as Viewed | undefined) ?? null;
  const [kept, setKept] = useState<Viewed | null>(null);
  if (viewed && viewed !== kept) setKept(viewed);
  if (!words && kept) setKept(null);
  const error = now.error ?? view.error;
  if (!read || !model)
    return (
      <div className="canvas-fill grid h-full place-items-center p-6" aria-busy={!error}>
        {error && (
          <div className="max-w-sm space-y-3 rounded-panel bg-background p-5 text-sm shadow-card">
            <p>{error.message}</p>
            <Button size="sm" variant="secondary" onClick={now.retry}>Try again</Button>
          </div>
        )}
      </div>
    );
  return <Place key={part ?? ""} space={space} words={words} part={part} model={model} now={read.model} days={read.days} day={day} onDay={setDay} viewed={words ? (viewed ?? kept) : null} problem={view.error && words ? view.error.message : ""} tick={now.tick} />;
}

interface PlaceProps {
  space: string;
  words: string | null;
  part: string | null;
  model: Model;
  now: Model;
  days: Days;
  day: string | null;
  onDay: (d: string | null) => void;
  viewed: Viewed | null;
  problem: string;
  tick: number;
}
function Place({ space, words, part: from, model: m, now, days, day, onDay, viewed, problem, tick }: PlaceProps) {
  const still = useReducedMotion() ?? false;
  const phone = useMedia("(max-width: 767px)");
  // Wide enough for a card beside the line, where it covers nothing.
  const big = useMedia("(min-width: 1280px)");
  const [back, setBack] = useState(false);
  const view = viewed?.view ?? null;
  const lens = view?.lens ?? "whole";
  const projected = view?.projected ?? null;
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const shown = useMemo(() => folded(m, opened), [m, opened]);
  const [picked, setPicked] = useState<string | null>(() => (from ? (shown.into.get(from) ?? m.parts.find((p) => p.id === from || p.steps.includes(from))?.id ?? null) : null));
  const part = shown.parts.find((p) => p.id === picked) ?? null;
  const said = (id: string): string => shown.into.get(id) ?? id;
  const best = lens === "across" ? ((name) => shown.parts.find((p) => p.kind === "loop" && p.name === name)?.id ?? null)(/^“(.+)” works best/.exec(view?.says ?? "")?.[1]) : null;
  const where = useMemo(() => arrange({ model: m, shown, view, phone, picked, others: viewed?.elsewhere.map((e) => e.space) ?? [], best }), [m, shown, view, phone, picked, viewed, best]);

  // ---- where it's seen from

  const stage = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0, foot: 200 });
  useEffect(() => {
    const r = new ResizeObserver(() => setRoom({ w: stage.current?.clientWidth ?? 0, h: stage.current?.clientHeight ?? 0, foot: foot.current?.offsetHeight ?? 0 }));
    for (const el of [stage.current, foot.current]) if (el) r.observe(el);
    return () => r.disconnect();
  }, []);
  const sides = big && room.w >= 960;
  // What's picked or said at the foot covers what it covers: the picture only makes way for the line itself.
  const [low, setLow] = useState(150);
  const top = words || day ? TOP.asked : TOP.bare;
  const fit = useMemo<Camera>(() => {
    const b = where.box;
    if (phone) {
      const z = Math.min(1.2, (room.w - 24) / PHONE) || 1;
      return { z, x: (room.w - PHONE * z) / 2, y: 20 - b.y * z };
    }
    const [w, h] = [room.w - 64, Math.max(200, room.h - top - low - 24)];
    const z = Math.max(0.35, Math.min(1.12, w / b.w, h / b.h)) || 1;
    return { z, x: room.w / 2 - (b.x + b.w / 2) * z, y: top + h / 2 - (b.y + b.h / 2) * z };
  }, [where.box, room, phone, low, top]);
  // Moved by hand, until what's shown is something else.
  const shape = `${words ?? ""} ${[...where.parts.keys()].join()}`;
  const [hand, setHand] = useState<{ shape: string; v: Camera } | null>(null);
  const moved = hand?.shape === shape && !phone ? hand.v : null;
  const cam = moved ?? fit;
  const g = useGestures(stage, { view: cam, onView: (v) => !phone && setHand({ shape, v }), min: 0.3, max: 2.2 });

  // ---- what's ready

  const [done, setDone] = useState(0);
  const moves = useNext(space, tick + done).moves;
  const [passed, setPassed] = useState<readonly string[]>([]);
  const move: Move | null = useMemo(() => moves.map(moveOf).find((x) => (x.press.length > 0 || x.open) && !passed.includes(x.id)) ?? null, [moves, passed]);
  const readyAt = move && !day ? said(m.parts.find((p) => p.at !== null && (p.at === move.change?.at || move.press.some((x) => x.is === "want" && x.on === p.at) || p.at === move.open))?.id ?? "") : "";
  const offer = viewed?.offers[0] && lens === "whole" ? viewed.offers[0] : null;

  // ---- saying and doing

  const [text, setText] = useState("");
  const line = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [aloud, setAloud] = useState("");
  const [asked, setAsked] = useState<{ work: Address; words: string } | null>(null);
  const work = useWork(asked?.work ?? null);
  const look = useCallback((id: string | null) => {
    setPicked(null);
    goTo(id ? hashOf(addressOf(space, "view", id)) : hashOf(addressOf(space)));
  }, [space]);
  const tell = (says: string, bad = false) => (note(says, bad), setAloud(says));
  const run = async (what: () => Promise<{ says: string; bad: boolean }>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const r = await what();
      tell(r.says, r.bad);
      setDone((n) => n + 1);
      return !r.bad;
    } catch (e) {
      tell(`${(e as Error).message} Nothing was done.`, true);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const act = (name: string, input: Record<string, unknown>, on?: string) =>
    run(async () => {
      const r = await sayMine({ space, act: name, input, ...(on ? { on } : {}) });
      const at = r.was === "done" ? workIn(r.says) : null;
      if (at) setAsked({ work: at, words: typeof input.words === "string" ? input.words : typeof input.ask === "string" ? input.ask : "another way" });
      return at ? { says: "Claude has it.", bad: false } : receiptWords(r);
    });
  const say = (typed: string) => {
    const h = hear(typed, now, picked);
    if (!h) return;
    if (day) onDay(null);
    if (h.is === "look") return setText(""), look(h.id);
    void (h.is === "branch" ? act("branch", h.input) : h.is === "draw" ? act("describe", { words: h.words }, h.on ?? undefined) : act("work", { ask: h.words })).then((ok) => {
      if (!ok) return;
      setText("");
      if (h.is === "branch") look("What are we trying");
    });
  };
  const press = (o: Offer) =>
    void run(() => sayChange({ change: o.change ?? undefined, press: o.press.map((p) => ({ is: "want" as const, space: o.space, act: p.act, input: p.input, ...(o.on ? { on: o.on } : {}) })) })).then((ok) => ok && o.space === space && look(null));
  const yes = (x: Move) => {
    if (!x.press.length) return x.open ? goTo(hashOf(x.open)) : undefined;
    setPassed((was) => [...was, x.id]);
    void run(() => sayChange(x)).then((ok) => !ok && setPassed((was) => was.filter((id) => id !== x.id)));
  };
  const no = (x: Move) => {
    setPassed((was) => [...was, x.id]);
    if (x.change) void sayMine({ space, act: "pass", on: x.change.at, input: { idea: x.change.id } }).catch(() => undefined);
  };
  const test = (step: StepData, t: { what: string; low: number; high: number }) =>
    run(async () => {
      const what = t.what.replace(/[.]+$/, "");
      const ask = `${what}. This is to get more people to “${step.label}”: I expect ${t.low} to ${t.high} in 100 to get there. Do what can be done without sending or publishing anything, and say what you did.`;
      const r = await sayMine({ space, act: "work", on: space, input: { ask: ask.slice(0, 1000) } });
      const work = r.was === "done" ? workIn(r.says) : null;
      const kept = receiptWords(await sayMine({ space, act: "expect", input: { step: step.id, ...t, until: addDays(now.day, 14), ...(work ? { work } : {}) } }));
      if (kept.bad) return kept;
      if (work) setAsked({ work, words: t.what });
      return { says: work ? "Claude has it. What comes is set beside what you expect." : "Kept. What comes is set beside what you expect.", bad: false };
    });
  const start = (w: string) => {
    setText(w);
    line.current?.focus();
  };

  // Escape lets go of what's picked, then of what was asked, before it leaves the business.
  useKeys(
    (e) => {
      if (modalOpen() || e.defaultPrevented) return;
      const typing = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>("input:not([type=range]),textarea") : null;
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) return e.preventDefault(), line.current?.focus();
      if (e.key !== "Escape") return;
      if (picked) return e.preventDefault(), setPicked(null);
      if (typing) return typing.blur();
      if (day) return e.preventDefault(), onDay(null);
      if (opened.size && !words) return e.preventDefault(), setOpened(new Set());
    },
    { capture: true },
  );

  const ink: CSSProperties & { "--ink": string } = { "--ink": inkOf(space) };
  const at = (id: string) => shown.parts.find((p) => p.id === id);
  const reached = projected?.reaches.map(said) ?? null;
  const card = part ? "part" : projected ? "what-if" : lens === "whole" && move && !day ? "ready" : null;
  const standings = STANDS.filter((s) => s !== "set" && s !== "counted" && (s === "projected" ? projected !== null : m.stands[s] > 0));
  const chip = "h-9 shrink-0 rounded-item bg-background px-3.5 text-sm whitespace-nowrap shadow-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11";
  // Only the line and the days are always there: measured alone, so a card never pushes the picture about.
  const base = useCallback((el: HTMLDivElement | null) => {
    if (!el) return undefined;
    const r = new ResizeObserver(() => setLow(el.offsetHeight));
    r.observe(el);
    return () => r.disconnect();
  }, []);

  const ready = card === "ready" && move && (
    <section aria-label="Ready for you" className="lab-rise flex w-full flex-wrap items-center gap-2.5 rounded-panel bg-background p-3.5 shadow-float ring-1 ring-border md:max-w-sm">
            <div className="min-w-48 flex-1"><h2 className="text-sm font-medium text-balance">{move.move}</h2><p className="line-clamp-3 text-sm text-muted-foreground max-md:hidden">{move.why}</p></div>
            <div className="flex gap-2">
              {move.change ? <Button size="sm" className="pointer-coarse:min-h-11" onClick={() => goTo(hashOf(move.change?.at ?? ""))}>See it drawn</Button> : <Button size="sm" aria-disabled={busy} className="pointer-coarse:min-h-11" onClick={() => yes(move)}>{move.label}</Button>}
              <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => no(move)}>{move.change ? "Not this" : "Later"}</Button>
            </div>
          </section>
  );
  const cards = (
    <>
      {card === "part" && part && <Picked key={part.id} p={part} m={m} busy={busy} past={day !== null} onClose={() => setPicked(null)} act={{ ask: (w) => say(w), say: (a, i, on) => void act(a, i, on).then((ok) => ok && setPicked(null)), open: (id) => (setOpened((was) => new Set([...was, id])), setPicked(null)), test: (s, t) => void test(s, t) }} />}
      {card === "what-if" && projected && (
          <section aria-label="What would happen" className="lab-rise w-full max-w-xl space-y-3 rounded-panel bg-background p-4 shadow-float ring-1 ring-border">
            <div>
              <h2 className="text-base leading-snug font-medium text-balance">{projected.says}</h2>
              <ul className="text-sm text-muted-foreground">{projected.rests.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
            {offer?.change && <News change={offer.change} />}
            <div className="flex flex-wrap items-center gap-2">
              {offer && <Button size="sm" aria-disabled={busy} className="pointer-coarse:min-h-11" onClick={() => press(offer)}>{offer.label}</Button>}
              <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => look(null)}>{offer ? "Not this" : "Back to how it is"}</Button>
              {offer && <p className="min-w-0 flex-1 text-xs text-muted-foreground">{offer.why}</p>}
            </div>
          </section>
        )}
      {ready}
    </>
  );
  // On the side away from what's picked. What would happen is told beside the money it changes.
  const slot = part ? where.parts.get(part.id) : undefined;
  const leftward = card === "what-if" || (card === "part" && slot !== undefined && slot.x + slot.w / 2 >= where.box.x + where.box.w / 2 - 1);
  const world = (
    <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`, transition: moved || still || phone ? undefined : "transform 500ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}>
      <AnimatePresence>
        {where.lines.length > 0 && <Lines key={`${lens} ${[...where.parts.keys()].join()}`} lines={where.lines} picked={picked} reached={reached} still={still} />}
      </AnimatePresence>
      <AnimatePresence>
        {[...where.parts].map(([id, slot]) => {
          const p = at(id);
          return p && <PartNode key={id} p={p} m={m} slot={slot} lens={lens} projected={projected} picked={picked === id} faint={reached !== null && !reached.includes(id)} holds={lens === "whole" && !projected && said(m.holds.part) === id} ready={lens === "whole" && !projected && readyAt === id && readyAt !== ""} still={still} onPick={() => setPicked(picked === id ? null : id)} />;
        })}
        {[...where.figs].map(([id, slot]) => <Fig key={id} id={id} slot={slot} m={m} v={viewed} aDay={cash(m.aDay)} still={still} busy={busy} act={{ ask: (w) => look(w), press, start, explore: (looking) => void act("explore", { looking }), pick: (id) => setPicked(said(id)), aim: (says) => void act("aim", { says }) }} />)}
      </AnimatePresence>
    </div>
  );

  return (
    <div className="canvas-fill relative h-full overflow-hidden" style={ink}>
      <h1 className="sr-only">{m.name}</h1>
      <div
        ref={stage}
        role="group"
        aria-label={`${m.name}, how it runs`}
        className={cn("absolute inset-0", phone ? "overflow-x-hidden overflow-y-auto overscroll-contain" : "cursor-grab touch-none active:cursor-grabbing")}
        data-scroll={phone ? "" : undefined}
        onPointerDownCapture={phone ? undefined : g.finger}
        onPointerDown={(e) => {
          if (phone || e.button !== 0 || (e.target as HTMLElement).closest("button,a,input")) return;
          const from = g.now.current;
          g.follow(e, (x) => g.apply({ ...from, x: from.x + x.clientX - e.clientX, y: from.y + x.clientY - e.clientY }), (_, far) => !far && setPicked(null));
        }}
      >
        {room.w > 0 && (phone ? <div className="relative" style={{ paddingTop: 96, height: where.box.h * fit.z + 120 + room.foot }}><div className="relative">{world}</div></div> : world)}
      </div>

      <div className="pointer-events-none absolute inset-x-2 top-2 z-bar flex items-start gap-1.5 md:inset-x-3 md:top-3 [&>*]:pointer-events-auto">
        <div className="flex max-w-lg min-w-0 items-start gap-2 rounded-tile bg-background py-2 pr-2 pl-3 shadow-card">
          <div role="status" className="min-w-0">
            {words && <p className="truncate text-xs text-muted-foreground">{(view?.words ?? words).replace(/^[a-z]+(:[^~]*)?~/, "")}</p>}
            <p className="text-base leading-snug font-medium text-balance">{problem || (day ? `How it stood on ${fullDay(day)}` : words && !view ? "Working it out" : (view?.says ?? m.holds.says))}</p>
            <p className="line-clamp-2 text-sm text-muted-foreground empty:hidden">{day ? "The price and the words are today's." : projected || problem ? "" : (view ? view.because : m.holds.why)[0]}</p>
          </div>
          {(words || day) && (
            <Button variant="ghost" size="icon" aria-label="Back to all of it" className="size-8 shrink-0 pointer-coarse:size-11" onClick={() => (onDay(null), look(null))}><X /></Button>
          )}
        </div>
        <div className="flex-1" />
        {moved && (
          <Tooltip label="See all of it"><Button variant="ghost" size="icon" aria-label="See all of it" className="bg-background shadow-card pointer-coarse:size-11" onClick={() => setHand(null)}><Minimize /></Button></Tooltip>
        )}
      </div>

      {!phone && standings.length > 0 && !(sides && card) && (
        <ul aria-label="What numbers stand on" className="pointer-events-none absolute right-3 bottom-3 z-bar space-y-1 text-xs text-muted-foreground max-lg:hidden">
          {standings.map((s) => <li key={s} className="flex items-center gap-2"><span className={cn("h-2.5 w-5 rounded-full", strip({ v: 1, unit: "", is: s, from: "" }))} />{STAND[s]}</li>)}
        </ul>
      )}

      {sides && card && (
        <div key={card} className={cn("absolute bottom-3 z-bar max-h-[calc(100%-7rem)] w-80 overflow-y-auto rounded-panel shadow-float", leftward ? "left-3" : "right-3")} data-scroll="">{cards}</div>
      )}

      <div ref={foot} className={cn("pointer-events-none absolute bottom-0 z-bar mx-auto flex max-w-2xl flex-col items-center gap-2 px-2 pb-2 transition-[left,right] duration-200 motion-reduce:transition-none", sides && card ? (leftward ? "right-3 left-86" : "right-86 left-3") : "inset-x-0", "max-md:bg-linear-to-t max-md:from-canvas max-md:from-70% max-md:to-canvas/0 max-md:pt-4 md:bottom-3 xl:max-w-xl [&>*]:pointer-events-auto")}>
        {asked && <Drawn work={asked.work} thing={work.thing} words={asked.words} onClose={() => setAsked(null)} />}
        {!sides && cards}
        <div ref={base} className="flex w-full flex-col items-center gap-2">
          {!part && !(phone && card) && (
            <div role="group" aria-label="Ask it" className="flex w-full gap-1.5 overflow-x-auto p-1 pr-8 [mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)] [scrollbar-width:none]">
              {worthAsking(now).filter((w) => w !== words).map((w) => <button key={w} type="button" className={chip} onClick={() => say(w)}>{w}</button>)}
            </div>
          )}
          <form
            className="flex w-full items-center gap-2 rounded-item bg-background p-1 pl-4 shadow-float ring-1 ring-border focus-within:ring-2 focus-within:ring-selection"
            onSubmit={(e) => {
              e.preventDefault();
              say(text);
            }}
          >
            <input ref={line} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} aria-label="Say what you're after, or what should change" placeholder={part ? (part.kind === "loop" ? `Change “${part.name}”` : part.kind === "price" ? "Make it something else" : `Say something about ${part.name.charAt(0).toLowerCase()}${part.name.slice(1)}`) : phone ? "Say what you're after" : "Say what you're after, or what should change"} className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none pointer-coarse:h-11 pointer-coarse:text-base" />
            {phone && days.days.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label="Go back in time" aria-expanded={back || day !== null} className="size-11 shrink-0" onClick={() => (setBack(!back), day && onDay(null))}><History /></Button>}
            <Button type="submit" size="icon" variant={card ? "secondary" : "default"} aria-label="Go" aria-disabled={!text.trim() || busy} className="size-10 shrink-0 aria-disabled:opacity-50 pointer-coarse:size-11"><ArrowUp /></Button>
          </form>
          {(!phone || back || day) && <Time days={days} day={day} unit={m.unit} onDay={(d) => (d && words && look(null), onDay(d))} />}
        </div>
      </div>
      {/* The same business in words, for whoever isn't looking at it. */}
      <section aria-label="How it goes, in words" className="sr-only">
        <ul>
          {m.ties.filter((t) => t.n.v !== null && t.is !== "shapes").map((t) => <li key={`${t.a}${t.b}${t.is}`}>{m.parts.find((p) => p.id === t.a)?.name} to {m.parts.find((p) => p.id === t.b)?.name}: {t.n.v} {t.says}</li>)}
          {m.rounds.map((r) => <li key={r.parts.join()}>{r.says}</li>)}
        </ul>
      </section>
      <Say>{aloud}</Say>
      <Toaster />
    </div>
  );
}
