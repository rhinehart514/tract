// Where Tract opens, and the same screen all the way down: everything, a product, a part of it, a
// page. At each depth: what matters in a sentence, the things here as lines on one time, what was
// done and what came of it, and one box that knows where you are.
//
// Down: open a line. Up: Esc or the path. Drag along any line to ask about those days. J and K (or
// the arrows) walk the rows, ⌘K or / goes to the box.

import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Settings, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { addDays, daysFrom } from "@core/dates.ts";
import { askOn, type Happened, type OnDay, type ShiftSeen } from "@core/record.ts";
import type { ProductSummary } from "@core/types.ts";
import { CopyLine } from "@/components/patterns/CopyLine";
import { modalOpen, typing } from "@/components/patterns/FloatPanel";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tooltip } from "@/components/ui/tooltip";
import { useKeys } from "@/hooks/useKeys";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import type { Place } from "@/lib/route";
import { cn, monthDay, plural } from "@/lib/utils";
import { Box, type BoxHandle, type Choice } from "./Box";
import { Changes, type Item } from "./Changes";
import { Line, type Mark, type Span } from "./Line";
import { Track, type Thing } from "./Track";
import { breakShort, breakWords, fell, lineOf, many, moved, partName, partsIn, plainChange } from "./words";

const RECENT = 21;
const FRESH = 60_000;
const RANK = { worked: 0, hurt: 1, waiting: 2, seen: 3, none: 4 } as const;

const recentOf = (h: Happened | undefined): ShiftSeen | undefined => h?.shifts.find((s) => daysFrom(s.day, h.today) <= RECENT);
const marksOf = (h: Happened): Mark[] => h.history.filter((c) => !c.under && (c.answer === "worked" || c.answer === "hurt")).map((c) => ({ id: c.id, day: c.day, says: plainChange(c.says), answer: c.answer }));
const list = (xs: string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

// What broke, said whole: how much, where, whether it was only here, what was done, when it can be told.
function storyOf(h: Happened, s: ShiftSeen, whole = true): string[] {
  const calm = s.elsewhere.filter((e) => e.times > 0.6 && e.times < 1.6).map((e) => e.site);
  const same = s.elsewhere.filter((e) => (fell(s) ? e.times <= 0.6 : e.times >= 1.6)).map((e) => e.site);
  const done = fell(s) ? s.since[0] : undefined;
  return [
    [`${many(s.before)} a day before, ${many(s.after)} since.`, whole && s.where[0] ? `Most of it is ${partName(s.where[0].about)}, ${many(s.where[0].before)} to ${many(s.where[0].after)}${s.where.length > 1 ? `, then ${list(s.where.slice(1, 3).map((w) => partName(w.about)))}` : ""}.` : "", same.length ? `${list(same)} did the same, so it may not be about this product.` : calm.length ? `${list(calm)} didn't move.` : ""].filter(Boolean).join(" "),
    done ? `Done about it on ${monthDay(done.day)}: ${plainChange(done.says)}.${askOn(done.day) > h.today ? ` Whether it helped can be told from ${monthDay(askOn(done.day))}.` : ""}` : fell(s) ? "Nothing done about it that Tract can see." : "",
  ].filter(Boolean);
}

export function Now({ products, place, onPlace, onBoard, onStart, onSettings }: { products: ProductSummary[]; place: Place; onPlace: (p: Place) => void; onBoard: (product: string) => void; onStart: () => void; onSettings: () => void }) {
  const qc = useQueryClient();
  const live = products.filter((p) => !p.missing && !p.problem);
  const all = useQueries({ queries: live.map((p) => ({ queryKey: keys.happened(p.id), queryFn: () => api.happened(p.id), staleTime: FRESH })) });
  const deep = useQuery({ queryKey: keys.happened(place?.product ?? "", place?.at ?? ""), queryFn: () => api.happened(place?.product ?? "", place?.at ?? undefined), enabled: Boolean(place?.at), staleTime: FRESH });
  const work = useQuery({ queryKey: keys.workspace(place?.product ?? ""), queryFn: () => api.workspace(place?.product ?? ""), enabled: place !== null, staleTime: FRESH });
  const portfolio = useQuery({ queryKey: keys.portfolio, queryFn: api.portfolio, staleTime: FRESH });
  const [metric, setMetric] = useState<"views" | "clicks">("views");
  // Days picked belong to where they were picked.
  const here = place ? `${place.product}${place.at ?? ""}` : "";
  const [picked, setPicked] = useState<{ here: string; span: Span } | null>(null);
  const span = picked?.here === here ? picked.span : null;
  const setSpan = (s: Span | null) => setPicked(s && { here, span: s });
  const [note, setNote] = useState<string | null>(null);
  const box = useRef<BoxHandle>(null);
  const main = useRef<HTMLElement>(null);

  const read = useMemo(() => new Map(live.map((p, i) => [p.id, all[i]?.data])), [live, all]);
  const nameOf = (id: string) => products.find((p) => p.id === id)?.name ?? id;
  const whole = place ? read.get(place.product) : undefined;
  const h = place?.at ? deep.data : whole;
  // Numbers already here stay on screen when reading them again fails.
  const failed = h ? null : place ? (place.at ? deep.error : all[live.findIndex((p) => p.id === place.product)]?.error) : all.length > 0 && all.every((q) => q.isError && !q.data) ? all[0]?.error : null;
  const loading = !failed && (place ? !h : all.some((q) => q.isPending) && !all.some((q) => q.data));

  // One time for every line on screen.
  const seenIn = place ? [h] : [...read.values()];
  const ends = seenIn.flatMap((x) => (x?.lines.length ? [lineOf(x, metric)?.days ?? []] : [])).filter((d) => d.length);
  const from = ends.map((d) => d[0]?.day ?? "").sort()[0] ?? "";
  const to = ends.map((d) => d[d.length - 1]?.day ?? "").sort().pop() ?? "";
  const hasClicks = seenIn.some((x) => x?.lines.some((l) => l.metric === "clicks"));

  const up = () => onPlace(place?.at ? { product: place.product, at: null } : null);
  const near = (product: string, at: string | null) => () => void qc.prefetchQuery({ queryKey: keys.happened(product, at ?? ""), queryFn: () => api.happened(product, at ?? undefined), staleTime: FRESH });
  const toneOf = (before: number, now: number): Thing["tone"] => (before + now < 10 ? undefined : now < before * 0.6 ? "down" : now > before * 1.6 ? "up" : undefined);

  const productThing = (p: ProductSummary): Thing => {
    const x = read.get(p.id);
    const s = recentOf(x);
    // What broke is shown on the line it broke in, whichever that is.
    const l = (s?.metric === metric && x?.lines.find((c) => c.source === s.source && c.metric === metric)) || lineOf(x, metric);
    const now = l ? ((w) => w.reduce((n, d) => n + (d.value ?? 0), 0) / Math.max(1, w.length))(l.days.filter((d) => d.value !== null).slice(-7)) : 0;
    return { id: p.id, name: p.name, sub: !x ? (all[live.indexOf(p)]?.isError ? "Couldn't be read" : "Reading…") : !l ? "" : s && s.metric === metric ? breakShort(s) : `${many(now)} ${metric} a day`, tone: s && s.metric === metric ? (fell(s) ? "down" : "up") : undefined, days: l?.days ?? [], breaks: x?.shifts.filter((b) => b.source === l?.source).map((b) => b.day) ?? [], marks: x ? marksOf(x) : [], open: () => onPlace({ product: p.id, at: null }), near: near(p.id, null) };
  };
  const partThing = (product: string) => (p: ReturnType<typeof partsIn>[number]): Thing => ({
    id: p.about,
    name: partName(p.about, place?.at),
    sub: `${many(p.now)} a day${moved(p.before, p.now) ? `, ${moved(p.before, p.now)}` : ""}`,
    tone: toneOf(p.before, p.now),
    days: p.days ?? [],
    ...(p.about === place?.at ? {} : { open: () => onPlace({ product, at: p.about }), near: near(product, p.about) }),
  });

  // The thing you're in, its own line whole, then what it's made of.
  const parts = partsIn(h, metric).filter((p) => p.days && p.about !== place?.at);
  const things: Thing[] = place ? parts.map(partThing(place.product)) : [
    ...live.map(productThing),
    // One Tract can't read is still yours: its row says so, and opens where it can be put right.
    ...products.filter((p) => !live.includes(p)).map((p): Thing => ({ id: p.id, name: p.name, sub: p.missing ? "Its file is gone" : "Its file can't be read", tone: "down", days: [], open: () => onBoard(p.id) })),
  ];
  // Before its own numbers land, the line it had one step up stands in: nothing blinks.
  const mine = h ? lineOf(h, metric)?.days : place?.at ? partsIn(whole, metric).find((p) => p.about === place.at)?.days : undefined;

  const items: Item[] = (place ? (h ? [[place.product, h] as const] : []) : live.flatMap((p) => { const x = read.get(p.id); return x ? [[p.id, x] as const] : []; }))
    .flatMap(([id, x]) => x.history.map((c): Item => ({ ...c, product: id, site: x.sites[0], ...(place ? {} : { name: nameOf(id) }) })))
    .filter((c) => !span || (c.day >= span.from && c.day <= span.to))
    .sort((a, b) => RANK[a.answer] - RANK[b.answer] || (a.answer === "worked" || a.answer === "hurt" ? Number(b.got.endsWith("clicks")) - Number(a.got.endsWith("clicks")) || b.size - a.size : 0) || (a.day < b.day ? 1 : -1));

  const broke = (place ? [] : live.flatMap((p) => { const x = read.get(p.id); const s = recentOf(x); return x && s ? [{ p, x, s }] : []; })).sort((a, b) => Number(fell(b.s)) - Number(fell(a.s)) || (a.s.day < b.s.day ? 1 : -1));
  const lead = place ? (h && h.shifts[0] ? { x: h, s: h.shifts[0], p: null } : null) : (broke[0] ?? null);
  const nextUp = items.filter((c) => c.answer === "waiting" && c.ask).sort((a, b) => ((a.ask ?? "") < (b.ask ?? "") ? -1 : 1))[0];

  const waitingHere = place ? products.find((p) => p.id === place.product)?.waiting : products.reduce((n, p) => n + p.waiting, 0);
  const asked = (work.data?.requests ?? []).filter((r) => r.status === "running" || r.status === "open").slice(0, 3);

  const title = place ? (place.at ? partName(place.at) : nameOf(place.product)) : "everything";
  const about = place ? `${title}${span ? `, ${monthDay(span.from)} to ${monthDay(span.to)}` : ""}` : "your products";
  // What an agent is told with the person's words: where they were standing, what they'd picked, what Tract knows.
  const told = (product: string, words: string): string => {
    const x = place?.at ? h : read.get(product);
    const s = x?.shifts[0];
    return [words, "", `They were looking at ${nameOf(product)}${place?.at ? `, ${place.at}` : ""}${span ? `, ${span.from} to ${span.to}` : ""} in Tract.`, x && s ? `${breakWords(s)}. ${storyOf(x, s, !place?.at).join(" ")}` : "", "what_happened has the rest."].filter((l, i) => l || i === 1).join("\n");
  };
  const targets = place ? [place.product] : live.map((p) => p.id);
  const runner = place ? work.data?.runner : portfolio.data?.runner;
  const asks = targets.flatMap((id) => [
    {
      id: `ask-${id}`,
      label: place ? (runner ? `Ask ${runner}` : "Leave it for your agent") : `${runner ? `Ask ${runner}` : "Leave it for your agent"}, about ${nameOf(id)}`,
      run: async (words: string) => {
        await api.request(id, [], told(id, words).slice(0, 2000), words.slice(0, 300));
        void qc.invalidateQueries({ queryKey: keys.workspace(id) });
        setNote(runner ? `Asked about ${nameOf(id)}.` : "Saved. No agent can start from here yet, so the next one that connects picks it up.");
      },
    },
    ...(place ? [{ id: `copy-${id}`, label: "Copy it, with what Tract knows, for another agent", run: async (words: string) => { await navigator.clipboard.writeText(told(id, words)); setNote("Copied."); } }] : []),
  ]);
  const choices: Choice[] = [
    ...live.map((p) => ({ id: p.id, label: p.name, meta: "Product", run: () => onPlace({ product: p.id, at: null }) })),
    ...(place ? [place.product] : live.map((p) => p.id)).flatMap((id) => partsIn(read.get(id)).map((p) => ({ id: id + p.about, label: partName(p.about), meta: place ? "Part" : nameOf(id), run: () => onPlace({ product: id, at: p.about }) }))),
    ...(place ? [{ id: "board", label: "Open the board", meta: "Go", run: () => onBoard(place.product) }] : []),
    { id: "waiting", label: "What's waiting on you", meta: "Go", run: () => (window.location.hash = "#/waiting") },
    { id: "start", label: "Start another product", meta: "Do", run: onStart },
    { id: "settings", label: "Settings", meta: "Go", run: onSettings },
  ];

  useKeys((e) => {
    if (modalOpen()) return;
    if ((e.metaKey || e.ctrlKey) && e.key === "k") box.current?.focus();
    else if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    else if (e.key === "/") box.current?.focus();
    else if (e.key === "Escape") {
      if (span) setSpan(null);
      else if (place) up();
      else return;
    } else if (["j", "k", "ArrowDown", "ArrowUp"].includes(e.key)) {
      const rows = [...(main.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
      const i = rows.indexOf(document.activeElement as HTMLElement);
      rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === "j" || e.key === "ArrowDown" ? 1 : -1)))]?.focus();
    } else return;
    e.preventDefault();
  });

  const crumb = "text-muted-foreground outline-none hover:text-foreground focus-visible:underline";
  const slash = <span aria-hidden="true" className="px-1.5 text-muted-foreground/60">/</span>;
  const empty = !loading && !failed && !ends.length;
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center gap-1 px-4 sm:px-6">
        <nav aria-label="Where you are" className="flex min-w-0 flex-1 items-center text-sm">
          {place ? <button type="button" className={crumb} onClick={() => onPlace(null)}>Everything</button> : <span className="font-medium text-foreground">Everything</span>}
          {place && slash}
          {place && (place.at ? <button type="button" className={cn(crumb, "truncate")} onClick={() => onPlace({ product: place.product, at: null })}>{nameOf(place.product)}</button> : <span className="truncate font-medium text-foreground">{nameOf(place.product)}</span>)}
          {place?.at && slash}
          {place?.at && <span className="truncate font-medium text-foreground">{partName(place.at)}</span>}
        </nav>
        {(waitingHere ?? 0) > 0 && (
          <Button size="sm" variant="ghost" onClick={() => (place ? onBoard(place.product) : (window.location.hash = "#/waiting"))}>
            <span className="tabular-nums">{waitingHere} waiting on you</span>
          </Button>
        )}
        {place && !place.at && <Button size="sm" variant="ghost" className="max-sm:hidden" onClick={() => onBoard(place.product)}>Board</Button>}
        {!place && (
          <Tooltip label="Start another product">
            <Button variant="ghost" size="icon" className="size-8" aria-label="Start another product" onClick={onStart}><Plus /></Button>
          </Tooltip>
        )}
        <Tooltip label="Settings">
          <Button variant="ghost" size="icon" className="size-8" aria-label="Settings" onClick={onSettings}><Settings /></Button>
        </Tooltip>
      </header>

      <main ref={main} className="min-h-0 flex-1 overflow-y-auto">
        <div key={here} className="mx-auto max-w-5xl space-y-9 px-4 pt-6 pb-40 transition-opacity duration-150 sm:px-6 sm:pt-10 starting:opacity-0">
          <section aria-label="What matters now" className="max-w-[68ch] space-y-1.5">
            {loading ? (
              <Skeleton className="h-8 w-2/3" />
            ) : failed ? (
              <>
                <h1 className="text-2xl font-medium tracking-tight text-foreground">Couldn't read {place ? title : "your products"}</h1>
                <p className="text-sm text-muted-foreground">{failed.message}</p>
                <Button size="sm" variant="secondary" onClick={() => void qc.invalidateQueries({ queryKey: ["happened"] })}>Try again</Button>
              </>
            ) : lead ? (
              <>
                <h1 className="text-2xl font-medium tracking-tight text-balance text-foreground">
                  {lead.p ? <button type="button" onClick={() => onPlace({ product: lead.p?.id ?? "", at: null })} className="text-left text-balance outline-none hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:underline">{lead.p.name}: {breakWords(lead.s)}</button> : breakWords(lead.s)}
                </h1>
                {storyOf(lead.x, lead.s, !place?.at).map((l) => <p key={l} className="text-sm text-muted-foreground tabular-nums">{l}</p>)}
              </>
            ) : empty ? (
              <div className="space-y-3">
                <h1 className="text-2xl font-medium tracking-tight text-foreground">No numbers yet</h1>
                <p className="text-sm text-muted-foreground">Your agents have probably looked some up already. This reads them out of the Claude Code sessions on this computer; nothing leaves it.</p>
                <CopyLine text="tract overhear --past" className="max-w-sm" />
                {place && <Button size="sm" variant="secondary" onClick={() => onBoard(place.product)}>Open its board</Button>}
              </div>
            ) : (
              <>
                <h1 className="text-2xl font-medium tracking-tight text-foreground">{place ? `${title} is holding steady` : "Nothing broke lately"}</h1>
                {nextUp?.ask && <p className="text-sm text-muted-foreground">Next answer on {monthDay(nextUp.ask)}: {plainChange(nextUp.says)}.</p>}
              </>
            )}
            {broke.slice(1, 3).map(({ p, s }) => (
              <p key={p.id} className="text-sm text-muted-foreground">
                <button type="button" onClick={() => onPlace({ product: p.id, at: null })} className="text-foreground outline-none hover:underline focus-visible:underline">{p.name}</button>: {breakWords(s)}.
              </p>
            ))}
          </section>

          {!failed && !(empty && place) && (
            <section aria-label={place ? `What ${title} is made of` : "Your products"}>
              <div className="flex h-8 items-center justify-between">
                {span ? (
                  <button type="button" onClick={() => setSpan(null)} className="flex items-center gap-1 rounded-full bg-selection/12 py-1 pr-2 pl-3 text-xs text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                    {monthDay(span.from)} to {monthDay(span.to)} <X className="size-3" aria-hidden="true" />
                    <span className="sr-only">Clear the days picked</span>
                  </button>
                ) : (
                  <p className="text-xs text-muted-foreground max-sm:hidden">{from && `${monthDay(from)} to ${monthDay(to)}. Drag along a line to pick days.`}</p>
                )}
                {hasClicks && <SegmentedControl label="Which number" value={metric} onValueChange={setMetric} options={[{ value: "views", label: "Seen" }, { value: "clicks", label: "Came" }]} />}
              </div>
              {place && (mine ? <Whole days={mine} from={from || (mine[0]?.day ?? "")} to={to || (mine[mine.length - 1]?.day ?? "")} h={h} span={span} onSpan={setSpan} label={title} metric={metric} /> : <Skeleton className="h-45 w-full rounded-tile" />)}
              <ul>
                {things.map((t) => (
                  <Track key={t.id} t={t} from={from} to={to} span={span} onSpan={setSpan} height={place ? 40 : 64} />
                ))}
              </ul>
              {place && h && partsIn(h, metric).length > things.length + 1 && <p className="pt-2 text-xs text-muted-foreground">{plural(partsIn(h, metric).length - things.length, "smaller one")} not drawn. Type a name below to go to any.</p>}
            </section>
          )}

          {asked.length > 0 && (
            <section aria-label="Being worked on" className="space-y-1">
              <h2 className="text-sm text-muted-foreground">Being worked on</h2>
              {asked.map((r) => (
                <p key={r.id} className="flex items-baseline gap-3 py-1.5 text-sm">
                  <span className={cn("size-2 shrink-0 rounded-full", r.status === "running" ? "bg-claude" : "ring-1 ring-foreground/40")} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-foreground">{r.asked || r.instruction}</span>
                  <span className="truncate text-xs text-muted-foreground">{r.status === "running" ? r.progress || "Working" : "Waiting for an agent"}</span>
                  <button type="button" onClick={() => void api.cancelRequest(r.id).then(() => qc.invalidateQueries({ queryKey: keys.workspace(r.product) }), (e: Error) => setNote(e.message))} className="text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline">Cancel</button>
                </p>
              ))}
            </section>
          )}

          {(items.length > 0 || span) && (
            <section aria-label="What was done">
              <h2 className="pb-1 text-sm text-muted-foreground">{span ? `What was done, ${monthDay(span.from)} to ${monthDay(span.to)}` : "What was done, and what came of it"}</h2>
              {items.length ? <Changes key={here + (span?.from ?? "")} items={items} onAsk={(c) => box.current?.focus(`About "${plainChange(c.says)}" (${c.day}): `)} onGo={(product, at) => onPlace({ product, at })} /> : <p className="py-2 text-sm text-muted-foreground">Nothing Tract can tie to {place ? "these pages" : "a page"} on those days.</p>}
            </section>
          )}

          {place && h && !loading && (h.blind.length > 0 || h.sites[0]) && (
            <footer className="space-y-1 text-xs text-muted-foreground">
              {h.blind.map((b) => <p key={b}>{b}</p>)}
              {h.sites[0] && (!place.at?.includes("*") || place.at.includes(",")) && (
                <a className="inline-flex items-center gap-1 outline-none hover:text-foreground focus-visible:underline" href={`https://${h.sites[0]}${place.at?.split(",")[0] ?? ""}`} target="_blank" rel="noreferrer">
                  Open {h.sites[0]}{place.at?.split(",")[0] ?? ""} <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              )}
            </footer>
          )}
        </div>
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-bar bg-linear-to-t from-background via-background/90 to-transparent px-4 pt-8 pb-4 sm:pb-6">
        <div className="pointer-events-auto mx-auto max-w-2xl">
          <Box ref={box} about={about} things={choices} asks={asks} note={note} />
        </div>
      </div>
    </div>
  );
}

// The line of the thing you're in: the same line, with room for its numbers and days. Its days sit
// straight above the days of the lines under it.
function Whole({ days, from, to, h, span, onSpan, label, metric }: { days: OnDay[]; from: string; to: string; h: Happened | undefined; span: Span | null; onSpan: (s: Span | null) => void; label: string; metric: string }) {
  const source = lineOf(h, metric)?.source;
  const last = days.flatMap((d) => (d.value === null ? [] : [{ value: d.value }])).slice(-7);
  // The same numbers as the sentence above it: since it broke if it just did, the last week if not.
  const s = h?.shifts.find((x) => x.metric === metric && x.source === source && daysFrom(x.day, h.today) <= RECENT);
  return (
    <div className="flex flex-col pb-3 sm:flex-row sm:gap-5">
      <div className="shrink-0 py-1.5 sm:w-42">
        <p className="text-2xl font-medium tracking-tight text-foreground tabular-nums">{many(s ? s.after : last.reduce((n, d) => n + d.value, 0) / Math.max(1, last.length))}</p>
        <p className={cn("text-xs tabular-nums", s ? (fell(s) ? "text-destructive" : "text-success") : "text-muted-foreground")}>{metric} a day {s ? `since ${monthDay(s.day)}` : "this past week"}</p>
      </div>
      <Line days={days} from={from} to={to < from ? addDays(from, 1) : to} breaks={h?.shifts.filter((x) => x.source === source).map((x) => x.day) ?? []} marks={h ? marksOf(h) : []} span={span} onSpan={onSpan} height={180} label={`${label}, ${metric} a day`} className="min-w-0 flex-1" />
    </div>
  );
}
