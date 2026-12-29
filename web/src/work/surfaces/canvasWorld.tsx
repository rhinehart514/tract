// The cards and lines of the canvas, apart from the pan and zoom around them: drawn again only when
// what's in sight changes, so dragging the view stays smooth with hundreds of them.

import { motion, useReducedMotion } from "motion/react";
import { memo, type FocusEvent, type KeyboardEvent, type PointerEvent as Press, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { Shape } from "@/now/Tone";
import type { State } from "@protocol/types.ts";
import { WIDE, type Place, type Rect } from "./canvasLayout";

export interface Card {
  id: string;
  note: boolean;
  name: string;
  state?: State | undefined;
  number?: string | undefined;
  h: number;
  parent?: string | undefined;
}
export interface Edge {
  id: string;
  a: string;
  b: string;
  says?: string | undefined;
  // One somebody drew here can be taken away; a thing's own link can't.
  own: boolean;
}
export interface Handlers {
  down: (e: Press, c: Card) => void;
  pull: (e: Press, c: Card) => void;
  double: (c: Card) => void;
  keys: (e: KeyboardEvent<HTMLElement>, c: Card) => void;
  focus: (e: FocusEvent<HTMLElement>, c: Card) => void;
  words: (id: string, says: string, done: boolean) => void;
  line: (id: string) => void;
  explore: (c: Card) => void;
}
// How much of a card is drawn: 2 all of it, 1 its name, 0 a dot.
export type Detail = 0 | 1 | 2;

const path = (a: Rect, b: Rect): { d: string; mid: [number, number] } => {
  const back = b.x + b.w / 2 < a.x + a.w / 2;
  const x1 = back ? a.x : a.x + a.w;
  const x2 = back ? b.x + b.w : b.x;
  const [y1, y2] = [a.y + a.h / 2, b.y + b.h / 2];
  // One above another, a sideways curve would loop: go from edge to edge instead.
  if (Math.abs(a.x - b.x) < a.w) {
    const under = b.y > a.y;
    const [s, t] = [under ? a.y + a.h : a.y, under ? b.y : b.y + b.h];
    const [p, q] = [a.x + a.w / 2, b.x + b.w / 2];
    return { d: `M${p} ${s}C${p} ${(s + t) / 2} ${q} ${(s + t) / 2} ${q} ${t}`, mid: [(p + q) / 2, (s + t) / 2] };
  }
  const m = (x1 + x2) / 2;
  return { d: `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`, mid: [m, (y1 + y2) / 2] };
};

interface Props {
  cards: Card[];
  edges: Edge[];
  at: Place;
  // What's in sight, in the canvas's own units.
  seen: Rect;
  detail: Detail;
  picked: ReadonlySet<string>;
  keyOf: (c: Card) => string;
  focus: string | null;
  editing: string | null;
  draft: string;
  line: string | null;
  // Cards that have just arrived, and where each glides in from.
  fresh: ReadonlySet<string>;
  dragging: ReadonlySet<string>;
  on: RefObject<Handlers>;
}

export const World = memo(function World(p: Props) {
  const still = useReducedMotion();
  const byId = new Map(p.cards.map((c) => [c.id, c]));
  const rect = (c: Card): Rect => ({ x: p.at[c.id]?.[0] ?? 0, y: p.at[c.id]?.[1] ?? 0, w: WIDE, h: c.h });
  const sees = (r: Rect) => r.x < p.seen.x + p.seen.w && r.x + r.w > p.seen.x && r.y < p.seen.y + p.seen.h && r.y + r.h > p.seen.y;
  const shown = p.cards.filter((c) => c.id === p.focus || c.id === p.editing || p.dragging.has(c.id) || sees(rect(c)));
  const lines = p.edges.flatMap((e) => {
    const [a, b] = [byId.get(e.a), byId.get(e.b)];
    if (!a || !b) return [];
    const [ra, rb] = [rect(a), rect(b)];
    const x = Math.min(ra.x, rb.x);
    const y = Math.min(ra.y, rb.y);
    if (!sees({ x, y, w: Math.max(ra.x + ra.w, rb.x + rb.w) - x, h: Math.max(ra.y + ra.h, rb.y + rb.h) - y })) return [];
    // A line to a card further than the next column would run behind the ones between: it's drawn
    // only while one of its ends is picked.
    if (!e.own && rb.x - (ra.x + ra.w) > WIDE && !p.picked.has(p.keyOf(a)) && !p.picked.has(p.keyOf(b))) return [];
    return [{ ...e, ...path(ra, rb), from: a.name, to: b.name }];
  });
  // With several picked, a plus on each would be noise.
  const alone = p.cards.filter((c) => p.picked.has(p.keyOf(c))).length === 1;
  // One card can be reached by Tab; the arrows walk the rest.
  const first = p.focus && byId.has(p.focus) ? p.focus : shown[0]?.id;
  return (
    <>
      <svg className="pointer-events-none absolute top-0 left-0 size-px overflow-visible" aria-hidden="true">
        {lines.map((l) => (
          <path key={l.id} d={l.d} fill="none" strokeLinecap="round" strokeWidth={p.line === l.id ? 2 : 1.25} vectorEffect="non-scaling-stroke" className={p.line === l.id ? "stroke-selection" : "stroke-(--frame-line)"} />
        ))}
      </svg>
      {p.detail === 2 &&
        lines.map((l) =>
          l.own || l.says ? (
            <button
              key={l.id}
              type="button"
              data-line={l.id}
              disabled={!l.own}
              aria-label={`Line from ${l.from} to ${l.to}${l.says ? `: ${l.says}` : ""}`}
              aria-pressed={p.line === l.id}
              onClick={() => p.on.current.line(l.id)}
              style={{ left: l.mid[0], top: l.mid[1] }}
              className="group/line absolute z-raised grid min-h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 place-items-center outline-none"
            >
              {l.says ? (
                <span className="max-w-40 truncate bg-background px-1.5 text-xs text-muted-foreground group-focus-visible/line:ring-2 group-focus-visible/line:ring-selection">{l.says}</span>
              ) : (
                <span className={cn("size-2 rounded-full bg-background ring-1 ring-(--frame-line) group-hover/line:opacity-100 group-focus-visible/line:opacity-100 group-focus-visible/line:ring-2 group-focus-visible/line:ring-selection", p.line === l.id ? "bg-selection ring-selection" : "opacity-0 pointer-coarse:opacity-100")} />
              )}
            </button>
          ) : null,
        )}
      {shown.map((c) => {
        const r = rect(c);
        const picked = p.picked.has(p.keyOf(c));
        const from = p.fresh.has(c.id) && c.parent ? p.at[c.parent] : undefined;
        const edit = p.editing === c.id;
        return (
          <motion.div
            key={c.id}
            data-card={c.id}
            role="group"
            tabIndex={c.id === first ? 0 : -1}
            {...(c.id === first ? { "data-first": true } : {})}
            aria-label={[c.note ? "Note" : "", c.name || "empty", c.state?.label ?? "", c.number ?? "", picked ? "picked" : ""].filter(Boolean).join(", ")}
            initial={still || !p.fresh.has(c.id) ? false : { opacity: 0, x: from ? from[0] - r.x : -24, y: from ? from[1] - r.y : 0 }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            onPointerDown={(e) => p.on.current.down(e, c)}
            onDoubleClick={() => p.on.current.double(c)}
            onKeyDown={(e) => p.on.current.keys(e, c)}
            onFocus={(e) => p.on.current.focus(e, c)}
            style={{ left: r.x, top: r.y, width: r.w, height: c.note && p.detail === 2 ? undefined : r.h, minHeight: r.h }}
            className={cn(
              "group/card absolute flex cursor-default items-center outline-none transition-[left,top] duration-300 ease-out focus-visible:ring-2 focus-visible:ring-selection",
              p.detail > 0 && "gap-2 rounded-item bg-background px-3",
              p.detail > 0 && (c.note ? "ring-1 ring-border" : "shadow-card ring-1 ring-border/60"),
              picked && p.detail > 0 && "z-card-selected ring-2 ring-selection",
              p.dragging.has(c.id) && "z-card-drag cursor-grabbing transition-none",
            )}
          >
            {p.detail === 0 ? (
              <span className={cn("size-6 rounded-full", picked ? "bg-selection" : c.note ? "bg-(--frame-line)" : c.state?.tone === "good" ? "bg-success" : c.state?.tone === "bad" ? "bg-destructive" : "bg-foreground/45")} />
            ) : edit ? (
              <textarea
                autoFocus
                aria-label="Note"
                value={p.draft}
                maxLength={600}
                rows={1}
                onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
                onChange={(e) => p.on.current.words(c.id, e.target.value, false)}
                onBlur={(e) => p.on.current.words(c.id, e.target.value, true)}
                className="field-sizing-content min-h-5 w-full resize-none bg-transparent py-2.5 text-sm leading-5 text-foreground outline-none"
              />
            ) : (
              <>
                {p.detail === 2 && c.state && <Shape tone={c.state.tone} className="size-2.5" />}
                <span className={cn("min-w-0 flex-1 text-foreground", c.note && p.detail === 2 ? "py-2.5 leading-5 whitespace-pre-wrap wrap-anywhere" : "truncate", p.detail === 1 ? "text-2xl" : "text-sm")}>{c.name}</span>
                {p.detail === 2 && c.number && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{c.number}</span>}
              </>
            )}
            {p.detail === 2 && !edit && (
              <>
                {["inset-x-2 -top-1 h-2", "inset-x-2 -bottom-1 h-2", "inset-y-2 -left-1 w-2", "inset-y-2 -right-1 w-2"].map((side) => (
                  <span key={side} aria-hidden="true" onPointerDown={(e) => p.on.current.pull(e, c)} className={cn("absolute cursor-crosshair touch-none", side)} />
                ))}
                <span aria-hidden="true" onPointerDown={(e) => p.on.current.pull(e, c)} className={cn("absolute -bottom-3 left-1/2 grid size-6 -translate-x-1/2 cursor-crosshair touch-none place-items-center opacity-0 group-hover/card:opacity-100", picked && "pointer-coarse:opacity-100")}>
                  <span className="size-2 rounded-full bg-background ring-1 ring-(--frame-line)" />
                </span>
              </>
            )}
            {p.detail === 2 && picked && alone && !c.note && !edit && (
              <button
                type="button"
                aria-label={`Explore from ${c.name}`}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={() => p.on.current.explore(c)}
                className="absolute top-1/2 -right-9 grid size-8 -translate-y-1/2 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11 pointer-coarse:-right-12"
              >
                <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-background text-sm leading-none font-light text-muted-foreground shadow-card ring-1 ring-border">+</span>
              </button>
            )}
          </motion.div>
        );
      })}
    </>
  );
});
