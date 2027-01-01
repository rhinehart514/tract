// Home (docs/adr/0059): what's ready for you, already made, as a list with the first one open beside it.
// The change is drawn, the message is written and the reason is a count, so all there is to do is say yes,
// say no, or go down the list (J and K, then Y, N or L). Under it, what's working and what holds each
// business back. Nothing here is a form, and nothing is made up: the moves are src/core/moves.ts.

import { CircleDot, FolderSearch, GitBranch, MessageSquare, Plus, Send, X } from "lucide-react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import { readFlow, type Flow } from "@core/flow.ts";
import { Lesson } from "@/business/Lesson";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { leading } from "@/flow/leading";
import { Mini, newIn } from "@/flow/Mini";
import { News } from "@/flow/News";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { WORK } from "@/lab/activity/useActivity";
import { askInput, note } from "@/lab/shell/ctx";
import { moveOf, pressAll, receiptWords, sayChange, useBusinesses, useLineup, useNext, useOnceAt } from "@/lab/shell/data";
import { Square } from "@/lab/shell/Sidebar";
import { modalOpen } from "@/lib/focus";
import { sayMine, useLook } from "@/lib/protocol";
import { brandName, brandOf } from "@core/brands.ts";
import { cn } from "@/lib/utils";
import { LogoTile } from "@/logos/Logo";
import { Answer } from "@/now/Answer";
import { PostIt, sayPosted } from "@/now/PostIt";
import { foundOf, leaveOut, useFound } from "@/found/useFound";
import { foundHash, hashOf } from "@/now/where";
import { deckOf, numberOf, placeOf, rowOf, runsOf, weekOf, wordsOf, type Ready } from "./deck";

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
  const lineup = useLineup();
  const found = useFound();
  const outside = foundOf(found.all);
  // Begun lately and never asked about: one at a time, until it's in or it's said not to be one.
  const fresh = outside.find((p) => p.state === "new" && p.likely);
  const [mine, setMine] = useState(0);
  const next = useNext(null, looked.tick + mine);
  // Said yes or no to, or left for later: gone at once, and back if it couldn't be done.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const deck = useMemo(() => deckOf(next.moves.map(moveOf), gone), [next.moves, gone]);
  // What's being read stays put, whatever else turns up.
  const [held, setHeld] = useState<string | null>(null);
  const front = deck.find((c) => c.key === held) ?? deck[0];
  if (front && front.key !== held) setHeld(front.key);
  const wide = useMedia("(min-width: 768px)");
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
    if (e.key === "j" || e.key === "k") {
      const to = deck[deck.findIndex((c) => c.key === front?.key) + (e.key === "j" ? 1 : -1)];
      if (!to) return;
      setHeld(to.key);
      return document.querySelector(`[data-ready="${CSS.escape(to.key)}"]`)?.scrollIntoView({ block: "nearest" });
    }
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
  const flowOf = (space: string) => leading(flows.filter((f) => partsOfAddress(f.at).space === space));
  const head = (
    <header className="space-y-0.5 px-4 pt-4 pb-3">
      <h1 className="text-base font-medium text-balance">{ready ? (week || "Nobody has come in this week yet") : "Cofork"}</h1>
      <p role="status" className="text-sm text-muted-foreground">{broke ? `Can't read your businesses: ${broke.message}` : !ready ? "Reading what's ready for you" : deck.length ? `${deck.length} ${deck.length === 1 ? "thing is" : "things are"} ready. Say yes or no.` : "Nothing needs you right now."}</p>
      {broke && <Button variant="secondary" className="mt-2 pointer-coarse:min-h-11" onClick={() => { looked.retry(); setMine((n) => n + 1); }}>Try again</Button>}
    </header>
  );
  const list = (
    <div className="space-y-5 px-2 pb-6">
      {/* One thing ready is already open beside this. */}
      {ready && deck.length > 1 && (
        <section aria-label="What's ready" className="space-y-4">
          {runsOf(deck).map((r) => (
          <div key={r.cards[0]?.key}>
          <Heading n={r.cards.length}>{r.says}</Heading>
          <ul className="space-y-px">
            {r.cards.map((c) => {
              const I = MARK[c.is];
              const row = rowOf(c, nameOf(c.space));
              const brand = placeOf(c, row);
              return (
                <li key={c.key}>
                  <button type="button" data-ready={c.key} aria-current={c.key === front?.key ? "true" : undefined} onClick={() => (setHeld(c.key), document.getElementById("main")?.scrollTo(0, 0))} className={cn(ROW, c.key === front?.key && "bg-muted")}>
                    {brand ? <LogoTile brand={brand} size="sm" className="-mx-0.5" /> : <I aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                    <span className="min-w-0 flex-1">
                      <span className="flex gap-3"><span className="min-w-0 flex-1 truncate font-medium">{row.title}</span><span className="max-w-28 shrink-0 truncate text-xs leading-5 text-muted-foreground">{nameOf(c.space)}</span></span>
                      <span className="block truncate text-muted-foreground">{row.sub}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          </div>
          ))}
        </section>
      )}
      {running.length > 0 && (
        <section aria-label="Working now">
          <Heading n={running.length}>Working now</Heading>
          <ul className="space-y-px">
            {running.slice(0, 5).map((w) => (
              <li key={w.at}>
                <a href={hashOf(w.at)} className={ROW}>
                  <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center pt-1"><span className="lab-live size-1.5 rounded-full bg-claude" /></span>
                  {((b) => b && <LogoTile brand={b} size="sm" />)(brandOf(w.by?.name ?? ""))}
                  <span className="min-w-0 flex-1 truncate">{w.name}</span>
                  <span className="shrink-0 text-muted-foreground">{nameOf(partsOfAddress(w.at).space)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {ready && fresh && (
        <section aria-label="New on this computer">
          <Heading n={1}>New on this computer</Heading>
          <div className="flex items-start rounded-item hover:bg-muted">
            <a href={foundHash(fresh.id)} className={cn(ROW, "min-w-0 flex-1")}>
              <FolderSearch aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{fresh.name}</span><span className="line-clamp-2 text-muted-foreground">{fresh.missing.says}</span></span>
            </a>
            <button type="button" aria-label={`${fresh.name} isn't a business`} onClick={() => void leaveOut(fresh).then(found.again, (e: Error) => note(e.message, true))} className="m-1 grid size-6 shrink-0 place-items-center rounded-item text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11"><X aria-hidden="true" className="size-4" /></button>
          </div>
        </section>
      )}
      {ready && (
        <section aria-label="Your businesses">
          <Heading n={businesses.length}>Your businesses</Heading>
          <ul className="space-y-px">
            {businesses.map((b) => {
              const flow = flowOf(b.space);
              const held = lineup?.businesses.find((x) => x.space === b.space && (x.read || x.is === "empty"));
              return (
                <li key={b.space}>
                  <a href={hashOf(addressOf(b.space))} className={ROW}>
                    <Square space={b.space} name={b.name} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex gap-2"><span className="min-w-0 flex-1 truncate font-medium">{b.name}</span><span className="shrink-0 text-muted-foreground tabular-nums">{standing(flow)}</span></span>
                      <span className="line-clamp-2 text-muted-foreground">{held?.holds ?? (flow ? "Nothing counted yet." : "Nothing drawn yet.")}</span>
                    </span>
                  </a>
                </li>
              );
            })}
            {outside.length > 0 && <li><a href={foundHash()} className={cn(ROW, "text-muted-foreground")}><FolderSearch aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="flex-1">More on this computer</span><span className="tabular-nums">{outside.length}</span></a></li>}
            <li><button type="button" onClick={() => askInput("New business: ")} className={cn(ROW, "text-muted-foreground")}><Plus aria-hidden="true" className="mt-0.5 size-4 shrink-0" />Start another</button></li>
          </ul>
        </section>
      )}
    </div>
  );
  return (
    <div className="flex h-full min-h-0 max-md:block max-md:h-auto">
      {wide && <div className="w-80 shrink-0 overflow-y-auto border-r border-border lg:w-88">{head}{list}</div>}
      {!wide && head}
      <div className="min-w-0 flex-1 md:overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl px-4 pb-6 md:px-8 md:pt-6">
          {!ready && !broke && <Skeleton className="h-80 rounded-panel" />}
          {ready && front && (
            <section aria-label="Ready for you" className="relative">
              <AnimatePresence mode="popLayout" initial={false}>
                <Card key={front.key}>
                  <Front card={front} business={nameOf(front.space)} flow={front.is === "change" ? flows.find((f) => f.at === front.change.at) : undefined} done={done} away={away} looked={() => setMine((n) => n + 1)} />
                </Card>
              </AnimatePresence>
            </section>
          )}
          {ready && !front && wide && (
            <ul aria-label="How each one runs" className="grid gap-3 lg:grid-cols-2">
              {businesses.map((b) => <li key={b.space}><Living space={b.space} name={b.name} flow={flowOf(b.space)} /></li>)}
            </ul>
          )}
          {ready && lineup && lineup.learned.length > 0 && <ul className="mt-8 border-t border-border pt-4">{lineup.learned.slice(0, 1).map((l) => <Lesson key={`${l.from}-${l.to}`} l={l} nameOf={nameOf} />)}</ul>}
        </div>
      </div>
      {!wide && list}
    </div>
  );
}

const ROW = "flex w-full items-start gap-2.5 rounded-item px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-2.5";
const MARK = { change: GitBranch, answer: MessageSquare, post: Send, move: CircleDot } as const;
const Heading = ({ children, n }: { children: ReactNode; n: number }) => <h2 className="flex gap-2 px-2 pb-1 text-xs text-muted-foreground">{children}<span className="tabular-nums">{n}</span></h2>;

// Comes in where the last one was, and goes off to the side once it's answered.
function Card({ children }: { children: ReactNode }) {
  const still = useReducedMotion();
  // On its way out it's been answered: nothing pressed reaches it.
  const here = useIsPresent();
  return (
    <motion.div
      data-front={here ? "" : undefined}
      inert={!here}
      {...(still ? {} : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, x: 24 }, transition: { duration: 0.16, ease: [0.2, 0.7, 0.2, 1] } })}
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
  const place = card.is === "answer" || card.is === "post" ? card.place : undefined;
  const top = (says: string) => <p className="flex min-w-0 items-center gap-2 px-1 text-sm text-muted-foreground">{place && <LogoTile brand={place} size="sm" />}{[business, says, ...(place ? [`came from ${brandName(place)}`] : [])].filter(Boolean).join(" · ")}</p>;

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
          <h2 className="text-base leading-snug font-medium text-balance">{m.move}</h2>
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

// How a business stands in a word or a number: money if there was any, else who came, else whether it runs.
const standing = (flow: Thing | undefined): string => {
  if (!flow) return "";
  const amount = flow.values?.find((v) => v.id === "amount")?.value;
  if (typeof amount === "number" && amount > 0) return `$${Math.round(amount).toLocaleString("en-US")}`;
  if (typeof amount === "string") return amount;
  const people = numberOf(flow, "in");
  return people ? `${people} in` : flow.state?.id === "on" || flow.state?.id === "changed" ? "On" : "Off";
};

// One business, drawn as it is now.
function Living({ space, name, flow }: { space: string; name: string; flow: Thing | undefined }) {
  const text = flow ? wordsOf(flow, "on-text") || wordsOf(flow, "drawing") : "";
  const drawn = useMemo(() => (text ? drawnIn(text) : null), [text]);
  const here = Object.fromEntries((flow?.values ?? []).flatMap((v) => (v.id.startsWith("here:") && typeof v.value === "number" && v.value ? [[v.id.slice(5), v.value]] : [])));
  return (
    <a href={hashOf(addressOf(space))} className="block space-y-2 rounded-panel bg-background p-2 shadow-card outline-none hover:shadow-float focus-visible:ring-2 focus-visible:ring-selection">
      {drawn && drawn.boxes.length ? <Mini flow={drawn} text={text} counts={here} label={`${name}, drawn`} className="h-36" /> : <div className="grid h-36 place-items-center rounded-tile bg-surface text-sm text-muted-foreground">Nothing drawn yet</div>}
      <p className="flex items-center gap-2 px-1 pb-0.5 text-sm"><Square space={space} name={name} /><span className="min-w-0 flex-1 truncate font-medium">{name}</span><span className="text-muted-foreground tabular-nums">{standing(flow)}</span></p>
    </a>
  );
}
