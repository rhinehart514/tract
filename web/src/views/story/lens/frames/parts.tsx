// What every frame shares: the screen it's laid out at and scaled onto the board, words shown as a
// tracked change when they're about to change, and measuring in the browser where pixels decide the cut
// (a subject at the phone's width, what drops under the fold). Neutral recreations of each place's
// layout, quiet greys only: no one's brand art.

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { FrameFit } from "@core/cards.ts";
import { FRAME_SIZE } from "@core/cards.ts";
import { FRAME_SPECS, INDEX, limitSays, type FrameId } from "@core/distribution.ts";
import { Tracked } from "../../../things/Live";
import { cn } from "@/lib/utils";

export type Words = { title: string; body: string };
export interface FrameProps {
  // The words as they read now (every value filled in).
  shown: Words;
  // What they read before a change that's being typed or proposed: shown as a tracked change.
  was?: Words | null;
  brand: string;
  handle: string;
  // The fit counted in core; the frame adds what it measures and reports it.
  fit: FrameFit;
}

// Words, or a tracked change from what they were.
export function W({ from, to, className }: { from?: string | null; to: string; className?: string }) {
  if (from === undefined || from === null || from.trim() === to.trim()) return <span className={className}>{to}</span>;
  return <Tracked from={from} to={to} className={className} />;
}

// The lines of a body: its paragraphs, and its bullets ("- one").
export const linesOf = (body: string): { text: string[]; bullets: string[] } => {
  const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);
  const bullet = (l: string) => /^[-*•]\s+/.test(l);
  return { text: lines.filter((l) => !bullet(l)), bullets: lines.filter(bullet).map((l) => l.replace(/^[-*•]\s+/, "")) };
};

// The question: what the title says the product is for, or, when the title is just the product's name,
// what it does.
export const questionOf = (title: string, brand: string): string => {
  const t = title.trim().replace(/[.?!:]+$/, "");
  if (!t || t.toLowerCase() === brand.trim().toLowerCase()) return `What does ${brand} do?`;
  return `What's a good tool for ${t.charAt(0).toLowerCase()}${t.slice(1)}?`;
};

// A copy card is FRAME_SIZE wide on the board; the frame inside it leaves a 10px margin each side.
export const drawnWidth = (f: FrameId): number => FRAME_SIZE[f][0] - 20;

// The screen laid out at its real size and scaled onto the card: the frame's width on the board over
// the viewport's. `extra`: how much under the fold still shows, faded, as a share of the viewport.
// `auto`: the place grows with its words (a post, an opened email), up to the screen's height.
export function Screen({ frame, vw: w, vh: h0, extra = 0, auto = false, children, className }: { frame: FrameId; vw?: number; vh?: number; extra?: number; auto?: boolean; children: ReactNode; className?: string }) {
  const spec = FRAME_SPECS[frame];
  const vw = w ?? spec.viewport?.[0] ?? FRAME_SIZE[frame][0];
  const vh = h0 ?? spec.viewport?.[1] ?? FRAME_SIZE[frame][1];
  const k = drawnWidth(frame) / vw;
  const inner = useRef<HTMLSpanElement>(null);
  const [tall, setTall] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!auto || !inner.current) return;
    const el = inner.current;
    const read = () => setTall(el.scrollHeight);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [auto]);
  const h = auto ? Math.min(tall ?? vh, vh) : vh * (1 + extra);
  return (
    <span className={cn("relative block overflow-hidden", className)} style={{ width: vw * k, height: h * k }}>
      <span ref={inner} className="absolute top-0 left-0 block origin-top-left" style={{ width: vw, ...(auto ? {} : { height: h }), transform: `scale(${k})` }}>
        {children}
      </span>
    </span>
  );
}

// The fold, where the screen ends: a dashed line, and what's under it faded.
export function Fold({ at, extra, share, k }: { at: number; extra: number; share?: number; k: number }) {
  // Lines and words keep their size on the board whatever the screen's scale.
  return (
    <>
      <span aria-hidden="true" className="pointer-events-none absolute right-0 left-0 bg-gradient-to-b from-[color-mix(in_oklab,var(--background)_45%,transparent)] to-background" style={{ top: at, height: at * extra }} />
      <span aria-hidden="true" className="pointer-events-none absolute right-0 left-0 border-dashed border-muted-foreground/50" style={{ top: at, borderTopWidth: 1 / k }} />
      <span className="pointer-events-none absolute origin-top-right text-muted-foreground" style={{ top: at + 4 / k, right: 8 / k, fontSize: 10 / k }}>
        {share ? `Fold · ${Math.round(share * 100)}% of the looking is above it` : "Fold"}
      </span>
    </>
  );
}

// ------------------------------------------------------------------ measuring

let ctx2d: CanvasRenderingContext2D | null = null;
const widthOf = (text: string, font: string): number => {
  ctx2d ??= document.createElement("canvas").getContext("2d");
  if (!ctx2d) return text.length * 8;
  ctx2d.font = font;
  return ctx2d.measureText(text).width;
};
// How many characters of a line fit a width in a font, with the "…" the place adds when it cuts.
export const charsThatFit = (text: string, width: number, font: string): number => {
  if (widthOf(text, font) <= width) return text.length;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (widthOf(`${text.slice(0, mid)}…`, font) <= width) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};
export const fontOf = (el: HTMLElement): string => {
  const s = getComputedStyle(el);
  return `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
};

// One line the place cuts with "…" at its width: how many of its characters show, measured in this browser.
export const measureLine = (el: HTMLElement | null, text: string): number | null => (el ? charsThatFit(text, el.clientWidth, fontOf(el)) : null);

// Blocks whose foot falls past the fold, in the screen's own (unscaled) pixels.
export const underFold = (blocks: [FrameFit["belowFold"][number], HTMLElement | null][], fold: number): FrameFit["belowFold"] => blocks.flatMap(([f, el]) => (el && el.offsetTop + el.offsetHeight > fold + 1 ? [f] : []));

// The fit a frame reports once it has measured: the counted cuts, with the measured ones in their place.
export const SCREEN = "screen";
export function useMeasured(fit: FrameFit, measure: () => Partial<Pick<FrameFit, "belowFold">> & { lines?: { field: FrameFit["cut"][number]["field"]; n: number; shows: number }[] }, deps: unknown[]): FrameFit {
  const [out, setOut] = useState<FrameFit>(fit);
  useLayoutEffect(() => {
    const m = measure();
    const lines = (m.lines ?? []).map((l) => ({ field: l.field, limit: SCREEN, n: l.n, max: l.shows, unit: "chars" as const, over: l.n > l.shows }));
    // A line measured on the screen replaces its counted character cut; word and item counts stay.
    const next: FrameFit = { cut: [...fit.cut.filter((c) => !lines.some((l) => l.field === c.field) || c.unit !== "chars"), ...lines], belowFold: m.belowFold ?? fit.belowFold, measured: "browser" };
    // Measuring reads the laid-out page, so it lands after layout, before paint.
    const keep = () => setOut((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    keep();
    // The words and the frame decide it; measure runs after they're laid out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return out;
}

export type Ref = RefObject<HTMLElement | null>;

// What the frame cut, in a line under it: only when something is cut or over. The place itself shows
// the rest (the "…", the faded words, the red count). A cut measured on this screen has limit "screen".
const FIELD_WORD: Record<FrameFit["cut"][number]["field"], string> = { title: "Title", subject: "Subject", body: "The line under it", bullets: "The bullets", "title+body": "The words" };
export function FitNote({ fit, frame, here }: { fit: FrameFit; frame: FrameId; here: string }) {
  const limits = INDEX[FRAME_SPECS[frame].channel].limits;
  const said = [
    ...fit.cut.filter((c) => c.over).map((c) => (c.limit === SCREEN ? `${FIELD_WORD[c.field]} cut after ${c.max} characters ${here}` : limitSays({ label: limits.find((x) => x.id === c.limit)?.label ?? c.limit, unit: c.unit, max: c.max }, c.n))),
    ...(fit.belowFold.length ? [`${fit.belowFold.map((f) => FIELD_WORD[f]).join(", ")} under the fold`] : []),
  ];
  if (!said.length) return null;
  return (
    <span data-measured={fit.measured} className="mt-1.5 block px-0.5 text-[11px] leading-snug text-warning">
      {said.join(" · ")}
    </span>
  );
}
