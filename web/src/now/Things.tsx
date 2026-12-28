// Things of one kind in a place, as rows. A row says its name, its state in words, when, and its
// sentence; it opens where it is for the rest, or is gone into by its name. One row for every kind, so
// a new one needs nothing here.

import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Can, Day, Group, Thing } from "@protocol/types.ts";
import { dayWords } from "@protocol/words.ts";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/patterns/Skeleton";
import { nameOf, prefetch, useList } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Answer, type Settled } from "./Answer";
import { leadOf, trust } from "./Chart";
import { Board, stands } from "./Board";
import { comparable, Compare } from "./Compare";
import { Detail, Go, LINK } from "./Detail";
import { Line, type Time } from "./Line";
import { StateSays } from "./Tone";
import { hashOf, spaceOf } from "./where";

const FIRST = 5;
// What was open and how far it was paged, so coming back finds a place as it was left.
const left = new Map<string, { open: boolean; pages: number; side: boolean }>();
// The first and last day of the lines a list is showing; null when it shows none.
export type Ends = [Day, Day] | null;
export const endsOf = (things: Thing[]): Ends => {
  const days = things.flatMap((t) => (t.series ?? []).flatMap((s) => (s.days.length ? [s.days[0]?.[0] ?? "", s.days.at(-1)?.[0] ?? ""] : []))).sort();
  return days.length ? [days[0] ?? "", days.at(-1) ?? ""] : null;
};
// Kinds that have come with lines before: room is kept for them, so nothing moves when they land.
const lined = new Set<string>();

export interface Doing {
  chosen: Address | null;
  onChoose: (t: Thing | null) => void;
  onAct: (on: Thing, c: Can) => void;
  onAsk: () => void;
  onBoard: (space: string, waiting?: string) => void;
  onLeave: (from: Address) => void;
}

export function Things({ at, kind, label, group, first, tick, time, doing, onEnds }: { at: Address; kind: string; label: string; group?: Group | undefined; first: boolean; tick: number; time: Time; doing: Doing; onEnds: (kind: string, e: Ends) => void }) {
  const key = `${kind} ${at}`;
  const was = left.get(key);
  const [open, setOpen] = useState(was?.open ?? first);
  const [pages, setPages] = useState(was?.pages ?? 1);
  const [all, setAll] = useState((was?.pages ?? 1) > 1);
  // As a list, or side by side when there's something to compare.
  const [side, setSide] = useState(was?.side ?? false);
  const [settled, setSettled] = useState<(Settled & { i: number })[]>([]);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  useEffect(() => void left.set(key, { open, pages, side }), [key, open, pages, side]);
  // Everything's own groups come whole already; the rest are read by kind, for their lines and the rest.
  const whole = !at && group !== undefined;
  const { list: read, error, retry } = useList(at, kind, open && (!whole || group.more || pages > 1) ? pages : 0, tick);
  const things = read?.things ?? group?.things ?? [];
  const more = read ? read.more : (group?.more ?? null);
  const total = read?.total ?? group?.total;
  const choice = open && comparable(things);
  const hasLines = things.some((t) => (t.series?.length ?? 0) > 0);
  if (hasLines) lined.add(kind);

  // Things weighed by pages stand on one scale; whatever else there is comes as rows.
  const stood = open && stands(things);

  const { span } = time;
  const dated = things.some((t) => t.day);
  const inDays = span && dated ? things.filter((t) => t.day && t.day >= span.from && t.day <= span.to) : things;
  // One that was answered stays where it was, saying what came of it.
  const gone = new Set(settled.map((s) => s.thing.at));
  const live = inDays.filter((t) => !gone.has(t.at));
  // Products all show: they're what you came for. Of anything else, enough to know what's there.
  const most = all || span || (whole && first) ? live.length : FIRST;
  const rows: (Thing | Settled)[] = live.slice(0, most);
  for (const s of [...settled].sort((a, b) => a.i - b.i)) rows.splice(Math.min(s.i, rows.length), 0, s);
  const hidden = live.length - Math.min(live.length, most);
  // Lines come with the list, after the place itself: the time they all share has to hold these days too.
  const [from, to] = (open && endsOf(rows.flatMap((r) => ("yes" in r ? [] : [r])))) || [];
  useLayoutEffect(() => {
    onEnds(kind, from && to ? [from, to] : null);
    return () => onEnds(kind, null);
  }, [kind, from, to, onEnds]);
  const rest = (total ?? things.length) - things.length + hidden;

  // The first of the ones just asked for gets the focus, so the list carries on from there.
  const grew = useRef<number | null>(null);
  useEffect(() => {
    if (grew.current === null || rows.length <= grew.current) return;
    list.current?.querySelectorAll<HTMLElement>('[data-row="name"]')[grew.current]?.focus();
    grew.current = null;
  }, [rows.length]);

  // Up and down move along the rows, only while you're on one.
  const move = (e: KeyboardEvent<HTMLUListElement>) => {
    const by = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[e.key];
    const part = (e.target as HTMLElement).dataset.row;
    if (!by || !part || e.metaKey || e.ctrlKey || e.altKey) return;
    const each = [...(list.current?.querySelectorAll<HTMLElement>(`[data-row="${part}"]`) ?? [])];
    e.preventDefault();
    each[Math.max(0, Math.min(each.length - 1, each.indexOf(e.target as HTMLElement) + by))]?.focus();
  };
  const next = rows.find((t): t is Thing => "waits" in t && t.waits !== undefined);
  const heading = (
    <>
      {label}
      {total !== undefined && <span className="ml-2 font-normal text-muted-foreground tabular-nums">{span && dated ? `${inDays.length} on these days` : (stood ? things.filter((t) => t.state?.id !== "away").length + (total - things.length) : (group?.total ?? total))}</span>}
    </>
  );
  return (
    <section aria-labelledby={id} data-kind={kind} className={cn("relative", open && "pb-5")}>
      <h2 id={id} tabIndex={-1} className="text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn("group/h -mx-2 flex min-h-9 items-center", stood && choice ? "w-[calc(100%-16rem)]" : "w-[calc(100%+1rem)]", " rounded-item px-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11")}>
          <span className="flex-1">{heading}</span>
          <ChevronRight aria-hidden="true" className={cn("size-3.5 text-muted-foreground transition duration-150", open ? "rotate-90 opacity-0 group-hover/h:opacity-100 group-focus-visible/h:opacity-100 pointer-coarse:opacity-100" : "")} />
        </button>
      </h2>
      {open && (
        <>
          {error && (
            <p role="alert" className="py-2 text-sm text-foreground">
              Couldn't read {things.length ? "the latest of these" : "these"}. {error.message}{" "}
              <button type="button" className={LINK} onClick={retry}>
                Try again
              </button>
            </p>
          )}
          {!read && !group && !error && <Skeleton className="my-2 h-10 w-full" />}
          {read && !things.length && <p className="py-2 text-sm text-muted-foreground">None yet.</p>}
          {choice && <SegmentedControl className={cn("mt-1 mb-2", stood && "absolute top-0 right-0 mt-0")} label={`How to see ${label}`} options={[{ value: "list", label: stood ? "On the scale" : "List" }, { value: "side", label: "Side by side" }]} value={side ? "side" : "list"} onValueChange={(v) => setSide(v === "side")} />}
          {choice && side ? (
            <Compare things={things} label={label} onAct={doing.onAct} onLeave={doing.onLeave} />
          ) : stood ? (
            <Board things={things} tick={tick} onLeave={doing.onLeave} />
          ) : (
          <ul ref={list} aria-labelledby={id} onKeyDown={move}>
            {rows.map((t) =>
              "says" in t && "yes" in t ? (
                <Done key={t.thing.at} s={t} next={next ? () => { doing.onChoose(next); requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-at="${CSS.escape(next.at)}"] [data-row="open"]`)?.focus()); } : null} />
              ) : (
                <Row key={t.at} t={t} here={at} time={time} line={hasLines} soon={!whole && !read && lined.has(kind)} tall={whole} doing={doing} onSettled={(s) => { setSettled([...settled, { ...s, i: rows.findIndex((r) => "at" in r && r.at === s.thing.at) }]); doing.onChoose(null); }} />
              ),
            )}
          </ul>
          )}
          {!(choice && side) && !(stood && !more) && (rest > 0 || more) && (
            <Button
              size="sm"
              variant="ghost"
              className="-ml-3.5 mt-1 pointer-coarse:min-h-11"
              onClick={() => {
                grew.current = rows.length;
                setAll(true);
                if (!hidden && more) setPages(pages + 1);
              }}
            >
              {span && dated ? "Look further back" : `Show ${hidden || Math.min(rest, 50)} more`}
              <span className="sr-only"> of {label}</span>
            </Button>
          )}
        </>
      )}
    </section>
  );
}

function Done({ s, next }: { s: Settled; next: (() => void) | null }) {
  const row = useRef<HTMLLIElement>(null);
  // The button that was pressed is gone: the reader carries on from what came of it.
  useEffect(() => row.current?.querySelector<HTMLElement>("p")?.focus(), []);
  return (
    <li ref={row} className="border-b border-border py-3 last:border-0">
      <p tabIndex={-1} className="text-sm wrap-anywhere text-foreground outline-none">
        {s.yes ? "You said yes. " : "You said no. "}
        <Receipt says={s.says} space={spaceOf(s.at)} />
      </p>
      <p className="text-xs text-muted-foreground">
        {s.thing.name}
        {s.undo ? ` · To undo: ${s.undo}` : ""}
      </p>
      <div className="-ml-3.5 flex flex-wrap items-center gap-1 pt-1">
        {next && (
          <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={next}>
            Read the next one
          </Button>
        )}
        <Go to={s.at} className="inline-flex h-8 items-center rounded-full px-3.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">
          See your answer
        </Go>
      </div>
    </li>
  );
}

// A receipt can name what it made by its address: that becomes the way there.
export function Receipt({ says, space }: { says: string; space: string }) {
  const at = space ? (says.match(/\S+/g) ?? []).map((w) => w.replace(/[.,;:]+$/, "")).find((w) => w.startsWith(`${encodeURIComponent(space)}/`) && w.split("/").length === 3) : undefined;
  if (!at) return says;
  const { kind, id } = partsOfAddress(at);
  const [before = "", ...after] = says.split(at);
  return (
    <>
      {before}
      <Go to={at}>{`${kind} ${id}`}</Go>
      {after.join(at)}
    </>
  );
}

function Row({ t, here, time, line, soon, tall, doing, onSettled }: { t: Thing; here: Address; time: Time; line: boolean; soon: boolean; tall: boolean; doing: Doing; onSettled: (s: Settled) => void }) {
  const open = doing.chosen === t.at;
  const id = useId();
  const s = leadOf(t.series);
  const space = spaceOf(t.at);
  // Among everything, a thing says whose it is.
  const whose = !here && partsOfAddress(t.at).kind && space !== "~" ? nameOf(space) : "";
  // Tract had it waiting and it can't be answered through the protocol yet: the board is where it ends.
  const board = t.kind === "waiting" && !t.waits ? () => doing.onBoard(space, partsOfAddress(t.at).id) : null;
  const toggle = () => doing.onChoose(open ? null : t);
  const near = () => prefetch(t.at);
  return (
    <li data-at={t.at} className="border-b border-border last:border-0">
      <div
        className={cn("group/r -mx-2 flex flex-wrap items-center gap-x-5 rounded-item px-2 py-2 sm:flex-nowrap", tall && s ? "sm:min-h-20" : "min-h-14", !s && "cursor-default hover:bg-surface")}
        // The row is a bigger target for the button in it; the button is what's announced.
        onClick={(e: MouseEvent) => {
          if ((e.target as Element).closest("a,button,svg[role]") || window.getSelection()?.toString()) return;
          toggle();
        }}
      >
        <div className={cn("min-w-0", line && s ? "order-1 flex-1 sm:order-none sm:w-64 sm:flex-none" : "flex-1")}>
          <a href={hashOf(t.at)} data-row="name" onPointerEnter={near} onPointerDown={near} onFocus={near} onClick={() => doing.onLeave(t.at)} className="block w-fit max-w-full text-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3">
            <span className={open ? "wrap-anywhere" : "line-clamp-2 wrap-anywhere sm:line-clamp-1"}>
              {whose && <span className="text-muted-foreground">{whose} </span>}
              {t.name}
            </span>
          </a>
          <StateSays state={t.state} says={t.says} name={t.name} day={s ? t.day : undefined} className={open ? "" : line && s ? "line-clamp-2" : "line-clamp-2 sm:line-clamp-1"} />
          {s && !s.judged && <p className="text-xs text-muted-foreground">{trust(s)}</p>}
        </div>
        {s ? <Line s={s} time={time} height={tall ? 64 : 40} className="order-3 w-full min-w-0 sm:order-none sm:w-auto sm:flex-1" /> : soon && <span aria-hidden="true" className="order-3 h-10 w-full sm:hidden" />}
        <div className="order-2 flex shrink-0 items-center gap-1 sm:order-none">
          {t.day && !s && <span className="text-xs text-muted-foreground tabular-nums">{dayWords(t.day)}</span>}
          <Button size={t.waits ? "sm" : "icon"} variant={t.waits && !open ? "secondary" : "ghost"} data-row="open" aria-expanded={open} aria-controls={id} aria-label={`${t.waits ? (open ? "Close" : "Answer") : "More about"} ${t.name}`} className={cn("pointer-coarse:min-h-11 pointer-coarse:min-w-11", !t.waits && "-mr-1 size-8")} onClick={toggle}>
            {t.waits ? (open ? "Close" : "Answer") : <ChevronDown aria-hidden="true" className={cn("transition-transform duration-150", open && "rotate-180")} />}
          </Button>
        </div>
      </div>
      {open && (
        <div id={id} className="pt-1 pb-5">
          {t.waits ? <Answer key={t.at} thing={t} onSettled={onSettled} /> : <Detail thing={t} onAct={(c) => doing.onAct(t, c)} onAsk={doing.onAsk} onBoard={board} />}
        </div>
      )}
    </li>
  );
}
