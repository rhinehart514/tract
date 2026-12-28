// Where Tract opens, and the same screen all the way down: everything, a product, a page, one thing
// done. It's a client of the protocol like any other (docs/adr/0036): what's here comes from `look`,
// what's done goes through `say`, and nothing in it knows what kinds of thing there are. At each depth:
// its name, its sentence, its line, what's in it, and one box that knows where you are.
//
// Down: a thing's name. Up: the path, or Back, which finds the row you came from. ⌘K goes to the box.

import { Plus, Settings } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address, Can, Group, Seen, Thing, Value } from "@protocol/types.ts";
import { addDays } from "@core/dates.ts";
import { valueText } from "@protocol/words.ts";
import { modalOpen } from "@/components/patterns/FloatPanel";
import { CopyLine } from "@/components/patterns/CopyLine";
import { Say } from "@/components/patterns/Say";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useKeys } from "@/hooks/useKeys";
import { nameOf, OPEN_KINDS, placeQuery, prefetch, useLook, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Answer, type Settled } from "./Answer";
import { Box, type BoxHandle, type Command } from "./Box";
import { Chart, Days } from "./Chart";
import { Businesses, BoardSkeleton, EmptyBoard, isAway } from "./Board";
import { Go, Links } from "./Detail";
import type { Dated, Span, Time } from "./Line";
import { Pull } from "./Pull";
import { Rail } from "./Rail";
import { endsOf, Receipt, Things, type Doing, type Ends } from "./Things";
import { Shape } from "./Tone";
import { standOf } from "./Track";
import { isSum, Worth } from "./Worth";
import { addressIn, hashOf, kindIn, spaceOf, WAITING } from "./where";

// Where you went in from each place, and how far down it you were.
const from = new Map<string, { to: string; scroll: number }>();
let shownBefore = false;

const FRESH = { span: null, point: null, chosen: null, settled: null, ends: {} };

const clock = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export interface OnBoards {
  // To every board at once: their bets, their setup and the day's budget, which the protocol doesn't have yet.
  onAll: () => void;
  // For when Everything can't be read at all: ones whose file only the app can put right, and the
  // rest, which may still be readable on their own.
  broken: { id: string; name: string }[];
  others: { id: string; name: string }[];
}

export function Now({ hash, boards, onBoard, onStart, onSettings }: { hash: string; boards: OnBoards; onBoard: (product: string, waiting?: string) => void; onStart: () => void; onSettings: () => void }) {
  const at = useMemo(() => addressIn(hash), [hash]);
  // All there is of one kind is a place too, with a name of its own: no address starts with "?".
  const kind = kindIn(hash);
  const place = kind ? `?${kind}` : at;
  const { seen, error, old, tick, retry } = useLook(placeQuery(at, kind));
  const t = useMemo(() => (kind && seen ? allOf(seen, kind) : (seen?.thing ?? null)), [kind, seen]);
  const name = t?.name ?? (kind ? KINDS[kind] ?? kind : nameOf(at));
  const space = spaceOf(at);
  const box = useRef<BoxHandle>(null);
  const main = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // Picked days, the open row and the day pointed at belong to the place they were picked in.
  const [here, setHere] = useState<{ place: string; span: Span | null; point: string | null; chosen: Thing | null; settled: Settled | null; ends: Record<string, Ends> }>({ place, ...FRESH });
  const mine = here.place === place ? here : { place, ...FRESH };
  const set = useCallback((next: Partial<typeof here>) => setHere((h) => ({ ...(h.place === place ? h : FRESH), place, ...next })), [place]);
  const onEnds = useCallback((k: string, e: Ends) => setHere((h) => ((was) => ({ ...was, place, ends: { ...was.ends, [k]: e } }))(h.place === place ? h : { ...h, ...FRESH })), [place]);

  // ---- moving between places

  const was = useRef<string | null>(null);
  useLayoutEffect(() => {
    const prev = was.current;
    was.current = place;
    if (prev === place || (prev === null && !shownBefore)) {
      shownBefore = true;
      return;
    }
    // Back, or up, to where you went in from: the row you left. Anywhere else: its name.
    const back = prev === null ? undefined : from.get(place);
    const row = back?.to === prev ? main.current?.parentElement?.querySelector<HTMLElement>(`[data-at="${CSS.escape(back.to)}"] [data-row="name"]`) : null;
    if (main.current) main.current.scrollTop = row ? (back?.scroll ?? 0) : 0;
    (row ?? title.current)?.focus({ preventScroll: true });
  }, [place]);
  const leave = useCallback((to: string) => void from.set(place, { to, scroll: main.current?.scrollTop ?? 0 }), [place]);
  const go = useCallback((to: Address) => void (window.location.hash = hashOf(to)), []);

  const stale = old !== null && t !== null;
  // Answered here: it stops waiting, so its address leads nowhere. That's it done, not a failure.
  const answered = mine.settled ? `${mine.settled.yes ? "You said yes." : "You said no."} ${mine.settled.says}` : "";
  const settledName = mine.settled ? mine.settled.thing.name : "";
  useEffect(() => {
    document.title = `${stale ? "Not up to date · " : ""}${settledName ? `${clip(settledName, 40)}: ${clip(answered, 70)}` : t ? `${clip(name, 40)}${t.says === name ? "" : `: ${clip(t.says, 70)}`}` : error ? `Couldn't read ${name}` : name} · Tract`;
  }, [name, t, stale, error, settledName, answered]);

  useKeys((e) => {
    if (modalOpen()) return;
    if ((e.metaKey || e.ctrlKey) && e.key === "k") {
      e.preventDefault();
      box.current?.focus();
    } else if (e.key === "Escape" && !e.defaultPrevented && (mine.point || mine.span)) set(mine.point ? { point: null } : { span: null });
  });

  // ---- one time for every line on screen

  const groups = useMemo(() => seen?.groups ?? [], [seen]);
  // The place's own lines, the ones that came with it, and the ones its lists have read since.
  const own = useMemo(() => endsOf([...(t ? [t] : []), ...groups.flatMap((g) => g.things)]), [t, groups]);
  const read = mine.ends;
  const [ends, dated] = useMemo(() => {
    const all = [own, ...Object.values(read)].flatMap((e) => e ?? []).sort();
    const first = all[0] ?? "";
    const last = all.at(-1) ?? "";
    // Anything in here with a day and a clear answer is marked on the line it happened under.
    const marks = groups.slice(0, OPEN_KINDS).flatMap((g) => g.things.flatMap((x): Dated[] => (x.day && x.state ? [{ at: x.at, day: x.day, name: x.name, tone: x.state.tone }] : [])));
    return [{ first, last: last > first ? last : first && addDays(first, 1) }, marks];
  }, [own, read, groups]);
  const { point, span, chosen } = mine;
  const time: Time = useMemo(() => ({ from: ends.first, to: ends.last, point, span, onPoint: (d) => set({ point: d }), onSpan: (s) => set({ span: s }) }), [ends, point, span, set]);

  // ---- what can be done

  const doing: Doing = {
    chosen: chosen?.at ?? null,
    onChoose: (x) => set({ chosen: x }),
    onAct: (x, c) => box.current?.ask(x.at, c),
    onAsk: () => box.current?.focus(),
    onBoard,
    onLeave: leave,
  };
  // Asking an agent in plain words is what the box is for; every other act is offered by name.
  const assume = t?.can?.find((c) => c.act === "assume");
  const acts = (t?.can ?? []).filter((c) => c.act !== "work" && c !== assume);
  // Something that stands somewhere: its pages and its money are drawn, so the rest of what's known isn't.
  const weighed = t !== null && standOf(t) !== null;
  const facts = (t?.values ?? []).filter((v) => !weighed || !(isSum(v) || ["for", "against", "wrong"].includes(v.id)));
  // Somebody's own words are the biggest on their screen; everywhere else, it's what Tract has to say.
  const trying = t !== null && at === space && t.state?.id === "exploring";
  const words = weighed || trying || t?.kind === "goal";
  // A business after one thing says it under its name; after several, they're listed.
  const goals = trying ? groups.find((g) => g.kind === "goal")?.things.filter((g) => !isAway(g)) ?? [] : [];
  const only = goals.length === 1 ? goals[0] : undefined;
  // Inside a business, what can be done with the thing is right under its name.
  const deep = partsOfAddress(at).kind !== "";
  const inProduct = space !== "" && space !== "~";
  const commands: Command[] = [
    ...(inProduct ? [{ id: "board", label: `Open ${nameOf(space)}'s board`, run: () => onBoard(space) }] : []),
    { id: "start", label: "Start another product", run: onStart },
    { id: "settings", label: "Settings", run: onSettings },
  ];
  // What waits here, however far down it is. One count of it, the server's, wherever it's said.
  const waits = kind ? undefined : groups.find((g) => g.things.some((x) => x.waits ?? x.kind === "waiting"));
  const toWaits = () => {
    const h = main.current?.querySelector<HTMLElement>(`[data-kind="${CSS.escape(waits?.kind ?? "")}"] h2`);
    h?.focus();
    h?.scrollIntoView({ block: "start" });
  };
  const outside = space === "~" || kind !== "";
  const root = useOnce(outside ? placeQuery("") : null).seen;
  const holding = outside ? (root?.groups ?? []) : at ? [] : groups;
  const products = holding.flatMap((g) => g.things).filter((x) => x.at && !partsOfAddress(x.at).kind);
  // Ones still working out what to do stand beside each other by their best idea, so the list leaves them out.
  const working = at || kind ? [] : products.filter((p) => p.state?.id === "exploring");
  const shown = groups.map((g): Group => (working.length && g.things.some((x) => working.includes(x)) ? ((things) => ({ ...g, things, total: g.total - (g.things.length - things.length) }))(g.things.filter((x) => !working.includes(x))) : g));
  const toBoards = !at && (
    <Button size="sm" variant="ghost" className="-ml-3.5 pointer-coarse:min-h-11" onClick={boards.onAll}>
      Open every board's bets and budget
    </Button>
  );

  const loading = !t && !error;
  // Come to straight from a link, all that's known of it is its number: that isn't a name.
  const unnamed = loading && name === partsOfAddress(at).id;
  const unread = t && !kind && !own && !partsOfAddress(at).kind && space !== "~" && t.state?.id !== "exploring" && (at !== "" || products.length > 0);
  return (
    <div className="on-ground flex min-h-0 flex-1">
      <a href="#main" onClick={(e) => { e.preventDefault(); title.current?.focus(); }} className="sr-only z-popover focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground">
        Skip to what's here
      </a>
      <a href="#box" onClick={(e) => { e.preventDefault(); box.current?.focus(); }} className="sr-only z-popover focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground">
        Skip to find or ask
      </a>
    <Rail at={at} followed={!at && !kind} tick={tick} onStart={onStart} />
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-1 px-4 sm:px-6 pointer-coarse:h-14">
        <nav aria-label="Where you are" className="min-w-0 flex-1 text-sm">
          <ol className="flex min-w-0 items-center">
            {pathTo(at, kind, seen).map((p, i) => (
              <li key={p.to} className={cn("flex items-center", i > 0 && "min-w-0")}>
                {i > 0 && <span aria-hidden="true" className="px-1.5 text-muted-foreground">/</span>}
                <Go to={p.to} className="truncate rounded-item text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">{p.name}</Go>
              </li>
            ))}
          </ol>
        </nav>
        {waits &&
          (at ? (
            <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={toWaits}>
              <Waits n={waits.total} />
            </Button>
          ) : (
            <span data-at={`?${waits.kind}`}>
              <a href={WAITING} data-row="name" onPointerEnter={() => prefetch("", waits.kind)} onFocus={() => prefetch("", waits.kind)} onClick={() => leave(`?${waits.kind}`)} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">
                <Waits n={waits.total} />
              </a>
            </span>
          ))}
        {inProduct && <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => onBoard(space)}>Board</Button>}
        {!at && !kind && (
          <Tooltip label="Start another product">
            <Button variant="ghost" size="icon" className="size-8 lg:hidden pointer-coarse:size-11" aria-label="Start another product" onClick={onStart}><Plus /></Button>
          </Tooltip>
        )}
        <Tooltip label="Settings">
          <Button variant="ghost" size="icon" className="size-8 pointer-coarse:size-11" aria-label="Settings" onClick={onSettings}><Settings /></Button>
        </Tooltip>
      </header>

      <main ref={main} id="main" aria-busy={loading} className="min-h-0 flex-1 scroll-pt-4 scroll-pb-44 overflow-y-auto">
        <div className="mx-auto max-w-6xl space-y-9 px-4 pt-3 pb-48 sm:px-8 sm:pt-6" onPointerLeave={() => mine.point && set({ point: null })}>
          <section aria-label="What matters here" className={cn("space-y-2", !words && "max-w-[68ch]", t?.kind === "goal" && "lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-10 lg:gap-y-2 lg:space-y-0")}>
            {stale && (
              <p className="flex items-baseline gap-2 text-sm font-medium text-foreground">
                <Shape tone="bad" className="translate-y-0.5" />
                <span>
                  Not up to date. Tract stopped answering, so this is how things stood at {clock(old)}.{" "}
                  <button type="button" onClick={retry} className="underline underline-offset-4 outline-none focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">Try now</button>
                </span>
              </p>
            )}
            <h1 ref={title} tabIndex={-1} className="max-w-[68ch] space-y-1 outline-none">
              <span className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1 wrap-anywhere text-foreground", words ? (weighed || trying ? "title-lead" : "title-place") : "text-sm font-semibold")}>
                <span className="text-balance">{unnamed ? <><span className="sr-only">Reading it</span><Skeleton className="h-6 w-80 max-w-[70vw]" /></> : t || !error ? name : mine.settled ? mine.settled.thing.name : `Couldn't read ${name}`}</span>
                {t?.state && !(weighed && ["backed", "against", "guess"].includes(t.state.id)) && !(t.kind === "goal" && t.state.id === "open") && !t.says.toLowerCase().startsWith(t.state.label.toLowerCase()) && (
                  <span className={cn("flex items-center gap-1.5 text-sm font-medium tracking-normal", t.state.tone === "bad" ? "text-destructive" : "text-foreground")}>
                    <span className="sr-only">: </span>
                    <Shape tone={t.state.tone} />
                    {t.state.label}
                  </span>
                )}
              </span>
              {t && t.says !== t.name && (
                <>
                  <span className="sr-only">. </span>
                  <span className={cn("block wrap-anywhere tabular-nums", t.kind === "goal" && groups.some((g) => g.kind === "idea" && g.total > 0) && "sr-only", words ? "max-w-[68ch] text-sm text-muted-foreground" : cn("title-place text-balance", stale ? "text-muted-foreground" : "text-foreground"))}>{t.says}</span>
                </>
              )}
              {!t && !error && (
                <>
                  <span className="sr-only">. Reading it now.</span>
                  <Skeleton className="h-8 w-2/3" />
                </>
              )}
            </h1>
            {!t && error && !mine.settled && (
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>{error.message}</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={retry}>Try again</Button>
                  {boards.broken.map((b) => <Button key={b.id} size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => onBoard(b.id)}>Put {b.name} right</Button>)}
                </div>
                {!at && !kind && boards.others.length > 0 && <Links links={boards.others.map((p) => ({ as: "go into one on its own", to: addressOf(p.id), name: p.name }))} />}
                {toBoards}
              </div>
            )}
            {t && t.kind !== "goal" && <More key={place} lines={t.waits ? [] : (t.more ?? [])} />}
            {only && <p className="max-w-[60ch] pt-1 text-lede" data-at={only.at}><a href={hashOf(only.at)} data-row="name" onPointerEnter={() => prefetch(only.at)} onFocus={() => prefetch(only.at)} onClick={() => leave(only.at)} className="font-medium text-foreground underline decoration-border decoration-2 underline-offset-4 outline-none hover:decoration-foreground focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-ring">{only.name}</a></p>}
            {t && <Links links={(t.links ?? []).filter((l) => !(weighed && l.as === "for"))} />}
            {t?.open && <p className="text-sm"><a href={t.open.url} target="_blank" rel="noreferrer" className="text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60">{t.open.label}<span className="sr-only">, in a new tab</span></a></p>}
            {deep && !mine.settled && acts.length > 0 && (
              <div role="group" aria-label="What you can do" className={cn("flex shrink-0 flex-wrap items-center gap-1.5", t?.kind === "goal" ? "pt-1 lg:col-start-2 lg:row-start-1 lg:items-start lg:self-start lg:pt-0" : "pt-2")}>
                {acts.map((c, i) => (
                  <Tooltip key={c.act} label={c.then}>
                    {/* Nothing in it yet: the first thing to do is the thing to do. */}
                    <Button size="sm" variant={i ? "ghost" : groups.some((g) => g.total > 0) || acts.length < 2 || t?.state?.id === "working" ? "secondary" : "default"} className="pointer-coarse:min-h-11" onClick={() => box.current?.ask(at, c)}>{c.label}</Button>
                  </Tooltip>
                ))}
              </div>
            )}
            {unread && !working.length && (
              <div className="space-y-2 pt-1">
                <p className="text-sm text-muted-foreground">Your agents have probably looked some numbers up already. This reads them out of the Claude Code sessions on this computer; nothing leaves it.</p>
                <CopyLine text="tract overhear --past" className="max-w-sm" />
              </div>
            )}
          </section>

          {mine.settled ? (
            <p className="text-sm text-foreground">
              {mine.settled.yes ? "You said yes. " : "You said no. "}
              <Receipt says={mine.settled.says} space={space} />
              {mine.settled.undo && <span className="text-muted-foreground"> To undo: {mine.settled.undo}</span>} <Go to={mine.settled.at}>See your answer</Go>
            </p>
          ) : (
            t?.waits && <Answer key={at} thing={t} onSettled={(s) => { set({ settled: s }); title.current?.focus(); }} />
          )}
          {t?.kind === "waiting" && !t.waits && !mine.settled && <Button variant="secondary" size="sm" className="pointer-coarse:min-h-11" onClick={() => onBoard(space, partsOfAddress(at).id)}>Finish it on the board</Button>}

          {t && ends.first && (
            <div className={t.series?.length ? "" : "mb-2"}>
              <Days key={place} time={time} seen={dated} />
              <Chart key={`${place}c`} thing={t} time={time} marks={dated.filter((d) => d.tone === "good" || d.tone === "bad")} />
            </div>
          )}
          {t && weighed && !isAway(t) && assume && <Worth key={at} thing={t} can={assume} tick={tick}><Facts values={facts} narrow /></Worth>}
          {t && weighed && <Pull key={`${at}p`} at={at} given={groups.find((g) => g.kind === "evidence")?.things ?? []} total={groups.find((g) => g.kind === "evidence")?.total ?? 0} pages={standOf(t) ?? { for: 0, against: 0 }} tick={tick} wrong={String(t.values?.find((v) => v.id === "wrong")?.value ?? "")} onAct={doing.onAct} />}
          {t && !t.series?.some((s) => s.days.length) && facts.length > 0 && !(weighed && !isAway(t)) && !trying && (weighed ? <Facts values={facts} /> : <Values values={facts} />)}
          {t?.kind === "goal" && !isAway(t) && !groups.some((g) => g.kind === "idea" && g.total > 0) && <EmptyBoard goal={t.name} busy={t.state?.id === "working"} says={t.state?.id === "working" ? "Ideas land here as they’re found" : "Nothing stands here yet"} then={t.can?.find((c) => c.act === "explore")?.then ?? ""} />}
          {loading && ["goal", "idea"].includes(partsOfAddress(at).kind) && <BoardSkeleton />}
          {working.length > 0 && <Businesses products={working} tick={tick} onLeave={leave} />}

          {t && groups.length + (at || kind ? 0 : 1) > 0 && (
            <div className="space-y-1">
              {/* What was said is the record of what's above it, and evidence is read with its idea: there when you want them. */}
              {shown.map((g, i) => g.total > 0 && !(weighed && g.kind === "evidence") && !(only && g.kind === "goal") && <Things key={`${place} ${g.kind}`} at={at} kind={g.kind} label={g.label} group={g} first={i < OPEN_KINDS && !(g.kind === "said" || (g.kind === "evidence" && !deep))} tick={tick} time={time} doing={doing} onEnds={onEnds} />)}
              {!at && !kind && <OtherKinds had={groups.map((g) => g.kind)} tick={tick} time={time} doing={doing} onEnds={onEnds} />}
              {kind && toBoards}
            </div>
          )}

          {trying && facts.length > 0 && <Facts values={facts} />}

          {/* What came back from looking is a day's opinion: it's read after where things stand now. */}
          {t?.kind === "goal" && (t.more ?? []).length > 0 && (
            <section aria-label="What was found" className="max-w-[72ch]">
              <h2 className="pb-1 text-sm font-medium">What the agent said</h2>
              <More key={place} lines={t.more ?? []} />
            </section>
          )}

          {!deep && acts.length > 0 && (
            <section aria-labelledby="can" className="space-y-1">
              <h2 id="can" className="text-sm font-medium text-foreground">What you can ask for</h2>
              <ul>
                {acts.map((c: Can) => (
                  <li key={c.act} className="flex flex-col gap-x-5 border-b border-border py-2 last:border-0 sm:flex-row sm:items-baseline">
                    <button type="button" onClick={() => box.current?.ask(at || "~", c)} className="shrink-0 rounded-item text-left text-sm text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60 sm:w-64 pointer-coarse:min-h-11">{c.label}</button>
                    <p className="text-xs text-muted-foreground">{c.then}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>

      <section aria-label="Find or ask" id="box" className="pointer-events-none fixed inset-x-0 bottom-0 z-bar lg:left-60 bg-linear-to-t from-ground via-ground/90 to-transparent px-4 pt-8 pb-4 sm:pb-6">
        <div className="pointer-events-auto mx-auto max-w-2xl">
          <Box ref={box} at={at} name={unnamed ? "this" : name} version={t?.version} offered={t?.can ?? []} chosen={chosen} span={span} products={products} commands={commands} onGo={go} onUnchoose={() => set({ chosen: null })} onUnspan={() => set({ span: null })} />
        </div>
      </section>
      <Heard key={place} t={t} answered={answered} stale={stale} failed={!t && error ? error.message : ""} />
    </div>
    </div>
  );
}

// Known from the address before the answer's here, so the way up never blinks.
const pathTo = (at: Address, kind: string, seen: Seen | null): { to: Address; name: string }[] => {
  if (kind) return [{ to: "", name: "Everything" }];
  if (seen?.thing) return seen.path;
  const { space, kind: inside } = partsOfAddress(at);
  return space ? [{ to: "", name: "Everything" }, ...(inside ? [{ to: at.split("/")[0] ?? "", name: nameOf(at.split("/")[0] ?? "") }] : [])] : [];
};

// What there is of one kind, as a place: called what the server calls it, and how many there are.
const KINDS: Record<string, string> = { waiting: "Waiting on you" };
const allOf = (seen: Seen, kind: string): Thing | null => {
  const g = seen.groups.find((x) => x.kind === kind);
  return g && seen.thing ? { at: "", kind: "list", name: g.label, says: waitWords(g), version: seen.version } : null;
};
const waitWords = (g: Group): string => {
  if (!g.total) return "Nothing waits on you.";
  const all = `${g.total} ${g.total === 1 ? "thing waits" : "things wait"} on you.`;
  const here = g.things.filter((x) => x.waits).length;
  const rest = g.total - here;
  if (g.more) return all;
  if (!here) return `${all} ${rest === 1 ? "It's" : "They're"} finished on ${rest === 1 ? "its board" : "their boards"}.`;
  return rest ? `${all} You can answer ${here} here, and ${rest} on ${rest === 1 ? "its board" : "their boards"}.` : `${all} You can answer ${g.total === 1 ? "it" : "them all"} here.`;
};
const Waits = ({ n }: { n: number }) => (
  <>
    <Shape tone="wait" className="size-3!" />
    <span className="whitespace-nowrap tabular-nums">
      {n} waiting<span className="max-sm:sr-only"> on you</span>
    </span>
  </>
);

// The first few lines, and the rest when asked for.
const LINES = 3;
function More({ lines }: { lines: string[] }) {
  const [all, setAll] = useState(false);
  if (!lines.length) return null;
  return (
    <div className="space-y-1.5">
      {(all ? lines : lines.slice(0, LINES)).map((l) => <p key={l} className="text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground tabular-nums">{l}</p>)}
      {lines.length > LINES && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="rounded-item text-sm text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">
          {all ? "Less" : `${lines.length - LINES} more`}
        </button>
      )}
    </div>
  );
}

const bare = (v: Value): Value => ({ id: v.id, label: v.label, value: v.value, ...(v.unit ? { unit: v.unit } : {}) });
// A few facts beside each other, each under its name.
function Facts({ values, narrow = false }: { values: Value[]; narrow?: boolean }) {
  return (
    <section aria-label="What's known about it">
      <dl className={cn("text-sm tabular-nums", narrow ? "grid gap-x-12 gap-y-4 sm:max-xl:grid-cols-3" : "flex flex-wrap gap-x-12 gap-y-5 border-t border-scale pt-4")}>
        {values.map((v) => (
          <div key={v.id} className={narrow ? "" : "max-w-[34ch] min-w-32 flex-1 basis-56"}>
            <dt className="text-xs text-muted-foreground">{v.label}</dt>
            <dd className={cn("pt-1 wrap-anywhere", typeof v.value === "number" ? "title-place" : "", v.value === null ? "text-muted-foreground" : "text-foreground")}>{typeof v.value === "number" ? valueText(bare(v)) : valueText(v)}</dd>
            {typeof v.value === "number" && v.over && <dd className="text-xs text-muted-foreground">{valueText(v).split(", ").slice(1).join(", ")}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

function Values({ values }: { values: Value[] }) {
  return (
    <section aria-label="What's known about it">
      <dl className="max-w-[68ch] text-sm tabular-nums">
        {values.map((v) => (
          <div key={v.id} className="gap-x-6 border-b border-border py-2.5 last:border-0 sm:grid sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="text-muted-foreground">{v.label}</dt>
            <dd className={cn("wrap-anywhere", v.value === null ? "text-muted-foreground" : "text-foreground")}>{valueText(v)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// Everything answers with products and what waits. Every other kind there is can be opened across all
// of them, by the names the environment gives them.
function OtherKinds({ had, tick, time, doing, onEnds }: { had: string[]; tick: number; time: Time; doing: Doing; onEnds: (kind: string, e: Ends) => void }) {
  const { seen: about, error } = useOnce({ at: "~", kind: "kind" });
  const kinds = about?.groups.flatMap((g) => g.things).filter((k) => !had.includes(partsOfAddress(k.at).id)) ?? [];
  if (!about && error) return <p className="text-sm text-muted-foreground">What else there is couldn't be read. {error.message}</p>;
  if (!kinds.length) return null;
  return (
    <div className="space-y-1 border-t border-border pt-4">
      {kinds.map((k) => <Things key={k.at} at="" kind={partsOfAddress(k.at).id} label={k.name} first={false} tick={tick} time={time} doing={doing} onEnds={onEnds} />)}
    </div>
  );
}

// What changed, for someone who can't see it change: the sentence when it's a new one, and when what's
// here stops being kept up to date.
function Heard({ t, answered, stale, failed }: { t: Thing | null; answered: string; stale: boolean; failed: string }) {
  const [first] = useState(t?.says ?? null);
  const [everOld, setEverOld] = useState(false);
  if (stale && !everOld) setEverOld(true);
  return <Say>{answered ? answered : stale ? "Not up to date: Tract stopped answering." : failed ? `Couldn't read it. ${failed}` : t && t.says !== first ? `${everOld ? "Up to date again. " : ""}${t.says}` : everOld ? "Up to date again." : ""}</Say>;
}
