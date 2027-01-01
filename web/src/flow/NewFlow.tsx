// The way in: say what you want to sell and watch it being drawn, or start from one that's already drawn.
// It's the business's first screen until it has a drawing, and where another one starts after that.
// Nothing runs until it's turned on.

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { addressOf } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { readFlow, type Flow } from "@core/flow.ts";
import { STARTERS } from "@core/starters.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toast";
import { useMedia } from "@/hooks/useMedia";
import { askFor, askId, nameOf, placeQuery, useLook, useOnce } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { Answer } from "@/now/Answer";
import { useModel } from "@/business/useModel";
import { Canvas } from "./Canvas";
import { Drawn, workIn } from "./Drawn";
import { takeBegun } from "./begun";
import { KINDS, Mark, ruleSays, Tile } from "./looks";
import { useReveal } from "./useReveal";
import { ALL, useStage } from "./useStage";
import { useWork } from "./useWork";

const BLANK = { id: "blank", name: "New flow", says: "One box to start from. Add what should follow.", text: `flowchart LR\n  when(["signal: Someone signs up / signup"])` };

// A name and an id nothing here has, so picking one twice never redraws the first.
export const freeName = (name: string, taken: readonly string[]): { id: string; name: string } => {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56) || "flow";
  for (let n = 1; ; n++) {
    const next = n === 1 ? name : `${name} ${n}`;
    const id = slug(next) === "new" ? "new-flow" : slug(next);
    if (!taken.includes(id)) return { id, name: next };
  }
};

const nothing = () => undefined;

// It being drawn, to watch and not to touch: it's the real one's to change, once it's kept.
function Building({ flow, over }: { flow: Flow; over: () => void }) {
  const phone = useMedia("(max-width: 767px)");
  const dir: Flow["dir"] = phone ? "TD" : flow.dir;
  const { shown, latest, building } = useReveal(flow, "none");
  const places = useMemo(() => ({}), []);
  const boxes = flow.boxes.filter((b) => shown.has(b.id));
  const stage = useStage({ drawn: flow, ids: boxes.map((b) => b.id), dir, places, phone });
  const { look } = stage;
  useEffect(() => {
    if (building && latest) look({ is: "on", ids: [latest, ...flow.links.filter((l) => l.b === latest).map((l) => l.a).slice(0, 1)] });
  }, [building, latest, flow.links, look]);
  useEffect(() => {
    if (building || !flow.boxes.length) return;
    const t = window.setTimeout(() => (look(ALL), over()), 450);
    return () => window.clearTimeout(t);
  }, [building, flow.boxes.length, look, over]);
  return (
    <div inert className="absolute inset-0 [&_[data-box]>button]:hidden [&_[data-line]]:hidden">
      <Canvas
        boxes={boxes}
        dir={dir}
        lines={flow.links.filter((l) => shown.has(l.a) && shown.has(l.b)).map((link) => ({ link, says: ruleSays(link.rule ?? ""), busy: false }))}
        at={stage.at}
        sizes={stage.sizes}
        onSize={stage.onSize}
        view={stage.view}
        room={stage.room}
        onRoom={stage.onRoom}
        onView={nothing}
        selected={null}
        onSelect={nothing}
        onMove={nothing}
        onJoin={nothing}
        onAdd={nothing}
        onLine={nothing}
        onDelete={nothing}
        name={(b) => `${KINDS[b.kind].says}: ${b.title}`}
        faded={null}
        tiles={stage.tiles}
        glide={stage.glide}
      >
        {(b) =>
          stage.tiles ? (
            <Tile box={b} flow={flow} count={null} down={dir === "TD"} zoom={stage.view.z} />
          ) : (
            <div className="space-y-2 p-2.5">
              <div className="flex min-h-8 items-center gap-2">
                <Mark box={b} flow={flow} />
                <p className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{b.title}</p>
              </div>
              {(b.says ?? b.job) && <p className="line-clamp-5 text-xs wrap-anywhere whitespace-pre-wrap text-muted-foreground">{b.says ?? b.job}</p>}
              {b.val !== null && <p className="text-2xl font-medium tracking-tight tabular-nums">{b.kind === "price" ? `$${b.val}` : b.val}</p>}
            </div>
          )
        }
      </Canvas>
    </div>
  );
}

export function NewFlow({ space, onStart }: { space: string; onStart?: () => void }) {
  const at = addressOf(space);
  const { seen, error, retry } = useLook(placeQuery(at));
  const flows = useOnce({ at, kind: "flow", limit: 200 }).seen?.groups.find((g) => g.kind === "flow")?.things ?? [];
  const product = seen?.thing;
  // A business can have numbers before it has a drawing, and they're worth seeing first.
  const counted = useModel(space).model?.path.steps.some((s) => s.number) ?? false;
  const draw = product?.can?.find((c) => c.act === "draw");
  const tell = product?.can?.find((c) => c.act === "describe");
  const [words, setWords] = useState("");
  // Asked of an agent: what was said, its work, and the flows there were before.
  const [asked, setAsked] = useState<{ work: Address; words: string; had: string[] } | null>(null);
  const [plan, setPlan] = useState<Thing | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const can = tell !== undefined;
  useEffect(() => {
    if (can) box.current?.focus();
  }, [can]);
  const here = seen?.groups.find((g) => g.kind === "flow")?.things ?? [];
  const work = useWork(asked?.work ?? null);
  // What's been written stays up until the real one is there to take its place.
  const [kept, setKept] = useState<Flow | null>(null);
  if (work.sketch && work.sketch !== kept) setKept(work.sketch);
  const [watched, setWatched] = useState(false);
  const over = useCallback(() => setWatched(true), []);
  // The one it drew opens by itself, once you've seen it drawn.
  const landed = asked ? here.find((t) => !asked.had.includes(t.at)) : undefined;
  const there = useOnce(landed ? placeQuery(landed.at) : null).seen !== null;
  useEffect(() => {
    if (landed && there && (!kept || watched)) window.location.replace(hashOf(landed.at));
  }, [landed, there, kept, watched]);
  // What couldn't be drawn is still theirs: the words come back to change or try again.
  const close = () => {
    if (asked && work.thing?.state?.id !== "done") setWords((now) => now || asked.words);
    setAsked(null);
  };
  const had = () => [...here, ...flows].map((t) => t.at);
  const started = (says: string, mine: { words: string; had: string[] }): boolean => {
    const work = workIn(says);
    if (!work) return false;
    setAsked({ work, ...mine });
    setKept(null);
    setWatched(false);
    setWords("");
    return true;
  };
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const first = !here.length && !flows.some((f) => f.state?.label !== "Put away");
  useEffect(() => {
    document.title = `${first ? nameOf(at) : "Something new"} · Cofork`;
  }, [first, at]);
  const say = async (typed = words) => {
    if (!tell || !typed.trim() || busy) return;
    setBusy(true);
    setNote("");
    setAsked(null);
    const mine = { words: typed.trim(), had: had() };
    onStart?.();
    try {
      let r = await askFor({ id: askId(), space, can: tell, on: at, input: { words: mine.words } });
      if (r.was === "changed") r = await askFor({ id: askId(), space, can: r.can, on: at, input: { words: mine.words } });
      if (r.was === "waiting") setPlan({ at: r.at, kind: "want", name: tell.label, says: tell.then, version: r.waits.digest, waits: r.waits });
      else if (r.was !== "done") setNote(r.was === "changed" ? "What this does has changed. Press it again." : r.says);
      else if (!started(r.says, mine)) setNote(r.says);
    } catch (e) {
      setNote(`${(e as Error).message} Your words are still here.`);
    }
    setBusy(false);
  };
  // Started with a sentence: that's what it sells, so it's drawn without being asked again.
  const begin = useEffectEvent(() => {
    const words = takeBegun(space);
    if (!words) return;
    setWords(words);
    void say(words);
  });
  useEffect(() => {
    if (!can) return;
    const t = window.setTimeout(begin);
    return () => window.clearTimeout(t);
  }, [can]);
  const start = async (s: (typeof STARTERS)[number]) => {
    if (!draw || busy) return;
    setBusy(true);
    setNote("");
    const made = freeName(s.name, flows.map((f) => f.at.split("/").at(-1) ?? ""));
    const say = (can: typeof draw) => askFor({ id: askId(), space, can, on: at, input: { ...made, text: s.text } });
    try {
      let r = await say(draw);
      if (r.was === "changed") r = await say(r.can);
      // The new one's address replaces this list, so Back goes to the product.
      if (r.was === "done") return window.location.replace(hashOf(addressOf(space, "flow", made.id)));
      setNote(r.was === "refused" || r.was === "stale" ? r.says : "It wasn't taken. Try again.");
    } catch (e) {
      setNote(`${(e as Error).message} Nothing was drawn.`);
    }
    setBusy(false);
  };
  if (asked && kept)
    return (
      <div className="canvas-fill relative h-full overflow-hidden">
        <h1 className="sr-only">Being drawn</h1>
        <Building flow={kept} over={over} />
        <div className="absolute inset-x-2 bottom-2 z-bar flex justify-center md:bottom-3">
          <Drawn work={asked.work} thing={work.thing} words={asked.words} onClose={close} />
        </div>
      </div>
    );
  return (
    <div className="canvas-fill h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6 sm:py-16">
        <div className="space-y-1">
          <h1 className="text-2xl font-medium tracking-tight text-balance">{first ? `What does ${nameOf(at)} sell, and to whom?` : "What should happen next?"}</h1>
          <p className="text-sm text-muted-foreground">Say it in a sentence and watch it get built. Nothing runs until you turn it on.</p>
          {first && counted && <a href={hashOf(addressOf(space, "business", "now"))} className="inline-block rounded-item text-sm underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-3">See what's counted so far</a>}
        </div>
        <p role="alert" className="text-sm text-destructive empty:hidden">{note || (error && !seen ? error.message : seen && !draw ? "Flows can't be drawn here yet." : "")}</p>
        {error && !seen && (
          <Button size="sm" variant="secondary" onClick={retry}>Try again</Button>
        )}
        {!seen && !error && <Skeleton className="h-40 rounded-panel" />}
        {tell && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void say();
            }}
            className="space-y-2 rounded-panel bg-background p-3 shadow-float ring-1 ring-border focus-within:ring-2 focus-within:ring-selection"
          >
            <textarea
              ref={box}
              rows={3}
              maxLength={500}
              value={words}
              onChange={(e) => (setWords(e.target.value), onStart?.())}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), void say())}
              aria-label="What should happen"
              placeholder={first ? "A weekly lunch box for small offices, $89 a month" : "When someone cancels, find out why and draft a reply"}
              className="block w-full resize-none bg-transparent px-1 text-lg leading-snug outline-none"
            />
            <div className="flex justify-end">
              <Button type="submit" aria-disabled={!words.trim() || busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">
                Build it
              </Button>
            </div>
          </form>
        )}
        {plan && (
          <Answer
            key={plan.at}
            thing={plan}
            onSettled={(s) => {
              setPlan(null);
              if (s.yes && !started(s.says, { words: typeof s.input.words === "string" ? s.input.words : "", had: had() })) setNote(s.says);
            }}
          />
        )}
        {asked && <Drawn work={asked.work} thing={work.thing} words={asked.words} onClose={close} />}
        {draw && <h2 className="pt-2 text-sm text-muted-foreground">Or start from one of these and change anything</h2>}
        {draw && (
          <ul className="grid gap-3 sm:grid-cols-2" aria-busy={busy}>
            {[...STARTERS, BLANK].map((s) => (
              <li key={s.id}>
                <button type="button" aria-disabled={busy} onClick={() => void start(s)} className="flex h-full w-full flex-col gap-1 rounded-panel bg-background p-4 text-left shadow-card outline-none hover:ring-2 hover:ring-selection focus-visible:ring-2 focus-visible:ring-selection">
                  <span className="mb-1.5 flex gap-1" aria-hidden="true">
                    {((f) => f.boxes.slice(0, 7).map((b) => <Mark key={b.id} box={b} flow={f} className="size-6" />))(readFlow(s.text))}
                  </span>
                  <span className="text-sm font-medium">{s.name}</span>
                  <span className="text-xs text-muted-foreground">{s.says}</span>
                  <span className="mt-auto pt-2 text-xs text-muted-foreground tabular-nums">{readFlow(s.text).boxes.length === 1 ? "1 box" : `${readFlow(s.text).boxes.length} boxes`}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Toaster />
    </div>
  );
}
