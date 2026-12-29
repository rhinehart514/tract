// The surface the boxes sit on: pan with a drag, a wheel or two fingers, zoom with a pinch, move a box by
// its name, and pull a line from a box's plus to another box or to empty space. The lines are drawn
// here; what's in a box is the caller's.

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type PointerEvent as Press } from "react";
import type { Box, Flow, Link } from "@core/flow.ts";
import { cn } from "@/lib/utils";
import { WIDTH, type Size } from "./layout";
import type { Places } from "./places";
import { useGestures, type Point, type View } from "./camera";

export type { Point, View };
export interface Line {
  link: Link;
  // What's on it: its rule, its share, how many went.
  says: string;
  // Something goes along it.
  busy: boolean;
}

// Everything in sight, no bigger than life. Too big to fit and still be read, it starts at its beginning.
export const fitted = (at: Places, sizes: Record<string, Size>, room: Size): View => {
  const ids = Object.keys(at);
  if (!ids.length || !room.w) return { x: room.w / 2, y: room.h / 2, z: 1 };
  const x0 = Math.min(...ids.map((id) => at[id]?.x ?? 0));
  const y0 = Math.min(...ids.map((id) => at[id]?.y ?? 0));
  const x1 = Math.max(...ids.map((id) => (at[id]?.x ?? 0) + (sizes[id]?.w ?? WIDTH)));
  const y1 = Math.max(...ids.map((id) => (at[id]?.y ?? 0) + (sizes[id]?.h ?? 130)));
  const top = room.w < 760 ? 128 : 84;
  // On a narrow screen only the sentence box sits at the foot.
  const foot = room.w < 760 ? 92 : 150;
  const w = room.w - 40;
  const h = Math.max(200, room.h - top - foot);
  const z = Math.min(1, Math.max(0.6, Math.min(w / (x1 - x0), h / (y1 - y0))));
  return {
    x: (x1 - x0) * z > w ? 20 - x0 * z : room.w / 2 - ((x0 + x1) / 2) * z,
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
export const pathFor = (a: Rect, b: Rect, dir: Flow["dir"], tie: boolean): Path => {
  if (tie) {
    const from = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    const to = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    return curve(from, from, to, to);
  }
  if (dir === "LR") {
    // Going back to an earlier box goes round underneath.
    if (b.x < a.x + a.w - 24) {
      const from = { x: a.x + a.w / 2, y: a.y + a.h };
      const to = { x: b.x + b.w / 2, y: b.y + b.h };
      const low = Math.max(from.y, to.y) + 70;
      return curve(from, { x: from.x, y: low }, { x: to.x, y: low }, to);
    }
    const from = { x: a.x + a.w, y: a.y + Math.min(a.h / 2, 60) };
    const to = { x: b.x, y: b.y + Math.min(b.h / 2, 60) };
    const bend = Math.max(36, (to.x - from.x) / 2);
    return curve(from, { x: from.x + bend, y: from.y }, { x: to.x - bend, y: to.y }, to);
  }
  if (b.y < a.y + a.h - 24) {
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
  // Set when this sits inside the map: zooming right out goes back to it.
  onFar?: (v: View) => void;
  children: (b: Box) => ReactNode;
}

export function Canvas(p: CanvasProps) {
  const still = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [pull, setPull] = useState<{ from: string; to: Point } | null>(null);
  const at: Places = drag ? { ...p.at, [drag.id]: { x: drag.x, y: drag.y } } : p.at;
  const view = p.view ?? fitted(p.at, p.sizes, p.room);
  const { onView, onRoom } = p;
  const { now, pinching, local, follow, finger } = useGestures(root, {
    view,
    onView,
    min: 0.35,
    max: 1.6,
    ...(p.onFar ? { far: { at: 0.45, go: p.onFar } } : {}),
    onPinch: () => {
      setDrag(null);
      setPull(null);
    },
  });
  const rect = (id: string): Rect => ({ ...(at[id] ?? { x: 0, y: 0 }), ...(p.sizes[id] ?? { w: WIDTH, h: 130 }) });
  const world = (e: { clientX: number; clientY: number }): Point => {
    const l = local(e);
    return { x: (l.x - now.current.x) / now.current.z, y: (l.y - now.current.y) / now.current.z };
  };
  useEffect(() => measure(root.current, onRoom), [onRoom]);

  const pan = (e: Press) => {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest("[data-box],[data-line]"))) return;
    const from = { ...now.current };
    p.onSelect(null);
    follow(
      e,
      (x) => onView({ ...from, x: from.x + x.clientX - e.clientX, y: from.y + x.clientY - e.clientY }),
      () => undefined,
    );
  };

  const hold = (e: Press, id: string) => {
    if (e.button !== 0) return;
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

  const paths = p.lines.flatMap((l) => (at[l.link.a] && at[l.link.b] ? [{ ...l, ...pathFor(rect(l.link.a), rect(l.link.b), p.dir, l.link.tie) }] : []));
  return (
    <div
      ref={root}
      className="canvas-fill absolute inset-0 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing"
      style={{ backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDownCapture={finger}
      onPointerDown={pan}
      // Focusing something off screen would scroll this instead of panning it.
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
    >
      <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <svg className="pointer-events-none absolute top-0 left-0 size-px overflow-visible" aria-hidden="true">
          {paths.map((l) => (
            <g key={`${l.link.a}>${l.link.b}>${l.link.rule ?? ""}>${l.link.tie}`}>
              <path d={l.d} fill="none" strokeLinecap="round" strokeWidth={l.link.tie ? 2 : 2.5} strokeDasharray={l.link.tie ? "1 8" : l.link.guess && !l.busy ? "7 7" : undefined} className="stroke-(--frame-line)" />
              {l.busy && <motion.path d={l.d} fill="none" strokeLinecap="round" strokeWidth={4} strokeDasharray="0 24" className="stroke-selection" {...(still ? {} : { animate: { strokeDashoffset: [0, -24] }, transition: { duration: 0.9, ease: "linear" as const, repeat: Infinity } })} />}
            </g>
          ))}
          {pull && <path d={`M${rect(pull.from).x + rect(pull.from).w / 2} ${rect(pull.from).y + rect(pull.from).h / 2}L${pull.to.x} ${pull.to.y}`} fill="none" strokeWidth={2.5} strokeDasharray="6 6" className="stroke-selection" />}
        </svg>
        {p.boxes.map((b) => {
          const tied = p.lines.some((l) => l.link.tie && l.link.a === b.id);
          const where = at[b.id] ?? { x: 0, y: 0 };
          return (
            <div
              key={b.id}
              ref={(el) => measure(el, (s) => p.onSize(b.id, s))}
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
              style={{ left: where.x, top: where.y, width: b.kind === "if" ? 264 : WIDTH }}
              className={cn(
                "group/box absolute cursor-default rounded-panel bg-background shadow-card outline-none transition-[left,top,opacity] duration-300 ease-out focus-visible:ring-2 focus-visible:ring-selection",
                drag?.id === b.id && "z-card-drag cursor-grabbing transition-none",
                p.selected === b.id && "z-card-selected shadow-float ring-2 ring-selection",
                p.faded?.(b.id) && "opacity-45",
              )}
            >
              {p.children(b)}
              {!tied && (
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
                    "group/plus absolute z-raised grid size-11 touch-none cursor-crosshair place-items-center outline-none",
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
          l.link.tie ? null : (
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
              className="group/line absolute z-raised grid min-h-8 min-w-8 -translate-x-1/2 -translate-y-1/2 place-items-center outline-none"
            >
              <span className={cn("max-w-44 truncate rounded-full bg-background text-xs font-medium whitespace-nowrap text-foreground tabular-nums shadow-card ring-1 ring-border group-hover/line:ring-selection group-focus-visible/line:ring-2 group-focus-visible/line:ring-selection", l.says ? "px-2.5 py-1" : "size-2.5 opacity-0 group-hover/line:opacity-100 group-focus-visible/line:opacity-100 pointer-coarse:opacity-100")}>{l.says}</span>
            </button>
          ),
        )}
      </div>
    </div>
  );
}
