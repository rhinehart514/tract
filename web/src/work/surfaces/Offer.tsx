// An offer, tried on everyone on record as it's shaped (docs/adr/0057). Drag the price and every company
// slides past break-even in the same frame; beside them is the letter and the page the one that's picked
// would get. src/core/offer.ts does every sum, so an agent asking reads what the person sees.

import { GitFork, X } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { addressOf, newId as freshId, partsOfAddress } from "@protocol/client.ts";
import { amount, ModelError, rangeOf, type Input, type Model as Numbers_ } from "@core/model.ts";
import { along, cameBack, fill, fillPage, latest, readOffer, setOf, tally, wordsOf, type Answer, type Came, type Reader, type Set_, type Tried } from "@core/offer.ts";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { shortDay } from "@/environment/drawings/draw";
import { note } from "@/lab/shell/ctx";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { pickKey, type SurfaceProps } from "../types";
import { Locked } from "./Made.Locked";
import { Field } from "./Model.Field";
import { newId, RANGE, readNumber, span } from "./Model.data";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-selection";
const HEAD = "flex min-h-8 items-center justify-between gap-2 text-sm text-muted-foreground";

const read = (p: SurfaceProps): { o: Reader } | { error: string } => {
  const { offer, model } = p.surface;
  if (!offer || !model) return { error: "No offer yet." };
  try {
    return { o: readOffer(offer, model) };
  } catch (e) {
    if (e instanceof ModelError) return { error: e.message };
    throw e;
  }
};

export function Offer(p: SurfaceProps) {
  const { offer, model } = p.surface;
  const ok = useMemo(() => read(p), [offer, model]); // eslint-disable-line react-hooks/exhaustive-deps -- it rests on these two and nothing else of the surface
  if ("error" in ok) return <p role="alert" className="py-4 text-sm text-destructive">{ok.error}</p>;
  if (!p.things.length) return <p className="py-4 text-sm text-muted-foreground">Nobody on record to try it on yet.</p>;
  return <Shaping {...p} o={ok.o} />;
}

function Shaping({ o, surface, at, space, things, picked, onPick, change, arrange, ask, width }: SurfaceProps & { o: Reader }) {
  const { model, offer } = o;
  const rows = things as Tried[];
  const ways = model.cases ?? [];
  const way = ways.find((c) => c.id === surface.pick) ?? ways[0];
  const kept = useMemo(() => setOf(model, way?.id), [model, way?.id]);
  // Under a finger: ahead of the surface until it's let go.
  const [drag, setDrag] = useState<{ on: Numbers_; way: string | undefined; set: Set_ } | null>(null);
  const set = drag && drag.on === model && drag.way === way?.id ? drag.set : kept;
  const latestSet = useRef(set);
  useEffect(() => {
    latestSet.current = set;
  });

  const slide = useCallback((id: string, v: number) => {
    latestSet.current = { ...latestSet.current, [id]: v };
    setDrag({ on: model, way: way?.id, set: latestSet.current });
  }, [model, way?.id]);
  // Said once, when it's let go, so undo takes back one move. With no ways, the numbers themselves move.
  const settle = (id: string) => {
    const v = latestSet.current[id];
    if (v === undefined || v === kept[id]) return;
    change({ model: way ? { cases: [{ id: way.id, set: { [id]: v } }] } : { inputs: [{ id, value: v }] } }, { key: `offer:${at}:${way?.id ?? ""}:${id}` });
  };

  const now = useMemo(() => tally(o, set, rows), [o, set, rows]);
  // Who's where stays still under the finger: bars move, names don't, until it's let go.
  const order = useMemo(() => tally(o, kept, rows).answers.map((a) => a.at), [o, kept, rows]);
  const answers = useMemo(() => ((by) => order.flatMap((x) => by.get(x) ?? []))(new Map(now.answers.map((a) => [a.at, a]))), [order, now]);
  const came = useMemo(() => cameBack(o, set, rows, now.answers), [o, set, rows, now]);
  const slow = useDeferredValue(set);
  const curves = useMemo(() => new Map(model.inputs.map((x) => [x.id, along(o, slow, rows, x)])), [o, slow, rows, model]);
  // The guesses that change who it's for come first; the rest are named once.
  const sway = useMemo(() => new Map(model.inputs.map((x) => [x.id, ((ys) => Math.max(...ys) - Math.min(...ys))(along(o, kept, rows, x).map((y) => y.yes))])), [o, kept, rows, model]);
  const mine = model.inputs.filter((x) => offer.yours.includes(x.id));
  const guesses = model.inputs.filter((x) => !offer.yours.includes(x.id)).sort((a, b) => (sway.get(b.id) ?? 0) - (sway.get(a.id) ?? 0));
  const idle = guesses.filter((x) => !sway.get(x.id));

  const chosen = answers.find((a) => picked.has(pickKey({ at: a.at }))) ?? answers[0];
  const row = rows.find((r) => r.at === chosen?.at) ?? null;

  const fork = () => {
    const id = newId("way", ways.map((c) => c.id));
    const words = wordsOf(offer, way?.id);
    change({ model: { cases: [...(way ? [] : [{ id: "first", name: "As it was", set: kept }]), { id, name: way ? `${way.name}, changed`.slice(0, 80) : "Another way", set }] }, ...(words ? { offer: { words: { [id]: words } } } : {}), pick: id });
  };
  const away = (id: string) => change({ model: { cases: [{ id, gone: true }] }, ...(offer.words?.[id] ? { offer: { words: { [id]: null } } } : {}), ...(way?.id === id ? { pick: ways.find((c) => c.id !== id)?.id ?? null } : {}) });

  const columns = width >= 980 ? 3 : width >= 640 ? 2 : 1;
  const shape = (
    <section aria-label="Ways to sell it" className="min-w-0 space-y-4">
      <div>
        <div className={HEAD}>
          <h3>Ways to sell it</h3>
          <Button size="sm" variant="ghost" className="-mr-2 pointer-coarse:min-h-11" onClick={fork}><GitFork /> Fork</Button>
        </div>
        <ul>
          {ways.map((c) => (
            <Way key={c.id} name={c.name} open={c.id === way?.id} yes={c.id === way?.id ? now.yes : tally(o, setOf(model, c.id), rows).yes} of={rows.length} onOpen={() => change({ pick: c.id })} onName={(name) => change({ model: { cases: [{ id: c.id, name }] } })} onAway={ways.length > 1 ? () => away(c.id) : null} />
          ))}
        </ul>
      </div>
      <div>
        <h3 className={HEAD}>Yours to set</h3>
        {mine.map((x) => <Slide key={x.id} x={x} value={set[x.id] ?? x.value} curve={curves.get(x.id) ?? []} of={rows.length} onSlide={slide} onSettle={settle} />)}
      </div>
      <div>
        <h3 className={HEAD}>Guesses</h3>
        {guesses.filter((x) => !idle.includes(x)).map((x) => <Slide key={x.id} x={x} value={set[x.id] ?? x.value} curve={curves.get(x.id) ?? []} of={rows.length} guess={!x.from} onSlide={slide} onSettle={settle} />)}
        {idle.length > 0 && (
          <details className="border-t border-border text-sm">
            <summary className={cn("min-h-8 cursor-pointer rounded-item py-1.5 text-muted-foreground hover:text-foreground pointer-coarse:min-h-11", FOCUS)}>{idle.length} that change nothing here</summary>
            {idle.map((x) => <Slide key={x.id} x={x} value={set[x.id] ?? x.value} curve={curves.get(x.id) ?? []} of={rows.length} guess={!x.from} onSlide={slide} onSettle={settle} />)}
          </details>
        )}
      </div>
    </section>
  );

  return (
    <div className={cn("items-start gap-x-8 gap-y-6 pb-2", columns > 1 ? "grid" : "flex flex-col *:w-full", columns === 3 ? "grid-cols-[17rem_minmax(0,1fr)_minmax(18rem,24rem)]" : columns === 2 && "grid-cols-[16rem_minmax(0,1fr)]")}>
      {/* On a phone the count stays in sight while what moves it is dragged. */}
      {columns === 1 && <Count o={o} yes={now.yes} of={rows.length} mine={now.mine} className="sticky top-0 z-raised -my-3 bg-background pt-1 pb-2" />}
      {shape}
      <div className="min-w-0">
        {columns > 1 && <Count o={o} yes={now.yes} of={rows.length} mine={now.mine} />}
        <Everyone o={o} answers={answers} rows={rows} unknown={now.unknown} there={came.there} chosen={chosen?.at} onPick={onPick} />
      </div>
      <div className={cn("min-w-0", columns === 2 && "col-span-2")}>
        <Gets
          o={o}
          set={set}
          way={way?.id}
          row={row}
          width={columns === 3 ? Math.min(384, Math.max(288, width - 272 - 64 - 320)) : width}
          all={answers.filter((a) => a.fits).flatMap((a) => rows.find((r) => r.at === a.at) ?? [])}
          onWords={(words) => change({ offer: { words: { [offer.words?.[way?.id ?? ""] || way ? (way?.id ?? "all") : "all"]: words } } })}
          onKeep={(html, name) => arrange([{ put: { id: `page-${freshId().slice(0, 8)}`, shows: "preview", name: name.slice(0, 80), html, w: 6 }, after: surface.id }])}
          onDraft={(id, title, body) => ask("draft", addressOf(space), { id, kind: "email", title, body })}
        />
      </div>
      <Back o={o} came={came} rows={rows} wide={columns > 1} className={columns === 1 ? "" : "col-span-full"} />
    </div>
  );
}

function Way({ name, open, yes, of, onOpen, onName, onAway }: { name: string; open: boolean; yes: number; of: number; onOpen: () => void; onName: (s: string) => void; onAway: (() => void) | null }) {
  return (
    <li className={cn("group flex min-h-9 items-center gap-2 border-t border-border text-sm pointer-coarse:min-h-11", open ? "font-medium" : "text-muted-foreground")}>
      {open ? (
        <Field label="What this way is called" value={name} onSay={(v) => v.trim() && onName(v.trim().slice(0, 80))} className="-ml-1 flex-1" />
      ) : (
        <button type="button" onClick={onOpen} className={cn("min-h-8 min-w-0 flex-1 truncate rounded-item text-left hover:text-foreground", FOCUS)}>{name}</button>
      )}
      {open && onAway && (
        <Button size="icon" variant="ghost" aria-label={`Take “${name}” away`} className="size-7 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:size-11 pointer-coarse:opacity-100" onClick={onAway}><X /></Button>
      )}
      <span className="shrink-0 tabular-nums">{yes} of {of}</span>
    </li>
  );
}

// The track is the market: how many it pays off for, all along the number's range.
function Slide({ x, value, curve, of, guess = false, onSlide, onSettle }: { x: Input; value: number; curve: { at: number; yes: number }[]; of: number; guess?: boolean; onSlide: (id: string, v: number) => void; onSettle: (id: string) => void }) {
  const s = span(x, value, rangeOf(x));
  const W = 100;
  const H = 22;
  const px = (v: number) => ((v - s.min) / (s.max - s.min || 1)) * W;
  const py = (n: number) => H - (n / Math.max(1, of)) * (H - 2);
  const shape = curve.length ? `M${px(curve[0]?.at ?? 0)} ${H}${curve.map((c) => `L${px(c.at).toFixed(2)} ${py(c.yes).toFixed(2)}`).join("")}L${px(curve.at(-1)?.at ?? 0)} ${H}Z` : "";
  return (
    <div className="border-t border-border py-1.5">
      <div className="flex items-baseline gap-2 text-sm">
        <span className="min-w-0 flex-1">{x.name}</span>
        <Field label={`${x.name}, as a number`} inputMode="decimal" value={amount(value, x.unit)} size={Math.max(3, amount(value, x.unit).length)} onSay={(v) => ((n) => n !== null && (onSlide(x.id, n), onSettle(x.id)))(readNumber(v))} className={cn("shrink-0 text-right font-medium", guess && "underline decoration-dashed decoration-(--frame-line) underline-offset-4")} />
      </div>
      <div className="relative pt-3">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-[7px] bottom-2.5 h-5 w-[calc(100%-14px)] pointer-coarse:bottom-5.5">
          <path d={shape} className="fill-foreground/12" />
        </svg>
        <input
          type="range"
          aria-label={x.name}
          aria-valuetext={`${amount(value, x.unit)}${guess ? ", a guess" : ""}`}
          min={s.min}
          max={s.max}
          step={s.step}
          value={value}
          onChange={(e) => onSlide(x.id, Number(e.target.value))}
          onPointerUp={() => onSettle(x.id)}
          onPointerCancel={() => onSettle(x.id)}
          onKeyUp={() => onSettle(x.id)}
          onBlur={() => onSettle(x.id)}
          onKeyDown={(e) => !e.metaKey && !e.ctrlKey && e.key !== "Escape" && e.key !== "Tab" && e.stopPropagation()}
          className={cn("relative", RANGE)}
        />
      </div>
    </div>
  );
}

const plain = (v: string | number | null | undefined, unit?: string): string => (v == null ? "" : `${unit === "$" ? "$" : ""}${typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? shortDay(v) : v}${unit && unit !== "$" ? ` ${v === 1 ? unit.replace(/s$/, "") : unit}` : ""}`);

// Cents are noise in a guess: whole dollars, unless it's pennies.
const worth = (n: number, unit?: string): string => amount(unit === "$" && Math.abs(n) >= 1 ? Math.round(n) : n, unit);
function Count({ o, yes, of, mine, className }: { o: Reader; yes: number; of: number; mine: number | null; className?: string }) {
  const out = o.model.outputs.find((x) => x.id === o.offer.mine);
  return (
    <p aria-live="polite" className={cn("flex flex-wrap items-baseline gap-x-2 pb-1", className)}>
      <span className="text-2xl font-medium tracking-tight tabular-nums">{yes} of {of}</span>
      <span className="text-sm">come out ahead</span>
      {mine !== null && out && yes > 0 && <span className={cn("text-sm tabular-nums", mine < 0 ? "text-destructive" : "text-muted-foreground")}>{out.name} {worth(mine / yes, out.unit)}</span>}
    </p>
  );
}

// Everyone, a bar each, hatched while it's a guess and solid once they've paid: right of the line it pays off for them, left of it they'd lose by it.
function Everyone({ o, answers, rows, unknown, there, chosen, onPick }: { o: Reader; answers: Answer[]; rows: Tried[]; unknown: number; there: string[]; chosen: string | undefined; onPick: SurfaceProps["onPick"] }) {
  const { by, shows = [] } = o.offer;
  const out = o.model.outputs.find((x) => x.id === by);
  const values = answers.flatMap((a) => (a.fits === null || a.outs[by] === undefined ? [] : [a.outs[by]]));
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const width = max - min || 1;
  const zero = (-min / width) * 100;
  const facts = new Map(rows.map((r) => [r.at, shows.flatMap((id) => ((v) => (v?.value == null ? [] : [`${v.label} ${plain(v.value, v.unit)}`]))(r.values?.find((x) => x.id === id))).join(", ")]));
  return (
    <section aria-label="Who it pays off for" className="min-w-0">
      <p className="pb-2 text-xs text-muted-foreground">{out?.name}{unknown ? `. ${unknown} can't be told yet` : ""}</p>
      <ul>
        {answers.map((a) => {
          const v = a.outs[by];
          const known = a.fits !== null && v !== undefined;
          const from = known ? ((Math.min(0, v) - min) / width) * 100 : 0;
          const long = known ? (Math.abs(v) / width) * 100 : 0;
          return (
            <li key={a.at} className="border-t border-border">
              <button type="button" aria-pressed={chosen === a.at} onClick={(e) => onPick({ at: a.at, name: a.name }, e.shiftKey || e.metaKey)} className={cn("-mx-2 grid min-h-10 w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.5rem] items-center gap-3 rounded-item px-2 py-1 text-left text-sm hover:bg-muted aria-pressed:bg-muted", FOCUS)}>
                <span className="min-w-0">
                  <span className={cn("block truncate", a.fits ? "font-medium" : "text-muted-foreground")}>{a.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{a.fits === null ? `Nobody has read: ${a.missing.join(", ").toLowerCase() || "enough"}` : facts.get(a.at)}</span>
                </span>
                {known ? (
                  <span aria-hidden="true" className="relative h-4">
                    <span className={cn("absolute inset-y-0.5 rounded-[3px]", there.includes(a.at) ? "lab-measured" : a.fits ? "lab-guess" : "bg-foreground/15")} style={{ left: `${from}%`, width: `max(2px, ${long}%)` }} />
                    <span className="absolute -inset-y-2 w-px bg-(--frame-line)" style={{ left: `${zero}%` }} />
                  </span>
                ) : (
                  <span aria-hidden="true" className="lab-unknown h-3 rounded-[3px]" />
                )}
                <span className={cn("text-right tabular-nums", !a.fits && "text-muted-foreground")}>{known ? worth(v, out?.unit) : "?"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
interface GetsProps {
  o: Reader;
  set: Set_;
  way: string | undefined;
  row: Tried | null;
  width: number;
  all: Tried[];
  onWords: (w: { title?: string; body?: string }) => void;
  onKeep: (html: string, name: string) => void;
  onDraft: (id: string, title: string, body: string) => ReturnType<SurfaceProps["ask"]>;
}
// What the one that's picked would get, with every blank filled from what's known of them.
function Gets({ o, set, way, row, width, all, onWords, onKeep, onDraft }: GetsProps) {
  const words = wordsOf(o.offer, way);
  const page = o.offer.page;
  const [tab, setTab] = useState<"letter" | "page">("letter");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drafted, setDrafted] = useState<{ n: number; first: string } | null>(null);
  const shown = page && (tab === "page" || !words) ? "page" : "letter";
  const title = words && fill(words.title, o, set, row);
  const body = words && fill(words.body, o, set, row);
  const html = useMemo(() => (page ? fillPage(page, o, set, row) : null), [page, o, set, row]);
  const calm = useDeferredValue(html?.text ?? "");
  const missing = shown === "page" ? (html?.missing ?? []) : [...new Set([...(title?.missing ?? []), ...(body?.missing ?? [])])];
  if (!words && !page) return null;
  // Only the ones whose every blank is filled: nobody's draft says {owner}.
  const ready = words ? all.flatMap((r) => ((t, b) => (t.missing.length || b.missing.length ? [] : [{ r, title: t.text, body: b.text }]))(fill(words.title, o, set, r), fill(words.body, o, set, r))) : [];
  const draft = async () => {
    setBusy(true);
    let n = 0;
    let why = "";
    let first = "";
    for (const d of ready) {
      const id = slug(`${way ?? "offer"}-${partsOfAddress(d.r.at).id}`).slice(0, 60);
      const out = await onDraft(id, d.title, d.body);
      if (out.was === "done") {
        n++;
        first ||= id;
      }
      else why ||= "says" in out && typeof out.says === "string" ? out.says : "";
    }
    setBusy(false);
    setDrafted(n ? { n, first } : null);
    note(`Drafted for ${n} of ${ready.length}. Nothing is sent.${why ? ` ${why}` : ""}`, n < ready.length);
  };
  const FRAME = 390;
  const scale = Math.min(1, width / FRAME);
  return (
    <section aria-label={`What ${row?.name ?? "they"} would get`} className="min-w-0">
      <div className="flex min-h-8 items-center justify-between gap-2 pb-2">
        <h3 className="min-w-0 truncate text-sm text-muted-foreground">To {row?.name}</h3>
        {words && page && <SegmentedControl label="What to show" value={shown} onValueChange={setTab} options={[{ value: "letter", label: "Letter" }, { value: "page", label: "Page" }]} />}
      </div>
      {shown === "page" ? (
        <div className="overflow-hidden rounded-tile ring-1 ring-border" style={{ width: FRAME * scale, height: 480 }}>
          <div className="origin-top-left" style={{ width: FRAME, height: 480 / scale, transform: `scale(${scale})` }}>
            <Locked html={calm} title={`The page ${row?.name ?? ""} would see`} bare width={FRAME} height={480 / scale} />
          </div>
        </div>
      ) : editing && words ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const said = (k: string) => ((v) => (typeof v === "string" ? v : ""))(f.get(k)); onWords({ title: said("title"), body: said("body") }); setEditing(false); }}>
          <input name="title" aria-label="Subject" defaultValue={words.title} className={cn("w-full rounded-item bg-surface px-3 py-2 text-sm ring-1 ring-border", FOCUS)} />
          <textarea name="body" aria-label="Letter" defaultValue={words.body} rows={14} onKeyDown={(e) => e.stopPropagation()} className={cn("w-full rounded-item bg-surface px-3 py-2 text-sm leading-relaxed ring-1 ring-border", FOCUS)} />
          <div className="flex gap-2">
            <Button size="sm" type="submit">Keep</Button>
            <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <article className="rounded-tile px-4 py-3 text-sm ring-1 ring-border">
          <p className="border-b border-border pb-2 font-medium">{title?.text}</p>
          <p className="pt-3 leading-relaxed whitespace-pre-wrap wrap-anywhere">{body?.text}</p>
        </article>
      )}
      {missing.length > 0 && <p className="pt-2 text-xs text-muted-foreground">Not known about them: {missing.join(", ").toLowerCase()}</p>}
      {!editing && (
        <div className="flex flex-wrap items-center gap-2 pt-3">
          {shown === "page" ? (
            <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => onKeep(html?.text ?? "", `Page for ${row?.name ?? "them"}`)}>Keep as its own page</Button>
          ) : (
            <>
              {ready.length > 0 && <Button size="sm" disabled={busy} className="pointer-coarse:min-h-11" onClick={() => void draft()}>{busy ? "Drafting…" : ready.length === 1 ? "Draft it for the one" : `Draft for these ${ready.length}`}</Button>}
              <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setEditing(true)}>Edit words</Button>
              {drafted && row && <a href={hashOf(addressOf(partsOfAddress(row.at).space, "copy", drafted.first))} className={cn("rounded-item text-sm underline underline-offset-4", FOCUS)}>{drafted.n === 1 ? "See the draft" : `See the first of ${drafted.n}`}</a>}
            </>
          )}
        </div>
      )}
    </section>
  );
}

// What the market said, and whether the sums were right about who.
function Back({ o, came, rows, wide, className }: { o: Reader; came: Came; rows: Tried[]; wide: boolean; className: string }) {
  const news = useMemo(() => latest(o, rows), [o, rows]);
  const { passes } = o.offer;
  if (!came.steps.length) return null;
  const most = Math.max(1, came.steps[0]?.n ?? 0, passes?.n ?? 0);
  const { right } = came;
  return (
    <section aria-label="What came back" className={cn("min-w-0 border-t border-border pt-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-sm text-muted-foreground">What came back</h3>
        {passes && <p className="text-sm tabular-nums">{came.there.length} of {passes.n} by {shortDay(passes.by)}</p>}
      </div>
      <div className={cn("grid items-start gap-x-8", wide && news.length > 0 && "grid-cols-2")}>
        <div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)_2rem] items-center gap-x-3 gap-y-1.5 pt-2 text-sm">
        {came.steps.map((s) => (
          <div key={s.id} className="contents">
            <dt>{s.name}</dt>
            <dd aria-hidden="true" className="relative h-3">
              {passes?.step === s.id && <span className="lab-need absolute inset-y-0 left-0 rounded-[3px]" style={{ width: `${(passes.n / most) * 100}%` }} />}
              {s.n > 0 ? <span className="lab-measured absolute inset-y-0 left-0 rounded-[3px]" style={{ width: `${(s.n / most) * 100}%` }} /> : <span className="absolute inset-y-0 left-0 w-px bg-(--frame-line)" />}
            </dd>
            <dd className="text-right tabular-nums">{s.n}</dd>
          </div>
        ))}
      </dl>
      {right && <p className="pt-3 text-sm">{came.steps[1]?.name}: {right.fit.on} of {right.fit.of} we said would come out ahead, {right.not.on} of {right.not.of} we said wouldn't.</p>}
        </div>
      {news.length > 0 && (
        <ul className="pt-2 text-sm">
          {news.map((n) => <li key={`${n.at}${n.step}`} className="flex gap-2 border-t border-border py-1.5"><span className="min-w-0 flex-1 truncate">{n.name}</span><span className="text-muted-foreground">{n.step.toLowerCase()} {shortDay(n.day)}</span></li>)}
        </ul>
      )}
      </div>
    </section>
  );
}
