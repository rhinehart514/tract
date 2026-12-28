// Where an idea stands: its number, sitting on one scale shared with every other idea beside it. The
// line is how far it could move (half as many buying, to twice as many), the bars that pull on it are
// pages, and the mark can be taken hold of to see what would have to be true for it to stand elsewhere.

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { money, type Sums } from "@core/ideas.ts";
import { buyFor, leftOf, placeOf, rangeOf, valueAt, type Scale, type Stand } from "@core/standing.ts";
import type { Thing } from "@protocol/types.ts";
import { askFor, askId } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { spaceOf } from "./where";

const num = (t: Thing, id: string): number | null => ((v) => (typeof v === "number" ? v : null))(t.values?.find((x) => x.id === id)?.value);
// How a thing stands, from the values it carries. Null for one that isn't weighed by pages at all.
export const standOf = (t: Thing): (Stand & { before: number | null }) | null => {
  const [f, a] = [num(t, "for"), num(t, "against")];
  if (f === null || a === null) return null;
  const [people, buy, price, cost] = (["people", "buy", "price", "cost"] as const).map((k) => num(t, `sum-${k}`));
  const sums: Sums | null = people != null && buy != null && price != null && cost != null ? { people, buy, price, cost } : null;
  return { for: f, against: a, sums, before: num(t, "left-before") };
};
export const text = (t: Thing, id: string): string => ((v) => (typeof v === "string" ? v : ""))(t.values?.find((x) => x.id === id)?.value);
export const dollars = (n: number): string => money(Math.abs(n) >= 10 ? Math.round(n) : n);
export const few = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

// Keeping guesses somebody moved, from wherever they moved them.
export type Kept = { ok: boolean; says: string };
export const keepSums = async (t: Pick<Thing, "at" | "can">, sums: Sums, because = ""): Promise<Kept> => {
  const can = t.can?.find((c) => c.act === "assume");
  if (!can) return { ok: false, says: "These can't be changed here any more." };
  try {
    const r = await askFor({ id: askId(), space: spaceOf(t.at), can, on: t.at, input: { ...sums, because } });
    return r.was === "done" ? { ok: true, says: "Kept, as your guesses." } : { ok: false, says: "says" in r ? r.says : "This changed while you were moving it. Press it again." };
  } catch (e) {
    return { ok: false, says: `${(e as Error).message} Your numbers are still here.` };
  }
};

// The scale itself, drawn once behind everything that stands on it: the losing side, a rule where it
// breaks even, and what was wanted if a goal said an amount.
export function Grid({ scale, want, className }: { scale: Scale; want?: number | null | undefined; className?: string }) {
  const zero = placeOf(scale, 0);
  const goal = want ? placeOf(scale, want) : null;
  // Names that would run into each other: what matters most is kept, then as many as fit.
  const named: number[] = [];
  for (const v of scale.ticks) {
    const p = placeOf(scale, v);
    if (v !== 0 && p > 4 && p < 95 && ![zero, ...(goal === null ? [] : [goal]), ...named].some((q) => Math.abs(q - p) < 11)) named.push(p);
  }
  return (
    <div aria-hidden="true" className={cn("pointer-events-none", className)}>
      {scale.ticks.filter((v) => v !== 0 && placeOf(scale, v) < 97).map((v) => (
        <div key={v} className="absolute inset-y-0 border-l border-scale max-sm:nth-[even]:hidden" style={{ left: `${placeOf(scale, v)}%` }}>
          {named.includes(placeOf(scale, v)) && <span className="absolute -top-5 left-0 -translate-x-1/2 text-xs text-muted-foreground tabular-nums">{money(v)}</span>}
        </div>
      ))}
      <div className="absolute inset-y-0 border-l border-foreground" style={{ left: `${zero}%` }}>
        <span className="absolute -top-5 left-0 -translate-x-1/2 text-xs font-medium whitespace-nowrap text-foreground">$0</span>
      </div>
      {goal !== null && want && (
        <div className="absolute inset-y-0 border-l border-dashed border-foreground/70" style={{ left: `${goal}%` }}>
          <span className="absolute -top-5 left-0 -translate-x-1/2 text-xs font-medium whitespace-nowrap text-foreground">{money(want)} wanted</span>
        </div>
      )}
    </div>
  );
}

// The losing side, laid over everything on it like a tinted glass: what's drawn there stays readable, and
// clear ground behind a number takes the tint too.
export const Losing = ({ scale, className }: { scale: Scale; className?: string }) => <div aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 left-0 bg-losing mix-blend-multiply", className)} style={{ width: `${placeOf(scale, 0)}%` }} />;

const Bars = ({ n, side, big }: { n: number; side: "for" | "against"; big: boolean }) => (
  <span className={cn("absolute top-1/2 flex -translate-y-1/2", big ? "gap-1" : "gap-0.5", side === "for" ? "left-full" : "right-full flex-row-reverse", big ? (side === "for" ? "ml-2" : "mr-2") : side === "for" ? "ml-1.5" : "mr-1.5")}>
    {Array.from({ length: Math.min(n, 8) }, (_, i) => <span key={i} className={cn("rounded-[1px] forced-colors:bg-[CanvasText]", big ? "h-7 w-1.5" : "h-4 w-1", side === "for" ? "bg-for" : "bg-against")} />)}
  </span>
);

export interface Hold {
  // While it's held the scale stays where it is; the last number is the one it's let go at.
  onMove: (buy: number, held: boolean) => void;
  onDone: () => void;
}

// `size`: the one in front, a business's, or one of the rest.
export function Track({ name, stand, scale, size, said = false, busy = false, held = false, hold, className }: { name: string; stand: Stand & { before?: number | null }; scale: Scale; size: "lead" | "mid" | "row"; said?: boolean; busy?: boolean; held?: boolean; hold?: Hold | undefined; className?: string }) {
  const lane = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const left = leftOf(stand);
  const range = rangeOf(stand);
  const big = size === "lead";
  const { sums } = stand;
  const move = useRef<(x: number) => void>(() => undefined);
  const done = useRef<() => void>(() => undefined);
  useEffect(() => {
    move.current = (clientX) => {
      const box = lane.current?.getBoundingClientRect();
      const buy = box && sums && buyFor(sums, valueAt(scale, ((clientX - box.left) / box.width) * 100));
      if (typeof buy === "number") hold?.onMove(buy, true);
    };
    done.current = () => hold?.onDone();
  });
  // Listened to on the window: letting go can move this row, and a moved element loses the pointer.
  useEffect(() => {
    if (!drag) return;
    const at = (e: globalThis.PointerEvent) => move.current(e.clientX);
    const up = () => { setDrag(false); done.current(); };
    window.addEventListener("pointermove", at);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", at);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [drag]);
  if (left === null || !range || !sums) return null;
  const x = placeOf(scale, left);
  const says = dollars(left);
  const [a, b] = [placeOf(scale, range[0]), placeOf(scale, range[1])];
  const was = stand.before ?? null;
  const w = was === null ? null : placeOf(scale, was);
  // Follows the hand while it's held; goes there by itself otherwise.
  const glide = drag || held ? "" : "transition-[left,width] duration-500 ease-out";
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? 100 : by === undefined ? null : sums.buy + by * (sums.buy < 3 || (by < 0 && sums.buy <= 3) ? 0.1 : 1);
    if (to === null || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    hold?.onMove(Math.round(Math.min(100, Math.max(0, to)) * 10) / 10, false);
  };
  const over: CSSProperties & Record<"--n", number> = { "--n": says.length, left: `clamp(${says.length * 0.29}em, ${x}%, calc(100% - ${says.length * 0.29}em))` };
  const solid = stand.for > stand.against;
  const mark = <span aria-hidden="true" className={cn("block rounded-full border-foreground", big ? "size-5 border-[3px]" : "size-3.5 border-2", solid ? "bg-foreground" : "bg-ground", left < 0 && "border-against", left < 0 && solid && "bg-against")} />;
  return (
    <div ref={lane} className={cn("@container relative", big ? (said ? "h-48 sm:h-60" : "h-44 sm:h-54") : size === "mid" ? "h-24" : "h-18", className)}>
      {/* The number stands over its own place on the scale, held back from the edges. */}
      <p className={cn("absolute -translate-x-1/2 whitespace-nowrap", big ? cn("figure-lead", said ? "bottom-24" : "bottom-20") : size === "mid" ? "figure-mid top-3" : "figure-row top-1", "clear-of-lines", glide, left < 0 ? "text-against" : "text-foreground")} style={over}>{says}</p>
      <div className={cn("absolute inset-x-0", big ? (said ? "bottom-14 h-7" : "bottom-10 h-7") : "bottom-3 h-4")}>
        {w !== null && Math.abs(w - x) > 1 && (
          <span aria-hidden="true" className={cn("absolute top-1/2 border-t border-dashed border-foreground/60", glide)} style={{ left: `${Math.min(w, x)}%`, width: `${Math.abs(w - x)}%` }}>
            <span className={cn("absolute top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-foreground/60", w > x ? "right-0" : "left-0")} />
            {Math.abs(w - x) > 14 && <span className={cn("absolute bottom-1.5 bg-ground px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums", w > x ? "right-1" : "left-1")}>was {dollars(was ?? 0)}</span>}
          </span>
        )}
        <span aria-hidden="true" className={cn("absolute top-1/2 -translate-y-1/2 overflow-hidden rounded-full bg-foreground/25", big ? "h-1.5" : "h-1", glide)} style={{ left: `${a}%`, width: `${Math.max(0.4, b - a)}%` }}>
          {busy && <span className="testing absolute inset-y-0 w-6 bg-foreground" />}
        </span>
        <span className={cn("absolute top-1/2", glide)} style={{ left: `${x}%` }}>
          <span className="absolute -translate-1/2">
            {hold ? (
              <span
                role="slider"
                tabIndex={0}
                aria-label={`In 100, how many buy: ${name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={sums.buy}
                aria-valuetext={`${few(sums.buy)} in 100 buy, ${says} ${left < 0 ? "lost" : "left"} in the first month`}
                onKeyDown={keys}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e: PointerEvent) => { if (e.button) return; e.stopPropagation(); (e.currentTarget as HTMLElement).focus({ preventScroll: true }); setDrag(true); }}
                className={cn("relative block touch-pan-y rounded-full outline-none after:absolute after:-inset-3.5 after:content-[''] hover:scale-125 focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-ground", drag ? "cursor-grabbing scale-125" : "cursor-grab", "transition-transform duration-150")}
              >
                {mark}
              </span>
            ) : mark}
            <Bars n={stand.for} side="for" big={big} />
            <Bars n={stand.against} side="against" big={big} />
          </span>
        </span>
      </div>
      {/* What it means, and what the ends of the line are when there's room. */}
      {big && (
        <div className="absolute inset-x-0 bottom-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {x - a > 17 && <span aria-hidden="true" className={cn("absolute -translate-x-1/2 hidden @2xl:block", said ? "bottom-4" : "bottom-0", glide)} style={{ left: `max(3.5rem, ${a}%)` }}>{dollars(range[0])} if half do</span>}
          <span className={cn("absolute bottom-0 -translate-x-1/2 text-center", glide)} style={{ left: `clamp(4.5rem, ${x}%, calc(100% - 4.5rem))` }}>
            {said && <span className="block"><span className="bg-ground px-1 font-semibold text-foreground">{left < 0 ? "lost" : "left"} in the first month</span></span>}
            <span aria-hidden={hold ? true : undefined} className="bg-ground px-1">if {few(sums.buy)} in 100 buy</span>
          </span>
          {b - x > 17 && <span aria-hidden="true" className={cn("absolute -translate-x-1/2 hidden @2xl:block", said ? "bottom-4" : "bottom-0", glide)} style={{ left: `min(${b}%, calc(100% - 3.5rem))` }}>{dollars(range[1])} if twice do</span>}
        </div>
      )}
    </div>
  );
}

// Pages for and against in words, in their colours.
export function Pages({ stand, className }: { stand: Stand; className?: string }) {
  if (!stand.for && !stand.against) return <span className={cn("text-muted-foreground", className)}>No page yet</span>;
  return (
    <span className={cn("font-medium tabular-nums", className)}>
      {stand.for > 0 && <span className="text-for">{stand.for} for</span>}
      {stand.for > 0 && stand.against > 0 && <span className="text-muted-foreground">, </span>}
      {stand.against > 0 && <span className="text-against">{stand.against} against</span>}
    </span>
  );
}
