// Home (docs/adr/0059): what's ready for you, already made. The change is drawn, the message is written
// and the reason is a count, so all there is to do is say yes, say no, or say something else. Under it,
// every business as its own drawing. Nothing here is a form, and nothing here is made up: the moves are
// src/core/moves.ts, read like anyone reads them.

import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import { readFlow, type Flow } from "@core/flow.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { leading } from "@/flow/leading";
import { Mini, newIn } from "@/flow/Mini";
import { News } from "@/flow/News";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { WORK } from "@/lab/activity/useActivity";
import { askInput, note } from "@/lab/shell/ctx";
import { moveOf, pressAll, receiptWords, sayChange, useBusinesses, useNext, useOnceAt } from "@/lab/shell/data";
import { modalOpen } from "@/lib/focus";
import { sayMine, useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Answer } from "@/now/Answer";
import { PostIt, sayPosted } from "@/now/PostIt";
import { hashOf } from "@/now/where";
import { deckOf, numberOf, weekOf, wordsOf, type Ready } from "./deck";

const FLOWS = { kind: "flow", limit: 200 } as const;
const NONE: Thing[] = [];
const SEEN = 600;
const drawnIn = (text: string): Flow | null => {
  try {
    return readFlow(text);
  } catch {
    return null;
  }
};
const LINKED = "rounded-item text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3";

export function Desk() {
  const businesses = useBusinesses();
  const looked = useLook(FLOWS);
  const flows = looked.seen?.groups.find((g) => g.kind === "flow")?.things ?? NONE;
  const work = useLook(WORK).seen?.groups[0]?.things ?? NONE;
  const [mine, setMine] = useState(0);
  const next = useNext(null, looked.tick + mine);
  // Said yes or no to, or left for later: gone at once, and back if it couldn't be done.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const deck = useMemo(() => deckOf(next.moves.map(moveOf), gone), [next.moves, gone]);
  // What's being read stays put, whatever else turns up.
  const [held, setHeld] = useState<string | null>(null);
  const front = deck.find((c) => c.key === held) ?? deck[0];
  if (front && front.key !== held) setHeld(front.key);
  const nameOf = (space: string) => businesses.find((b) => b.space === space)?.name ?? "";
  useEffect(() => {
    document.title = `${deck.length ? `(${deck.length}) ` : ""}Cofork`;
  }, [deck.length]);

  const away = (key: string) => setGone((was) => new Set([...was, key]));
  const done = (key: string, run: () => Promise<{ says: string; bad: boolean }>) => {
    away(key);
    const back = (says: string) => {
      setGone((was) => new Set([...was].filter((k) => k !== key)));
      note(says, true);
    };
    void run().then(
      (r) => (r.bad ? back(r.says) : note(r.says), setMine((n) => n + 1)),
      (e: Error) => back(`${e.message} Nothing was done.`),
    );
  };
  const came = useRef(0);
  useEffect(() => {
    came.current = Date.now();
  }, [front?.key]);
  useKeys((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || modalOpen() || (e.target as HTMLElement).closest("input,textarea,select,[contenteditable],[role=dialog]")) return;
    const press = { y: "yes", n: "no", l: "later" }[e.key];
    if (!press) return;
    // A second press meant for the last one never answers this one before it's been seen.
    if (press !== "later" && Date.now() - came.current < SEEN) return;
    document.querySelector<HTMLButtonElement>(`[data-front] [data-answer=${press}]`)?.click();
  });

  const week = weekOf(flows);
  const running = work.filter((w) => w.state?.id === "running");
  const ready = next.ready && looked.seen !== null;
  // Never calm over what couldn't be read.
  const broke = ready ? null : (looked.error ?? next.error);
  const rest = Math.min(2, deck.length - 1);
  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 pt-4 pb-8 sm:pt-8">
      <header className="space-y-0.5">
        <h1 className="text-2xl font-medium tracking-tight text-balance">{ready ? (week || "Nobody has come in this week yet") : "Cofork"}</h1>
        <p role="status" className="text-sm text-muted-foreground">{broke ? `Can't read your businesses: ${broke.message}` : !ready ? "Reading what's ready for you" : deck.length ? `${deck.length} ${deck.length === 1 ? "thing is" : "things are"} ready. Say yes or no.` : "Nothing needs you right now."}</p>
      </header>

      {broke && <Button variant="secondary" className="pointer-coarse:min-h-11" onClick={() => { looked.retry(); setMine((n) => n + 1); }}>Try again</Button>}
      {!ready && !broke && <Skeleton className="h-80 rounded-panel" />}
      {ready && front && (
        <section aria-label="Ready for you" className="relative">
          {/* The ones behind it, so it's plain there are more. */}
          {Array.from({ length: Math.max(0, rest) }, (_, i) => (
            <div key={i} aria-hidden="true" className="absolute inset-x-0 bottom-0 h-20 rounded-panel bg-background shadow-card" style={{ transform: `translateY(${(i + 1) * 9}px) scaleX(${1 - (i + 1) * 0.03})`, zIndex: -i - 1, opacity: 0.8 - i * 0.3 }} />
          ))}
          <AnimatePresence mode="popLayout" initial={false}>
            <Card key={front.key}>
              <Front card={front} business={nameOf(front.space)} flow={front.is === "change" ? flows.find((f) => f.at === front.change.at) : undefined} done={done} away={away} looked={() => setMine((n) => n + 1)} />
            </Card>
          </AnimatePresence>
        </section>
      )}

      {running.length > 0 && (
        <section aria-label="Working now" className="space-y-1.5">
          <h2 className="text-sm text-muted-foreground">Working now</h2>
          <ul className="space-y-1">
            {running.slice(0, 5).map((w) => (
              <li key={w.at}>
                <a href={hashOf(w.at)} className="flex items-center gap-2.5 rounded-tile bg-background px-3.5 py-2.5 text-sm shadow-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                  <span aria-hidden="true" className="lab-live size-1.5 shrink-0 rounded-full bg-claude" />
                  <span className="min-w-0 flex-1 truncate">{w.name}</span>
                  <span className="shrink-0 text-muted-foreground">{nameOf(partsOfAddress(w.at).space)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {ready && (
        <section aria-label="Your businesses" className="space-y-2 pt-2">
          <h2 className="text-sm text-muted-foreground">Your businesses</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {businesses.map((b) => (
              <li key={b.space}>
                <Living space={b.space} name={b.name} flow={leading(flows.filter((f) => partsOfAddress(f.at).space === b.space))} />
              </li>
            ))}
            <li>
              <button type="button" onClick={() => askInput("New business: ")} className="grid size-full min-h-32 place-items-center rounded-panel text-sm text-muted-foreground ring-1 ring-border outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">Start another</button>
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}

// Comes up from the pile, and goes off to the side it was answered to.
function Card({ children }: { children: ReactNode }) {
  const still = useReducedMotion();
  // On its way out it's been answered: nothing pressed reaches it.
  const here = useIsPresent();
  return (
    <motion.div
      data-front={here ? "" : undefined}
      inert={!here}
      className="rounded-panel bg-background p-3 shadow-float sm:p-4"
      {...(still ? {} : { initial: { opacity: 0, y: 14, scale: 0.97 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, x: 90, rotate: 2 }, transition: { type: "spring", duration: 0.4, bounce: 0.15 } })}
    >
      {children}
    </motion.div>
  );
}

interface FrontProps {
  card: Ready;
  business: string;
  flow: Thing | undefined;
  done: (key: string, run: () => Promise<{ says: string; bad: boolean }>) => void;
  away: (key: string) => void;
  looked: () => void;
}
function Front({ card, business, flow, done, away, looked }: FrontProps) {
  const at = card.is === "answer" || card.is === "post" ? card.at : null;
  const { seen, error } = useOnceAt(at);
  const phone = useMedia("(max-width: 767px)");
  const thing = seen?.thing ?? null;
  const later = (
    <Button variant="ghost" data-answer="later" className="ml-auto text-muted-foreground pointer-coarse:min-h-11" onClick={() => away(card.key)}>Later</Button>
  );
  const top = (says: string) => <p className="px-1 text-sm text-muted-foreground">{[business, says].filter(Boolean).join(" · ")}</p>;

  if (card.is === "change") {
    const { change: c, move } = card;
    const [now, was] = [drawnIn(c.text), drawnIn(c.was)];
    // What a yes takes out is shown going, in the drawing it goes from.
    const shown = c.drops.length ? was : now;
    return (
      <div className="space-y-3">
        {top(flow?.name ?? "")}
        {shown && was && now && (
          <a href={hashOf(c.at)} className="block rounded-tile outline-none focus-visible:ring-2 focus-visible:ring-selection">
            <Mini flow={shown} text={c.drops.length ? c.was : c.text} fresh={c.drops.length ? undefined : newIn(now, was)} drops={c.drops} near={phone || shown.boxes.length > 9 ? [...c.adds, ...c.drops] : undefined} label={`The drawing with the change in it. ${move.move}`} className="h-60 sm:h-72" />
          </a>
        )}
        <div className="space-y-1 px-1">
          <h2 className="text-base leading-snug font-medium text-balance">{move.move}</h2>
          <p className="text-sm text-muted-foreground">{move.why} {c.keeps}</p>
        </div>
        <News change={c} />
        <div className="flex flex-wrap gap-2">
          <Button data-answer="yes" className="min-w-24 pointer-coarse:min-h-11" onClick={() => done(card.key, () => sayChange(move))}>{move.label}</Button>
          <Button data-answer="no" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => done(card.key, () => sayMine({ space: card.space, act: "pass", on: c.at, input: { idea: c.id } }).then((r) => (r.was === "done" ? { says: "Left out.", bad: false } : { ...receiptWords(r), bad: true })))}>Not this</Button>
          {later}
        </div>
      </div>
    );
  }

  if (card.is === "move") {
    const { move: m } = card;
    return (
      <div className="space-y-3">
        {top("")}
        <div className="space-y-1 px-1">
          <h2 className="text-lg leading-snug font-medium text-balance">{m.move}</h2>
          <p className="text-sm text-muted-foreground">{m.why}</p>
        </div>
        {m.items.length > 1 && (
          <div role="region" aria-label="All of them" tabIndex={0} className="max-h-60 overflow-y-auto rounded-tile bg-surface p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
            <ul className="space-y-1.5">
              {m.items.map((i) => <li key={i.at} className="wrap-anywhere">{i.says}</li>)}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {m.press.length > 0 ? (
            <Button data-answer="yes" className="pointer-coarse:min-h-11" onClick={() => done(card.key, () => pressAll(m.press))}>{m.label}</Button>
          ) : m.open && (
            <Button data-answer="yes" className="pointer-coarse:min-h-11" onClick={() => void (window.location.hash = hashOf(m.open ?? ""))}>{m.label}</Button>
          )}
          {m.press.length > 0 && m.open && <a href={hashOf(m.open)} className={LINKED}>See it</a>}
          {m.cost.usd > 0 && <span className="text-xs text-muted-foreground">{m.cost.says}</span>}
          {later}
        </div>
      </div>
    );
  }

  // Words for somebody, or something an agent asked for: read whole, where it is.
  if (!thing) return error ? <p className="text-sm text-destructive">{error.message}</p> : <Skeleton className="h-40 rounded-tile" />;
  const who = wordsOf(thing, "who") || (typeof thing.waits?.plan.input.who === "string" ? thing.waits.plan.input.who : "");
  if (card.is === "post") {
    const url = wordsOf(thing, "url");
    return (
      <div className="space-y-3">
        <div className="flex items-center">{top(who ? `Yours to send to ${who}` : "Yours to send")}{later}</div>
        <PostIt
          flat
          words={wordsOf(thing, "words")}
          url={/^https?:\/\//i.test(url) ? url : null}
          onSent={(posted) => done(card.key, () => sayPosted(card.space, thing, posted).then((r) => ({ says: r.says, bad: !r.done })))}
        />
      </div>
    );
  }
  if (!thing.waits) return <div className="space-y-3">{top("")}<p className="px-1 text-sm">It was answered already.</p><Button variant="secondary" onClick={() => away(card.key)}>Next</Button></div>;
  return (
    <div className="space-y-4 p-1">
      <div className="flex items-center">{top(who ? `Written for ${who}` : card.move.kind === "asked" ? `${thing.by?.name ?? "An agent"} asks` : "")}{later}</div>
      <Answer
        thing={thing}
        named
        onSettled={(s) => {
          away(card.key);
          note(s.yes ? s.says : "You said no. Nothing changed.");
          looked();
        }}
      />
    </div>
  );
}

// One business, as it is now.
function Living({ space, name, flow }: { space: string; name: string; flow: Thing | undefined }) {
  const text = flow ? wordsOf(flow, "on-text") || wordsOf(flow, "drawing") : "";
  const drawn = useMemo(() => (text ? drawnIn(text) : null), [text]);
  const on = flow?.state?.id === "on" || flow?.state?.id === "changed";
  const here = Object.fromEntries((flow?.values ?? []).flatMap((v) => (v.id.startsWith("here:") && typeof v.value === "number" && v.value ? [[v.id.slice(5), v.value]] : [])));
  const amount = flow?.values?.find((v) => v.id === "amount")?.value;
  const money = typeof amount === "number" && amount > 0 ? `$${Math.round(amount).toLocaleString("en-US")}` : typeof amount === "string" ? amount : "";
  const people = flow ? numberOf(flow, "in") : 0;
  return (
    <a href={hashOf(addressOf(space))} className="group block h-full space-y-2.5 rounded-panel bg-background p-2.5 shadow-card outline-none transition-shadow hover:shadow-float focus-visible:ring-2 focus-visible:ring-selection">
      {drawn && drawn.boxes.length ? <Mini flow={drawn} text={text} counts={here} label={`${name}, drawn`} className="h-36" /> : <div className="grid h-36 place-items-center rounded-tile bg-surface text-sm text-muted-foreground">Nothing drawn yet</div>}
      <div className="flex items-baseline gap-2 px-1 pb-0.5">
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 self-center rounded-full", on ? "bg-success" : "bg-border")} />
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{name}</p>
        <p className="shrink-0 text-sm text-muted-foreground tabular-nums">{money || (people ? `${people} in` : on ? "On" : flow ? "Off" : "")}</p>
      </div>
    </a>
  );
}
