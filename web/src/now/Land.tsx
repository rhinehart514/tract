// The sheet: ideas as plots on one piece of ground. Up is what each would leave in the first month, and
// below the shore it loses money. Across is what pages say: against it on the left, for it on the right,
// and in between, ground nobody has settled. A plot is as big as the people it could reach.
//
// Every plot is a button with the whole of it in words; arrows go to the nearest one that way.

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { money } from "@core/ideas.ts";
import type { Address } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { clearOf, layOut, pagesWords, reachOf, tagsOf, type Placed, type Plot, type Sheet, type Side } from "./ground";
import { Ground } from "./Plot";

export const useSize = <E extends HTMLElement>() => {
  const ref = useRef<E>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    // Drawn again before the next frame shows, so it's never seen at its old size.
    const ro = new ResizeObserver(() => flushSync(read));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
};

const round = (n: number) => money(Math.round(n));
export const plotWords = (p: Plot): string => `${p.n}. ${p.thing.name}. ${p.left === null ? "No sums yet" : `${round(p.left)} ${p.left < 0 ? "lost" : "left"} in the first month`}. ${pagesWords(p)}.`;
const GUTTER = 54;
const HEAD = 30;
const stripName = (side: Side, ps: Plot[]): string => {
  if (side !== "open") return side === "for" ? "More for it" : "More against it";
  const mine = ps.filter((p) => p.pages.for === p.pages.against);
  return !mine.some((p) => p.pages.for) ? "Not checked" : mine.every((p) => p.pages.for) ? "Evenly split" : "Not checked, or split";
};

// On its own: only the drawing. Still: with its names and scale, to be gone into as a whole. Otherwise
// every plot can be picked up.
// `glide`: once a guess has been slid, plots move to where they go; a window being resized never does that.
type Kept = "bare" | "still" | "whole";

export function Land({ plots, target, picked, near = null, onPick, onNear, as = "whole", glide = false, looking = "", label, className }: { plots: Plot[]; target: number | null; picked: Address | null; near?: Address | null; onPick?: (at: Address) => void; onNear?: (at: Address | null) => void; as?: Kept; glide?: boolean; looking?: string; label?: string; className?: string }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const small = as === "bare";
  const gutter = small ? 0 : Math.max(w < 520 ? 44 : GUTTER, 18 + 7.5 * Math.max(0, ...plots.map((p) => round(p.left ?? 0).length)));
  const head = small ? 0 : HEAD;
  const [iw, ih] = [Math.max(0, w - gutter), Math.max(0, h - head)];
  const tight = iw < 520;
  const s = useMemo(() => layOut(plots, iw, ih, target, small ? { big: 18, gap: 4 } : tight ? { big: 24, gap: 4.5 } : plots.length < 5 ? { big: 56, gap: 11 } : { big: 46, gap: 9 }), [plots, iw, ih, target, small, tight]);
  // The words that belong to a line, wherever along it they cover nothing.
  const notes = useMemo(() => {
    const note = (says: string, y: number | null, long: number, from: "left" | "right") => ((x) => (x === null || y === null ? [] : [{ says, x, y, w: long }]))(y === null ? null : clearOf(s.placed, iw, y, long, from));
    return small ? [] : [...note(tight ? money(s.target ?? 0) : `What you want, ${money(s.target ?? 0)}`, s.target === null ? null : s.scale(s.target) - 19, tight ? 40 : 134, "left"), ...note("Loses money", s.shore === null ? null : s.shore + 3, 78, "right"), ...note("No sums yet", s.shelf === null ? null : s.shelf + 6, 74, "right")];
  }, [s, iw, small, tight]);
  // What's under a word, so it can stand clear of the lines there.
  const under = (x: number, y: number): CSSProperties & Record<"--halo", string> => ({ "--halo": s.shore !== null && y > s.shore && (s.shelf === null || y < s.shelf) ? "var(--water)" : s.strips[1] && x > s.strips[1].x && x < s.strips[1].x + s.strips[1].w ? "var(--background)" : "var(--land)" });
  const tags = useMemo(
    () => tagsOf(s.placed, iw, ih, as === "whole" ? picked : null, small ? 0 : iw < 330 ? 1 : 40, notes),
    [s, iw, ih, picked, as, small, notes],
  );
  const buttons = useRef(new Map<Address, HTMLButtonElement>());
  const at = as === "whole" ? s.placed.find((p) => p.at === (near ?? picked)) : undefined;
  const stop = s.placed.find((p) => p.at === picked)?.at ?? s.placed[0]?.at;
  const move = (e: KeyboardEvent, from: Placed) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const [dx = 0, dy = 0] = by;
    // The nearest that way, one straight ahead before one off to the side.
    const next = s.placed.filter((p) => (p.x - from.x) * dx + (p.y - from.y) * dy > 1).map((p) => ({ p, d: Math.abs((p.x - from.x) * dx + (p.y - from.y) * dy) + 2 * Math.abs((p.x - from.x) * dy + (p.y - from.y) * dx) })).sort((a, b) => a.d - b.d)[0];
    if (next) buttons.current.get(next.p.at)?.focus();
  };
  const open = s.strips[1];
  return (
    <div ref={ref} className={cn("relative overflow-hidden bg-land", className)}>
      {iw > 0 && ih > 0 && (
        <>
          <svg aria-hidden="true" width={w} height={h} className="absolute inset-0 block">
            <g transform={`translate(${gutter},${head})`}>
              {/* Nobody has been over the ground in the middle: it's left as bare paper. */}
              {open && <rect x={open.x} width={open.w} height={ih} className="fill-background" />}
              <Sea s={s} w={iw} h={ih} small={small} />
              {s.strips.slice(1).map((t) => <line key={t.side} x1={t.x} x2={t.x} y1={0} y2={ih} strokeWidth={1} strokeDasharray="14 4 2 4" className="stroke-muted-foreground/60" />)}
              {s.target !== null && <line x1={0} x2={iw} y1={s.scale(s.target)} y2={s.scale(s.target)} strokeWidth={1.3} strokeDasharray="1 4" strokeLinecap="round" className="stroke-foreground" />}
              {s.shelf !== null && <path d={`M0,${s.shelf}H${iw}M0,${s.shelf + 3}H${iw}`} strokeWidth={0.8} className="stroke-foreground" />}
              {/* The one in hand is sighted: across to its money, and on to what's said about it. */}
              {at && at.left !== null && <path d={`M0,${at.y}H${iw}`} strokeWidth={1} className={at.left < 0 ? "stroke-destructive" : "stroke-primary"} />}
              {s.placed.map((p) => (
                <g key={p.at} style={{ transform: `translate(${p.x}px,${p.y}px)` }} className={glide ? "transition-transform duration-200 ease-out" : ""}>
                  {p.at === near && <circle r={reachOf(p) + 3} className="fill-background/70" />}
                  <Ground at={p.at} r={p.r} gap={p.gap} pages={p.pages} held={p.at === picked} fresh={!small} />
                  {p.thing.state?.id === "working" && <g transform={`translate(${reachOf(p) + 22},${-reachOf(p) * 0.55 - 16})`}><Station there={isThere(p.thing.state.label)} /></g>}
                  {!small && (p.r >= 10 || p.at === picked) && <text textAnchor="middle" dominantBaseline="central" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round" className={cn("text-xs font-medium tabular-nums", p.at === picked && p.pages.for + p.pages.against ? "fill-primary-foreground stroke-primary" : "fill-foreground stroke-background")}>{p.n}</text>}
                </g>
              ))}
            </g>
            {looking && open && <g transform={`translate(${gutter + open.x + 34},${head + 26})`}><Station there={isThere(looking)} /></g>}
            {!small && <Frame s={s} gutter={gutter} head={head} w={w} h={h} />}
          </svg>
          {!small && (
            <>
              {s.strips.map((t) => (
                <p key={t.side} aria-hidden="true" className="absolute top-0 flex items-center px-2.5 text-xs text-muted-foreground" style={{ left: gutter + t.x, width: t.w, height: head }}>
                  <span className="truncate">{t.w < (t.side === "for" ? 40 : 66) && !t.n ? "" : t.w < 130 && t.side !== "open" ? (t.side === "for" ? "For" : "Against") : stripName(t.side, plots)}</span>
                </p>
              ))}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-xs text-muted-foreground tabular-nums">
                {s.ticks.map((t) => (!at || at.left === null || Math.abs(t.y - at.y) > 17) && <span key={t.value} className="absolute -translate-y-1/2 text-right" style={{ top: head + t.y, left: 0, width: gutter - 12 }}>{round(t.value)}</span>)}
                {at && at.left !== null && <span className={cn("absolute -translate-x-full -translate-y-1/2 rounded-item px-1 py-0.5 font-medium text-primary-foreground", glide && "transition-[top] duration-200", at.left < 0 ? "bg-destructive" : "bg-primary")} style={{ top: head + at.y, left: gutter - 8 }}>{round(at.left)}</span>}
                {notes.map((n) => <span key={n.says} className="halo absolute whitespace-nowrap" style={{ left: gutter + n.x, top: head + n.y, ...under(n.x + n.w / 2, n.y + 8) }}>{n.says}</span>)}
                {looking && open && <span className={cn("absolute font-medium", isThere(looking) ? "text-claude" : "text-muted-foreground")} style={{ left: gutter + open.x + 50, top: head + 17 }}>{looking}</span>}
              </div>
              <div aria-hidden="true" className="pointer-events-none absolute" style={{ left: gutter, top: head, width: iw, height: ih }}>
                {s.placed.map((p) => {
                  const t = tags.get(p.at);
                  if (!t && p.at !== near) return null;
                  const edge = reachOf(p) + 6;
                  return (
                    <p key={p.at} className={cn("absolute w-max max-w-44 text-sm leading-[18px]", glide && "transition-[top] duration-200 ease-out", t ? "halo" : "z-raised rounded-item bg-background px-1.5 py-1 shadow-card ring-1 ring-foreground", t?.side === "left" && "text-right")} style={t ? { left: t.x, top: t.y, width: t.w, ...under(t.x + t.w / 2, t.y + 24) } : p.x > iw - 200 ? { right: iw - p.x + edge, top: p.y - 18 } : { left: p.x + edge, top: p.y - 18 }}>
                      <span className={cn("line-clamp-3 font-medium", p.pages.for + p.pages.against || p.at === picked ? "text-foreground" : "text-muted-foreground")}>{p.thing.name}</span>
                      <span className={cn("block tabular-nums", (p.left ?? 0) < 0 ? "text-destructive" : "text-muted-foreground")}>{p.left === null ? "No sums yet" : round(p.left)}</span>
                    </p>
                  );
                })}
              </div>
              {as === "whole" && (
                <div role="group" aria-label={label} className="absolute" style={{ left: gutter, top: head, width: iw, height: ih }}>
                  {s.placed.map((p) => {
                    const hit = Math.max(22, p.r * 1.15);
                    return (
                      <button
                        key={p.at}
                        ref={(el) => { if (el) buttons.current.set(p.at, el); else buttons.current.delete(p.at); }}
                        type="button"
                        aria-pressed={p.at === picked}
                        aria-label={plotWords(p)}
                        tabIndex={p.at === stop ? 0 : -1}
                        onClick={() => onPick?.(p.at)}
                        onKeyDown={(e) => move(e, p)}
                        onPointerEnter={() => onNear?.(p.at)}
                        onPointerLeave={() => onNear?.(null)}
                        onFocus={(e) => e.currentTarget.matches(":focus-visible") && onNear?.(p.at)}
                        onBlur={() => onNear?.(null)}
                        style={{ transform: `translate(${p.x - hit}px,${p.y - hit}px)`, width: hit * 2, height: hit * 2 }}
                        className="absolute top-0 left-0 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

// Below the shore: lines that open out as they leave it, the way water has always been drawn.
export function Sea({ s, w, h, small = false }: { s: Pick<Sheet, "shore" | "shelf" | "ticks">; w: number; h: number; small?: boolean }) {
  const end = s.shelf ?? h;
  const lines: number[] = [];
  if (s.shore !== null) for (let y = s.shore + 4, d = 4; y < end - 1 && lines.length < 40; y += d, d *= 1.14) lines.push(y);
  const step = small ? 56 : 88;
  return (
    <>
      {s.shore !== null && <rect x={0} y={s.shore} width={w} height={Math.max(0, end - s.shore)} className="fill-water" />}
      {lines.map((y, i) => <line key={i} x1={0} x2={w} y1={y} y2={y} strokeWidth={0.8} strokeOpacity={Math.max(0.12, 0.75 - i * 0.075)} className="stroke-water-line" />)}
      {s.shore !== null && <line x1={0} x2={w} y1={s.shore} y2={s.shore} strokeWidth={1.4} className="stroke-foreground" />}
      {(s.ticks.length ? s.ticks.filter((t) => t.value > 0).map((t) => t.y) : Array.from({ length: Math.ceil(h / step) }, (_, i) => (i + 0.6) * step)).flatMap((y) =>
        Array.from({ length: Math.ceil(w / step) }, (_, i) => (i + 0.5) * step).map((x) => <path key={`${x} ${y}`} d={`M${x - 4},${y}h8M${x},${y - 4}v8`} strokeWidth={0.9} className="stroke-mark" />),
      )}
    </>
  );
}

// The sheet's edge, and up its left side the scale, a bar that changes at every mark.
function Frame({ s, gutter, head, w, h }: { s: Sheet; gutter: number; head: number; w: number; h: number }) {
  const ys = [head, ...s.ticks.map((t) => head + t.y), s.shelf === null ? h : head + s.shelf];
  return (
    <>
      <rect x={0} y={0} width={gutter} height={h} className="fill-background" />
      <rect x={0} y={0} width={w} height={head} className="fill-background" />
      {s.ticks.length > 0 && ys.slice(1).map((y, i) => <rect key={y} x={gutter - 5} y={ys[i] ?? 0} width={5} height={Math.max(0, y - (ys[i] ?? 0))} strokeWidth={0.8} className={cn("stroke-foreground", i % 2 ? "fill-background" : "fill-foreground")} />)}
      <path d={`M${gutter},${h}V${head}H${w}`} fill="none" strokeWidth={1.2} className="stroke-foreground" />
    </>
  );
}

// An agent at work is out on the ground: a station, sighting what it's reading up on.
// Asked for and not picked up yet, the station is marked out and nobody's at it.
const isThere = (label: string) => !label.startsWith("Waiting");
const Station = ({ there }: { there: boolean }) => (
  <g className={there ? "text-claude" : "text-muted-foreground"}>
    {there && <path d="M-5,5L-22,16" strokeWidth={1.4} strokeDasharray="6 4" stroke="currentColor" className="sight" />}
    <path d="M0,-9l8.5,15h-17z" strokeWidth={1.4} strokeDasharray={there ? undefined : "3 2"} stroke="currentColor" strokeLinejoin="round" className="fill-background" />
    <circle cy={1} r={1.8} fill="currentColor" />
  </g>
);

// What the drawing means, in the fewest words that will do.
export function Key({ sums, rule }: { sums: boolean; rule: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
      {sums ? <p>Higher: leaves more</p> : <p>No sums yet, so how high one sits means nothing</p>}
      {sums && <p>Further right: safer guesses</p>}
      {sums && <p>Bigger: more people to reach</p>}
      <p className="flex items-center gap-1.5"><Sample dashed /> A guess</p>
      <p className="flex items-center gap-1.5"><Sample /> A page for it</p>
      <p className="flex items-center gap-1.5 "><Sample against /> A page against it</p>
      <details className="group/rule relative">
        <summary className="cursor-pointer list-none rounded-item underline decoration-border underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3.5">How the strongest is picked</summary>
        <p className="absolute right-0 bottom-full z-popover mb-2 w-72 rounded-panel bg-background p-3 text-sm text-foreground shadow-float ring-1 ring-border max-sm:right-auto max-sm:left-0">{rule}</p>
      </details>
    </div>
  );
}
const Sample = ({ dashed, against }: { dashed?: boolean; against?: boolean }) => (
  <svg viewBox="0 0 22 8" aria-hidden="true" className={cn("h-2 w-5.5", against ? "text-destructive" : dashed ? "text-muted-foreground" : "text-primary")}>
    <path d="M0,2H22" stroke="currentColor" strokeWidth={1.3} strokeDasharray={dashed ? "4 3" : undefined} />
    {against && <path d="M2,2v4M8,2v4M14,2v4M20,2v4" stroke="currentColor" strokeWidth={1} />}
  </svg>
);
