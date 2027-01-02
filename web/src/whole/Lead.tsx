// The one thing that takes the lead, in the panel the product speaks from (Voice.tsx). Somebody who wrote is read before they're
// answered; then something failing, an agent's question, and what else waits, one at a time. J and K go
// through them, Y, N and L answer, and the count opens all of them.

import { ArrowUpRight, ChevronDown, Compass } from "lucide-react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { brandAt, brandOf } from "@core/brands.ts";
import { shortDay } from "@core/dates.ts";
import type { Piece } from "@core/picture.ts";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Popover } from "@/components/ui/popover";
import { Sheet } from "@/components/ui/sheet";
import { useKeys } from "@/hooks/useKeys";
import { moveOf, pressAll, useNext } from "@/lab/shell/data";
import { note } from "@/lab/shell/ctx";
import { modalOpen } from "@/lib/focus";
import { cn } from "@/lib/utils";
import { LogoTile } from "@/logos/Logo";
import { hashOf } from "@/now/where";
import { BroughtCard, BroughtWhole } from "./Brought";
import { markRead, putOfferAway, useOffered, useUnread, type CaptainData } from "./captain";
import { TurnOn } from "./CaptainSwitch";
import type { CaptainHere } from "./captain";
import { CoderCard, type Move } from "./Coders";
import { deckOf, leadsOf, lineOf, placeOf, rowOf, type Lead } from "./deck";
import { Answering } from "./Answering";
import { Reading } from "./Reading";
import { agoWords, num, type Coder, type PictureData } from "./usePicture";

const SEEN = 600;
const SHELL = "overflow-hidden px-3.5 pt-0.5 pb-2.5";
type Run = () => Promise<{ says: string; bad: boolean }>;

// Everything that can take the lead in one business, and what's been dealt with already.
export const useLeads = (space: string, data: PictureData | null, coders: readonly Coder[], tick: number, captain: CaptainData | null = null) => {
  const [mine, setMine] = useState(0);
  const next = useNext(space, tick + mine);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const told = useUnread(space, captain);
  const offered = useOffered(space);
  const leads = useMemo(() => {
    const ready = deckOf(next.moves.map(moveOf), gone);
    if (!next.ready) return [];
    const waiting = coders.filter((c) => c.doing === "waiting").map((c) => ({ at: c.at, agent: c.agent, title: c.title, part: c.on?.key ? c.on.name : null }));
    return leadsOf(ready, data ? { space, pieces: data.pieces, facts: data.facts, whole: data.whole, waiting, captain: told, led: captain, offer: !offered && captain?.able === true && !captain.log.length } : { space, pieces: [], facts: {}, whole: null, waiting, captain: told, led: captain, offer: !offered && captain?.able === true && !captain.log.length }, gone);
  }, [next.moves, next.ready, gone, coders, data, space, told, captain, offered]);
  const away = useCallback((key: string) => {
    if (key.startsWith("captain ")) markRead(space, Number(key.slice(8)));
    if (key === "offer") return putOfferAway(space);
    setGone((was) => new Set([...was, key]));
  }, [space]);
  const again = useCallback(() => setMine((n) => n + 1), []);
  const done = useCallback((key: string, run: Run) => {
    away(key);
    const back = (says: string) => {
      setGone((was) => new Set([...was].filter((k) => k !== key)));
      note(says, true);
    };
    void run().then((r) => (r.bad ? back(r.says) : note(r.says), again()), (e: Error) => back(`${e.message} Nothing was done.`));
  }, [away, again]);
  return { leads, ready: next.ready, error: next.error, away, again, done };
};
export type Leads = ReturnType<typeof useLeads>;

interface LeadProps {
  of: Leads;
  name: string;
  coders: readonly Coder[];
  pieces: readonly Piece[];
  move: Move;
  captain: CaptainHere;
  onPart: (key: string) => void;
  // Words for the typed line, for the person to finish and send.
  onSay: (words: string) => void;
  onWho: () => void;
}
export function LeadCard({ of, name, coders, pieces, move, captain, onPart, onSay, onWho }: LeadProps) {
  const { leads, ready, error } = of;
  const [held, setHeld] = useState<string | null>(null);
  // What's being read stays put, whatever else turns up; but somebody who wrote goes before who's next.
  const front = leads.find((c) => c.key === held && c.is !== "who") ?? leads[0];
  const i = front ? leads.indexOf(front) : -1;
  const [open, setOpen] = useState<string | null>(null);
  const came = useRef(0);
  useEffect(() => {
    came.current = Date.now();
  }, [front?.key]);
  useKeys((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || modalOpen() || (e.target as HTMLElement).closest("input,textarea,select,[contenteditable],[role=dialog],[role=menu]")) return;
    if ((e.key === "j" || e.key === "k") && leads.length) return setHeld(leads[(i + (e.key === "j" ? 1 : -1) + leads.length) % leads.length]?.key ?? null);
    const press = { y: "yes", n: "no", l: "later" }[e.key];
    if (!press) return;
    // A second press meant for the last one never answers this one before it's been seen.
    if (press !== "later" && Date.now() - came.current < SEEN) return;
    document.querySelector<HTMLButtonElement>(`[data-front] [data-answer=${press}]`)?.click();
  });
  const opened = leads.find((c) => c.key === open);
  // What's open stays open once it's been answered, for the words that are then theirs to send.
  const [reading, setReading] = useState<Lead | null>(null);
  if (opened && opened !== reading) setReading(opened);
  const own = theirOwn(reading);
  const shut = () => setOpen(null);
  if (!ready) return <section aria-label="What needs you" className={SHELL}><p role="status" className="text-sm text-muted-foreground">{error ? `Can’t read what’s waiting: ${error.message}` : "Reading what’s waiting for you"}</p></section>;
  if (!front) return null;
  return (
    <section aria-label="What needs you" className={SHELL}>
      {leads.length > 1 && (
        <Menu>
          <MenuTrigger aria-label={`${i + 1} of ${leads.length}. Show all of them`} className="absolute top-1.5 right-1.5 z-raised flex h-7 items-center gap-1 rounded-item px-1.5 text-xs text-muted-foreground tabular-nums outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-9">
            {i + 1} of {leads.length}<ChevronDown aria-hidden="true" className="size-3.5" />
          </MenuTrigger>
          <MenuContent align="end" className="max-h-96 w-96 max-w-[calc(100vw-1rem)] overflow-y-auto">
            {leads.map((c) => <MenuItem key={c.key} onClick={() => setHeld(c.key)} className={cn(c === front && "bg-muted")}><span className="min-w-0 truncate">{lineOf(c, name)}</span></MenuItem>)}
          </MenuContent>
        </Menu>
      )}
      <div className="relative">
      <AnimatePresence mode="popLayout" initial={false}>
        <Turn key={front.key}>
          <Card card={front} name={name} coders={coders} pieces={pieces} move={move} of={of} captain={captain} onPart={onPart} onSay={onSay} onWho={onWho} onRead={() => setOpen(front.key)} />
        </Turn>
      </AnimatePresence>
      </div>
      <Sheet open={open !== null && reading !== null} onOpenChange={(o) => !o && shut()} title={reading ? lineOf(reading, name) : ""} className="max-w-2xl">
        {open !== null && reading && (reading.is === "brought" ? <BroughtWhole key={reading.key} space={reading.space} move={reading.move} settle={(run) => (of.done(reading.key, run), shut())} /> : own ? <Answering key={own.key} card={own} of={of} close={shut} /> : reading.is === "answer" || reading.is === "post" || reading.is === "change" || reading.is === "move" ? <Reading key={reading.key} card={reading} of={of} close={shut} /> : null)}
      </Sheet>
    </section>
  );
}
const theirOwn = (c: Lead | null) => (c && (c.is === "answer" || c.is === "post") && c.theirs && c.wake ? c : null);

// Comes in where the last one was, and goes off to the side once it's answered.
function Turn({ children }: { children: ReactNode }) {
  const still = useReducedMotion();
  const here = useIsPresent();
  return (
    <motion.div data-front={here ? "" : undefined} inert={!here} {...(still ? {} : { initial: { opacity: 0, y: -8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, x: 24 }, transition: { duration: 0.22, ease: [0.22, 0.8, 0.24, 1] } })}>
      {children}
    </motion.div>
  );
}

const TALL = "pointer-coarse:min-h-11";
interface CardProps {
  card: Lead;
  name: string;
  of: Leads;
  coders: readonly Coder[];
  pieces: readonly Piece[];
  move: Move;
  captain: CaptainHere;
  onPart: (key: string) => void;
  onSay: (words: string) => void;
  onWho: () => void;
  onRead: () => void;
}
function Card({ card: c, name, of, coders, pieces, move, captain, onPart, onSay, onWho, onRead }: CardProps) {
  const later = <Button size="sm" variant="ghost" data-answer="later" className={TALL} onClick={() => of.away(c.key)}>Later</Button>;
  const frame = (o: { mark?: ReactNode; title: ReactNode; sub?: ReactNode; says?: ReactNode; quote?: boolean; buttons: ReactNode }) => (
    <div className="md:flex md:items-end md:gap-6">
      <div className="min-w-0 flex-1">
      <p className="flex min-h-6 min-w-0 items-center gap-2 text-sm">{o.mark}<span className="min-w-0 truncate font-medium">{o.title}</span>{o.sub && <span className="shrink-0 text-muted-foreground">{o.sub}</span>}</p>
      {o.says && <p className={cn("mt-0.5 text-pretty wrap-anywhere", o.quote ? "line-clamp-4 text-base md:line-clamp-3" : "line-clamp-3 text-sm text-muted-foreground md:line-clamp-2")}>{o.says}</p>}
      </div>
      <div className="mt-2.5 flex shrink-0 flex-wrap items-center gap-1.5 md:mt-0 md:max-w-80 md:justify-end">{o.buttons}</div>
    </div>
  );
  if (c.is === "failing")
    return frame({
      mark: <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-destructive" />, title: c.piece.name, sub: `${num(c.errors.value)} ${c.errors.what}`,
      says: `Seen in the last ${c.errors.days} ${c.errors.days === 1 ? "day" : "days"}, through ${shortDay(c.errors.through)}, from ${c.errors.from}. Why isn’t known.`,
      buttons: <><Button size="sm" data-answer="yes" className={TALL} onClick={() => onPart(c.piece.key)}>Look at it</Button><Button size="sm" variant="secondary" className={TALL} onClick={() => onSay(`Find out why ${c.piece.name} has errors and fix it`)}>Have an agent fix it</Button>{later}</>,
    });
  if (c.is === "checks")
    return frame({
      mark: <LogoTile brand="github" size="sm" />, title: "Checks failed", sub: "on the last merge", says: c.failed.length ? c.failed.join(", ") : undefined,
      buttons: <>{c.url && <Button size="sm" data-answer="yes" className={TALL} onClick={() => window.open(c.url, "_blank", "noopener,noreferrer")}>See it on GitHub<ArrowUpRight /></Button>}<Button size="sm" variant="secondary" className={TALL} onClick={() => onSay(`Fix the checks that failed on the last merge${c.failed.length ? `: ${c.failed.join(", ")}` : ""}`)}>Have an agent fix it</Button>{later}</>,
    });
  if (c.is === "agent") {
    const coder = coders.find((x) => x.at === c.coder.at);
    return frame({
      mark: <LogoTile brand={brandOf(c.coder.agent)} name={c.coder.agent} size="sm" />, title: `${c.coder.agent} is waiting for you`, sub: coder?.since ? agoWords(coder.since) : undefined,
      says: <>{c.coder.title && <span className="text-foreground">{c.coder.title}. </span>}{c.coder.part ? `It says it’s on ${c.coder.part}. ` : ""}Its question is in {coder?.app || "its terminal"}, and Cofork can’t read it.</>,
      buttons: <>{coder?.open && <Button size="sm" data-answer="yes" className={TALL} onClick={() => window.open(coder.open, "_blank", "noopener,noreferrer")}>Open in {coder.app}<ArrowUpRight /></Button>}{coder && !coder.on && <PutIt coder={coder} pieces={pieces} move={move} />}{later}</>,
    });
  }
  if (c.is === "brought") return <BroughtCard space={c.space} move={c.move} waiting={c.waiting} settle={(run) => of.done(c.key, run)} onLook={onRead} onLater={() => of.away(c.key)} />;
  if (c.is === "going") return frame({ mark: <Compass aria-hidden="true" className="size-4 shrink-0" />, title: c.title, says: c.says, buttons: null });
  if (c.is === "offer") return <TurnOn name={name} of={captain} onLater={() => of.away(c.key)} />;
  if (c.is === "captain")
    return frame({
      mark: <Compass aria-hidden="true" className="size-4 shrink-0" />, title: "Captain", sub: agoWords(`${c.at.replace(" ", "T")}Z`), says: <span className="text-foreground">{c.says}</span>, quote: true,
      buttons: <Button size="sm" data-answer="yes" className={TALL} onClick={() => of.away(c.key)}>Got it</Button>,
    });
  if (c.is === "who")
    return frame({ title: "Who to go after next", says: of.leads.length === 1 ? "Nothing’s waiting on you. Worth a look: who else would want what this already does." : "Who else would want what this already does.", buttons: <Button size="sm" data-answer="yes" variant={of.leads.length === 1 ? "default" : "secondary"} className={TALL} onClick={onWho}>See who fits</Button> });
  if ((c.is === "answer" || c.is === "post") && c.theirs) {
    const t = c.theirs;
    const place = c.place ?? (t.url ? brandAt(t.url) : null);
    return frame({
      mark: place && <LogoTile brand={place} size="sm" />, title: t.words ? `${t.who} wrote` : t.who, sub: t.day ? agoWords(`${t.day}T12:00:00`) : undefined,
      says: t.words ? `“${t.words}”` : c.is === "post" ? "You said yes to these words. Sending them is yours." : "An answer is written. Read it before it goes.", quote: Boolean(t.words),
      buttons: <><Button size="sm" data-answer="yes" className={TALL} onClick={onRead}>{c.is === "post" ? "Send your answer" : "Read the answer"}</Button>{later}</>,
    });
  }
  const row = rowOf(c, name);
  const brand = placeOf(c, row);
  const mark = brand && <LogoTile brand={brand} size="sm" />;
  if (c.is === "answer" || c.is === "post")
    return frame({ mark, title: c.move.kind === "asked" ? "An agent asks" : c.is === "post" ? "Yours to send" : "To read", says: row.sub.startsWith(row.title) ? row.sub : <><span className="text-foreground">{row.title}</span> {row.sub}</>, buttons: <><Button size="sm" data-answer="yes" className={TALL} onClick={onRead}>{c.is === "post" ? "See it" : "Read it"}</Button>{later}</> });
  if (c.is === "change")
    return frame({ mark, title: c.move.move, says: c.move.why, buttons: <><Button size="sm" data-answer="yes" className={TALL} onClick={onRead}>See the change</Button>{later}</> });
  const m = c.move;
  const many = m.items.length > 1;
  return frame({
    mark, title: m.move, says: m.why,
    buttons: (
      <>
        {many ? <Button size="sm" data-answer="yes" className={TALL} onClick={onRead}>See all {m.items.length}</Button>
          : m.press.length ? <Button size="sm" data-answer="yes" className={TALL} onClick={() => of.done(c.key, () => pressAll(m.press))}>{m.label}</Button>
          : m.open ? <Button size="sm" data-answer="yes" className={TALL} onClick={() => void (window.location.hash = hashOf(m.open ?? ""))}>{m.label}</Button> : null}
        {!many && m.press.length > 0 && m.open && m.open !== m.space && <a href={hashOf(m.open)} className="inline-flex h-7 items-center rounded-item px-2 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11">See it</a>}
        {later}
        {m.press.length > 0 && m.cost.usd > 0 && !many && <span className="basis-full text-xs text-muted-foreground">{m.cost.says}</span>}
      </>
    ),
  });
}
const PutIt = ({ coder, pieces, move }: { coder: Coder; pieces: readonly Piece[]; move: Move }) => (
  <Popover name={`Where ${coder.agent} is`} align="end" side="top" trigger={<Button size="sm" variant="secondary" className={TALL}>Say where it is</Button>}>
    <CoderCard coder={coder} pieces={pieces} move={move} flat />
  </Popover>
);
