// The surface the boxes sit on: pan with a drag, a wheel or two fingers, zoom with a pinch, move a box by
// its name, and pull a line from a box's plus to another box or to empty space. The lines are drawn
// here; what's in a box is the caller's.

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type PointerEvent as Press } from "react";
import { linkKey, type Box, type Flow, type Link } from "@core/flow.ts";
import { cn } from "@/lib/utils";
import { TILE, WIDTH, type Size } from "./layout";
import type { Fresh } from "./Mini";
import type { Places } from "./places";
import { useGestures, type Point, type View } from "./camera";

export type { Point, View };
export interface Line {
  link: Link;
  // What's on it: its rule, its share, how many went.
  says: string;
  // Something goes along it.
  busy: boolean;
  // This many are on their way along it right now. `run` tells one trip from the next.
  moving?: { n: number; run: string } | undefined;
  // Something has been along it.
  walked?: boolean;
}

// What has to be kept clear of it: the line on top, and what you type in at the foot.
export const clear = (room: Size): { top: number; foot: number } => (room.w < 760 ? { top: 118, foot: 132 } : { top: 76, foot: 132 });
// These boxes, in the middle of the room there is. Too big to fit and still be read, they start at their beginning.
export const framed = (rects: (Point & Size)[], room: Size, o: { min: number; max: number }): View => {
  if (!rects.length || !room.w) return { x: room.w / 2, y: room.h / 2, z: 1 };
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  const { top, foot } = clear(room);
  const w = room.w - 32;
  const h = Math.max(160, room.h - top - foot);
  const z = Math.min(o.max, Math.max(o.min, Math.min(w / (x1 - x0), h / (y1 - y0))));
  return {
    x: (x1 - x0) * z > w ? 16 - x0 * z : room.w / 2 - ((x0 + x1) / 2) * z,
    y: (y1 - y0) * z > h ? top - y0 * z : top + h / 2 - ((y0 + y1) / 2) * z,
    z,
  };
};

const measure = (el: HTMLElement | null, then: (s: Size) => void): (() => void) | undefined => {
  if (!el) return undefined;
  const r = new ResizeObserver(() => then({ w: el.offsetWidth, h: el.offsetHeight }));
  r.observe(el);
  return () => r.disconnect();
};

type Rect = Point & Size;
interface Path {
  d: string;
  mid: Point;
}
const curve = (a: Point, c: Point, d: Point, b: Point): Path => ({
  d: `M${a.x} ${a.y}C${c.x} ${c.y} ${d.x} ${d.y} ${b.x} ${b.y}`,
  mid: { x: (a.x + 3 * c.x + 3 * d.x + b.x) / 8, y: (a.y + 3 * c.y + 3 * d.y + b.y) / 8 },
});
// How far a name reaches past its tile, on one line or two. A line going back keeps clear of it.
const named = (title: string) => (title.length > 16 ? 48 : 30);
// Room under everything for the lines that go back.
export const ROUND = 64;
export const pathFor = (a: Rect, b: Rect, dir: Flow["dir"], tie: boolean, names: [number, number] = [0, 0]): Path => {
  if (tie) {
    const from = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    const to = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    return curve(from, from, to, to);
  }
  if (dir === "LR") {
    // Going back to an earlier box goes round underneath.
    if (b.x < a.x + a.w - 24) {
      const from = { x: a.x + a.w / 2, y: a.y + a.h + names[0] };
      const to = { x: b.x + b.w / 2, y: b.y + b.h + names[1] };
      const low = Math.max(from.y, to.y) + 62;
      return curve(from, { x: from.x, y: low }, { x: to.x, y: low }, to);
    }
    const from = { x: a.x + a.w, y: a.y + Math.min(a.h / 2, 60) };
    const to = { x: b.x, y: b.y + Math.min(b.h / 2, 60) };
    const bend = Math.max(36, (to.x - from.x) / 2);
    return curve(from, { x: from.x + bend, y: from.y }, { x: to.x - bend, y: to.y }, to);
  }
  if (b.y < a.y + a.h - 24) {
    // Names are on the right of the tiles, so it goes round on the left.
    if (names[0]) {
      const from = { x: a.x, y: a.y + a.h / 2 };
      const to = { x: b.x, y: b.y + b.h / 2 };
      const out = Math.min(from.x, to.x) - 60;
      return curve(from, { x: out, y: from.y }, { x: out, y: to.y }, to);
    }
    const from = { x: a.x + a.w, y: a.y + a.h / 2 };
    const to = { x: b.x + b.w, y: b.y + b.h / 2 };
    const out = Math.max(from.x, to.x) + 70;
    return curve(from, { x: out, y: from.y }, { x: out, y: to.y }, to);
  }
  const from = { x: a.x + a.w / 2, y: a.y + a.h };
  const to = { x: b.x + b.w / 2, y: b.y };
  const bend = Math.max(30, (to.y - from.y) / 2);
  return curve(from, { x: from.x, y: from.y + bend }, { x: to.x, y: to.y - bend }, to);
};

// The box nearest in the arrow's direction, favouring what's straight ahead.
export const beside = (at: Places, from: string, key: string): string | null => {
  const ways: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const way = ways[key];
  const here = at[from];
  if (!way || !here) return null;
  let best: string | null = null;
  let near = Infinity;
  for (const [id, p] of Object.entries(at)) {
    const ahead = (p.x - here.x) * way[0] + (p.y - here.y) * way[1];
    const off = Math.abs((p.x - here.x) * way[1]) + Math.abs((p.y - here.y) * way[0]);
    if (id === from || ahead <= 8 || ahead + off * 2 >= near) continue;
    near = ahead + off * 2;
    best = id;
  }
  return best;
};

const GLIDE = "520ms cubic-bezier(0.22, 0.8, 0.24, 1)";
// Things on their way along a line. A crowd is shown as a few: the number is on the box they reach.
export const TRIP = { most: 7, apart: 85, each: 520 };
function Dots({ d, n }: { d: string; n: number }) {
  return Array.from({ length: Math.min(TRIP.most, n) }, (_, i) => (
    <motion.span
      key={i}
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 size-2.5 rounded-full bg-success"
      style={{ offsetPath: `path("${d}")`, offsetRotate: "0deg" }}
      initial={{ offsetDistance: "0%", opacity: 0 }}
      animate={{ offsetDistance: "100%", opacity: [0, 1, 1, 0] }}
      transition={{ duration: TRIP.each / 1000, delay: (i * TRIP.apart) / 1000, ease: "easeInOut", opacity: { duration: TRIP.each / 1000, delay: (i * TRIP.apart) / 1000, times: [0, 0.1, 0.9, 1] } }}
    />
  ));
}

export interface CanvasProps {
  boxes: Box[];
  dir: Flow["dir"];
  lines: Line[];
  at: Places;
  sizes: Record<string, Size>;
  onSize: (id: string, s: Size) => void;
  view: View | null;
  room: Size;
  onRoom: (s: Size) => void;
  onView: (v: View) => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, p: Point) => void;
  onJoin: (a: string, b: string) => void;
  // A line let go over nothing, or the plus pressed: what comes next? `screen` is where to ask.
  onAdd: (from: string, world: Point | null, screen: Point) => void;
  onLine: (link: Link, screen: Point) => void;
  onDelete: (id: string) => void;
  name: (b: Box) => string;
  // Dims the boxes nobody has got to while trying it.
  faded: ((id: string) => boolean) | null;
  // All of it at once: each box a tile, pressed to look closer, and nothing to change.
  tiles?: boolean;
  onEnter?: (id: string) => void;
  // Zoomed past where tiles or cards still make sense. `id`: the box nearest.
  onPast?: (way: "in" | "out", id: string | null) => void;
  // The view was moved for the person, so it glides there. By their own hand it never does.
  glide?: boolean;
  // Offered, and not in the drawing yet: dashed, and nothing to take hold of.
  fresh?: Fresh | null;
  // At work, or stopped until the person says yes.
  ring?: (id: string) => "busy" | "waits" | null;
  children: (b: Box) => ReactNode;
}

export function Canvas(p: CanvasProps) {
  const still = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [pull, setPull] = useState<{ from: string; to: Point } | null>(null);
  const at: Places = drag ? { ...p.at, [drag.id]: { x: drag.x, y: drag.y } } : p.at;
  const view = p.view ?? { x: 0, y: 0, z: 1 };
  const { onView, onRoom } = p;
  const { now, pinching, local, follow, finger } = useGestures(root, {
    view,
    onView,
    min: p.tiles ? 0.15 : 0.35,
    max: 1.6,
    ...(p.onPast ? { past: { ...(p.tiles ? { over: 1.5 } : { under: 0.5 }), go: (way, around) => p.onPast?.(way, nearest(around)) } } : {}),
    onPinch: () => {
      setDrag(null);
      setPull(null);
    },
  });
  const rect = (id: string): Rect => ({ ...(at[id] ?? { x: 0, y: 0 }), ...(p.tiles ? { w: TILE, h: TILE } : (p.sizes[id] ?? { w: WIDTH, h: 130 })) });
  function nearest(to: Point): string | null {
    const v = now.current;
    const off = (b: Box) => ((r) => Math.hypot((r.x + r.w / 2) * v.z + v.x - to.x, (r.y + r.h / 2) * v.z + v.y - to.y))(rect(b.id));
    return p.boxes.reduce<Box | null>((best, b) => (!best || off(b) < off(best) ? b : best), null)?.id ?? null;
  }
  const world = (e: { clientX: number; clientY: number }): Point => {
    const l = local(e);
    return { x: (l.x - now.current.x) / now.current.z, y: (l.y - now.current.y) / now.current.z };
  };
  useEffect(() => measure(root.current, onRoom), [onRoom]);

  const pan = (e: Press) => {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest("[data-box],[data-line]"))) return;
    p.onSelect(null);
    slide(e, () => undefined);
  };
  const slide = (e: Press, tapped: () => void) => {
    const from = { ...now.current };
    follow(
      e,
      (x) => onView({ ...from, x: from.x + x.clientX - e.clientX, y: from.y + x.clientY - e.clientY }),
      (x, far) => !far && !pinching.current && x.type === "pointerup" && Math.hypot(x.clientX - e.clientX, x.clientY - e.clientY) < 6 && tapped(),
    );
  };

  const hold = (e: Press, id: string) => {
    if (e.button !== 0) return;
    if (p.tiles) return slide(e, () => p.onEnter?.(id));
    p.onSelect(id);
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest("input,textarea,select,button,a,[data-still]")) return;
    const from = at[id] ?? { x: 0, y: 0 };
    // Whatever's in sight stays put under the pointer.
    onView(now.current);
    const to = (x: PointerEvent) => ({ x: Math.round(from.x + (x.clientX - e.clientX) / now.current.z), y: Math.round(from.y + (x.clientY - e.clientY) / now.current.z) });
    follow(
      e,
      (x) => setDrag({ id, ...to(x) }),
      (x, far) => {
        setDrag(null);
        if (far) p.onMove(id, to(x));
      },
    );
  };

  const handle = (e: Press, id: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onView(now.current);
    follow(
      e,
      (x) => setPull({ from: id, to: world(x) }),
      (x, far) => {
        setPull(null);
        if (pinching.current) return;
        const over = document.elementFromPoint(x.clientX, x.clientY)?.closest<HTMLElement>("[data-box]")?.dataset.box;
        if (!far) p.onAdd(id, null, { x: x.clientX, y: x.clientY });
        else if (over) p.onJoin(id, over);
        else p.onAdd(id, world(x), { x: x.clientX, y: x.clientY });
      },
    );
  };

  // Brought into sight when the keyboard lands on it.
  const reveal = (id: string) => {
    const v = now.current;
    const r = rect(id);
    const left = r.x * v.z + v.x;
    const top = r.y * v.z + v.y;
    const dx = left < 12 ? 12 - left : Math.min(0, p.room.w - 12 - (left + r.w * v.z));
    const dy = top < 72 ? 72 - top : Math.min(0, p.room.h - 150 - (top + r.h * v.z));
    if (dx || dy) onView({ ...v, x: v.x + Math.max(dx, 12 - left), y: v.y + Math.max(dy, 72 - top) });
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>, id: string) => {
    const box = e.currentTarget;
    if (e.target !== box) {
      if (e.key === "Escape") {
        e.preventDefault();
        box.focus();
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (p.tiles) return p.onEnter?.(id);
      box.querySelector<HTMLElement>("textarea,input,select,[data-first]")?.focus();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      p.onDelete(id);
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const to = beside(at, id, e.key);
      if (to) root.current?.querySelector<HTMLElement>(`[data-box="${CSS.escape(to)}"]`)?.focus();
    }
  };

  const title = (id: string) => p.boxes.find((b) => b.id === id)?.title ?? "";
  const paths = p.lines.flatMap((l) => (at[l.link.a] && at[l.link.b] ? [{ ...l, ...pathFor(rect(l.link.a), rect(l.link.b), p.dir, l.link.tie, p.tiles ? [named(title(l.link.a)), named(title(l.link.b))] : [0, 0]) }] : []));
  return (
    <div
      ref={root}
      className="canvas-fill absolute inset-0 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing"
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, ...(p.glide ? { transition: `background-position ${GLIDE}` } : {}) }}
      onPointerDownCapture={finger}
      onPointerDown={pan}
      // Focusing something off screen would scroll this instead of panning it.
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
    >
      <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, ...(p.glide ? { transition: `transform ${GLIDE}` } : {}) }}>
        <svg className="pointer-events-none absolute top-0 left-0 size-px overflow-visible" aria-hidden="true">
          {paths.map((l) => (
            <g key={`${l.link.a}>${l.link.b}>${l.link.rule ?? ""}>${l.link.tie}`}>
              <path d={l.d} fill="none" strokeLinecap="round" strokeWidth={l.link.tie ? 2 : 2.5} strokeDasharray={l.link.tie ? "1 8" : p.fresh?.links.has(linkKey(l.link)) ? "2 8" : undefined} className={cn(p.fresh?.links.has(linkKey(l.link)) ? "stroke-selection" : l.walked ? "stroke-success" : "stroke-(--frame-line)", !drag && "transition-[d,stroke] duration-300 ease-out")} />
              {l.busy && <motion.path d={l.d} fill="none" strokeLinecap="round" strokeWidth={4} strokeDasharray="0 24" className="stroke-selection" {...(still ? {} : { animate: { strokeDashoffset: [0, -24] }, transition: { duration: 0.9, ease: "linear" as const, repeat: Infinity } })} />}
            </g>
          ))}
          {pull && <path d={`M${rect(pull.from).x + rect(pull.from).w / 2} ${rect(pull.from).y + rect(pull.from).h / 2}L${pull.to.x} ${pull.to.y}`} fill="none" strokeWidth={2.5} strokeDasharray="6 6" className="stroke-selection" />}
        </svg>
        {!still && paths.map((l) => l.moving && <Dots key={`${l.link.a}>${l.link.b}>${l.link.rule ?? ""} ${l.moving.run}`} d={l.d} n={l.moving.n} />)}
        {p.boxes.map((b) => {
          const ring = p.ring?.(b.id);
          const tied = p.lines.some((l) => l.link.tie && l.link.a === b.id);
          const where = at[b.id] ?? { x: 0, y: 0 };
          return (
            <div
              key={b.id}
              ref={(el) => (p.tiles ? undefined : measure(el, (s) => p.onSize(b.id, s)))}
              data-box={b.id}
              role="group"
              tabIndex={0}
              aria-label={p.name(b)}
              onPointerDown={(e) => hold(e, b.id)}
              onFocus={(e) => {
                p.onSelect(b.id);
                if (e.target === e.currentTarget && e.currentTarget.matches(":focus-visible")) reveal(b.id);
              }}
              onKeyDown={(e) => keys(e, b.id)}
              style={{ left: where.x, top: where.y, ...(p.tiles ? { width: TILE, height: TILE } : { width: b.kind === "if" ? 264 : WIDTH }) }}
              className={cn(
                "group/box absolute bg-background shadow-card outline-none transition-[left,top,opacity,box-shadow] duration-300 ease-out focus-visible:ring-2 focus-visible:ring-selection",
                p.tiles ? "cursor-pointer rounded-3xl" : "cursor-default rounded-panel",
                ring === "busy" && "shadow-busy",
                ring === "waits" && "shadow-waits",
                drag?.id === b.id && "z-card-drag cursor-grabbing transition-none",
                p.selected === b.id && "z-card-selected shadow-float ring-2 ring-selection",
                p.faded?.(b.id) && "opacity-45",
                p.fresh?.boxes.has(b.id) && "pointer-events-none outline-2 outline-offset-4 outline-selection outline-dashed",
              )}
            >
              {p.children(b)}
              {!tied && !p.tiles && (
                <button
                  type="button"
                  aria-label={`Add what comes after ${b.title}`}
                  onPointerDown={(e) => handle(e, b.id)}
                  // A press with no pointer is the keyboard's.
                  onClick={(e) => {
                    if (e.detail) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    p.onAdd(b.id, null, { x: r.left, y: r.bottom });
                  }}
                  className={cn(
                    "group/plus absolute z-raised grid size-11 touch-none cursor-crosshair place-items-center outline-none transition-opacity",
                    // The lines already say what follows: another way out is offered once it's the box you're on.
                    p.lines.some((l) => !l.link.tie && l.link.a === b.id) && p.selected !== b.id && "opacity-0 group-hover/box:opacity-100 focus-visible:opacity-100",
                    p.dir === "LR" ? "top-[38px] -right-[22px]" : "-bottom-[22px] left-1/2 -translate-x-1/2",
                  )}
                >
                  <span aria-hidden="true" className="grid size-[22px] place-items-center rounded-full bg-background text-base leading-none text-muted-foreground shadow-card ring-1 ring-border transition group-hover/plus:bg-selection group-hover/plus:text-primary-foreground group-focus-visible/plus:ring-2 group-focus-visible/plus:ring-selection">
                    +
                  </span>
                </button>
              )}
            </div>
          );
        })}
        {paths.map((l) =>
          l.link.tie || p.tiles || p.fresh?.links.has(linkKey(l.link)) ? null : (
            <button
              key={`${l.link.a}>${l.link.b}>${l.link.rule ?? ""}`}
              type="button"
              data-line
              aria-label={`Line from ${p.boxes.find((b) => b.id === l.link.a)?.title ?? l.link.a} to ${p.boxes.find((b) => b.id === l.link.b)?.title ?? l.link.b}${l.says ? `: ${l.says}` : ""}`}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                p.onLine(l.link, { x: r.left, y: r.bottom + 4 });
              }}
              style={{ left: l.mid.x, top: l.mid.y }}
              className="group/line absolute z-raised grid min-h-8 min-w-8 -translate-x-1/2 -translate-y-1/2 place-items-center outline-none pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              <span className={cn("grid max-w-44 place-items-center truncate rounded-full bg-background font-medium whitespace-nowrap shadow-card ring-1 ring-border group-hover/line:ring-selection group-focus-visible/line:ring-2 group-focus-visible/line:ring-selection", l.says ? "px-2.5 py-1 text-xs text-foreground tabular-nums" : "size-[22px] text-base leading-none text-muted-foreground")}>{l.says || "+"}</span>
            </button>
          ),
        )}
      </div>
    </div>
  );
}
