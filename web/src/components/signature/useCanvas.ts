// The canvas's moving parts as hooks: the view (pan, zoom, easing to where fit sends it), card
// heights, arrow nudges sent as one move, and the pointer gestures (pan, drag, box select, link,
// drag a frame).

import { animate, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type RefObject } from "react";
import type { ArchEdge, BoardFrame } from "@core/types.ts";
import { boxOf, CARD_W, clampK, lerp, touches, type Box, type FreeItem, type Rect, type View } from "./canvas";

type Div = RefObject<HTMLDivElement | null>;

export function useView(box: Div) {
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const reduce = useReducedMotion();
  const now = useRef(view);
  useLayoutEffect(() => {
    now.current = view;
  });
  // The view eases to where fit and zoom send it; any hand on the canvas stops that at once.
  const flight = useRef<AnimationPlaybackControls | null>(null);
  const stop = useCallback(() => {
    flight.current?.stop();
    flight.current = null;
  }, []);
  const goTo = useCallback(
    (to: View, instant = false) => {
      flight.current?.stop();
      if (instant || reduce) {
        setView(to);
        return;
      }
      const from = now.current;
      flight.current = animate(0, 1, { duration: 0.38, ease: [0.2, 0.8, 0.2, 1], onUpdate: (t) => setView(lerp(from, to, t)) });
    },
    [reduce],
  );
  // Wheel pans; pinch or ⌘/ctrl-wheel zooms around the pointer.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.target instanceof Element && e.target.closest("[data-scroll]")) return;
      e.preventDefault();
      stop();
      const r = el.getBoundingClientRect();
      setView((v) => {
        if (!e.ctrlKey && !e.metaKey) return { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
        const k = clampK(v.k * Math.exp(-e.deltaY * 0.01));
        const [px, py] = [e.clientX - r.left, e.clientY - r.top];
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [box, stop]);
  // Fit a box of the board in view, never past 100%: as far out as it takes to show it all, with
  // room above for what floats at the top and below for the bar.
  const fit = (b: Box, instant = false) => {
    const el = box.current;
    if (!el) return;
    const [w, room] = [el.clientWidth, el.clientHeight - 96 - 110];
    const k = clampK(Math.min(1, (w - 96) / (b.x1 - b.x0), room / (b.y1 - b.y0)));
    goTo({ k, x: Math.max(24, (w - (b.x1 - b.x0) * k) / 2) - b.x0 * k, y: 96 + Math.max(0, (room - (b.y1 - b.y0) * k) / 2) - b.y0 * k }, instant);
  };
  // One card in the middle at full size.
  const center = (at: [number, number], instant = false) => {
    const el = box.current;
    if (el) goTo({ k: 1, x: el.clientWidth / 2 - at[0] - CARD_W / 2, y: el.clientHeight / 3 - at[1] }, instant);
  };
  // Zoom around the middle of the window, easing there.
  const zoomTo = (target: number) => {
    const el = box.current;
    if (!el) return;
    const [px, py] = [el.clientWidth / 2, el.clientHeight / 2];
    const v = now.current;
    const k = clampK(target);
    goTo({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k });
  };
  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = box.current?.getBoundingClientRect();
    return [(cx - (r?.left ?? 0) - view.x) / view.k, (cy - (r?.top ?? 0) - view.y) / view.k];
  };
  return { view, setView, stop, fit, center, zoomTo, toWorld };
}

// Each card's height (for links and box selection) and the canvas's size.
export function useMeasure(box: Div) {
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Measured when anything resizes, and on every render's new cards (an observer reports each
  // element once when it starts watching it).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const next: Record<string, number> = {};
      for (const c of el.querySelectorAll<HTMLElement>("[data-card]")) next[c.dataset.card ?? ""] = c.offsetHeight;
      setHeights((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
      setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of el.querySelectorAll("[data-card]")) ro.observe(c);
    return () => ro.disconnect();
  });
  return { heightOf: (id: string) => heights[id] ?? 72, size };
}

const whereOf = (items: FreeItem[]) => items.map((i) => `${i.id}@${i.at[0]},${i.at[1]}`).join("|");

// Arrow nudges, as where each nudged card is going. Every press adds to the newest position
// here, so no step is lost; a burst is sent as one move once the keys rest (one undo), and the
// cards show here until the board catches up.
export function useNudge(items: FreeItem[], onMove: (to: Record<string, [number, number]>) => void) {
  const [shown, setShown] = useState<ReadonlyMap<string, [number, number]> | null>(null);
  const pending = useRef<{ to: Map<string, [number, number]>; unsent: boolean; timer: number } | null>(null);
  const latest = useRef({ items, onMove });
  useLayoutEffect(() => {
    latest.current = { items, onMove };
  });
  const send = useCallback(() => {
    const n = pending.current;
    if (!n?.unsent) return;
    window.clearTimeout(n.timer);
    pending.current = { ...n, unsent: false };
    latest.current.onMove(Object.fromEntries(n.to));
  }, []);
  const nudgeBy = (ids: string[], dx: number, dy: number) => {
    const was = pending.current;
    const to = new Map(was?.to);
    for (const it of latest.current.items.filter((i) => ids.includes(i.id))) {
      const [x, y] = to.get(it.id) ?? it.at;
      to.set(it.id, [x + dx, y + dy]);
    }
    window.clearTimeout(was?.timer);
    pending.current = { to, unsent: true, timer: window.setTimeout(send, 250) };
    setShown(to);
  };
  // Once a burst is sent, the board's own positions take over as soon as they arrive.
  const where = whereOf(items);
  useEffect(() => {
    if (!pending.current || pending.current.unsent) return;
    pending.current = null;
    setShown(null);
  }, [where]);
  // Leaving the board sends what's waiting.
  useEffect(() => send, [send]);
  return { at: (id: string) => shown?.get(id), nudgeBy, send };
}

type Drag = { sx: number; sy: number; dx: number; dy: number; moved: boolean };
export type Gesture =
  | { kind: "pan"; sx: number; sy: number; view: View }
  | ({ kind: "move"; ids: string[]; id: string; additive: boolean } & Drag)
  | { kind: "box"; x0: number; y0: number; x1: number; y1: number; base: string[] }
  | { kind: "link"; from: string; x: number; y: number }
  // A frame dragged by its name: it carries the cards inside it.
  | ({ kind: "frame"; id: string; cards: string[] } & Drag);

export type GestureCtx = {
  box: Div;
  view: View;
  setView: (v: View) => void;
  stopView: () => void;
  toWorld: (cx: number, cy: number) => [number, number];
  items: FreeItem[];
  edges: ArchEdge[];
  frames: BoardFrame[];
  selected: string[];
  rectOf: (it: FreeItem) => Rect;
  onSelect: (ids: string[]) => void;
  onMove: (to: Record<string, [number, number]>) => void;
  onLink: (from: string, to: string) => void;
  onFrames: (frames: BoardFrame[], moves: Record<string, [number, number]>) => void;
};

// The offset a drag adds, once it's moved past a few pixels (then the pointer is captured).
const dragged = <T extends Drag>(g: T, e: RPointerEvent, k: number, capture: () => void): T => {
  const dx = (e.clientX - g.sx) / k;
  const dy = (e.clientY - g.sy) / k;
  const moved = g.moved || Math.abs(dx) + Math.abs(dy) > 4 / k;
  if (moved && !g.moved) capture();
  return { ...g, dx, dy, moved };
};
const plus = (at: [number, number], dx: number, dy: number): [number, number] => [Math.round(at[0] + dx), Math.round(at[1] + dy)];

export function useGestures(c: GestureCtx) {
  const [g, setG] = useState<Gesture | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  // A drag just ended: the click that follows it does nothing.
  const justDragged = useRef(false);

  const next = (cur: Gesture, e: RPointerEvent): Gesture => {
    const capture = () => c.box.current?.setPointerCapture(e.pointerId);
    switch (cur.kind) {
      case "pan":
        c.setView({ ...cur.view, x: cur.view.x + e.clientX - cur.sx, y: cur.view.y + e.clientY - cur.sy });
        return cur;
      case "frame":
      case "move":
        return dragged(cur, e, c.view.k, capture);
      case "box": {
        const [x1, y1] = c.toWorld(e.clientX, e.clientY);
        return { ...cur, x1, y1 };
      }
      case "link": {
        const [x, y] = c.toWorld(e.clientX, e.clientY);
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-card]")?.dataset.card ?? null;
        setHover(over === cur.from ? null : over);
        return { ...cur, x, y };
      }
    }
  };

  const finish = (cur: Gesture) => {
    switch (cur.kind) {
      case "pan":
        return;
      case "frame": {
        if (!cur.moved) return;
        const { dx, dy } = cur;
        c.onFrames(
          c.frames.map((f) => (f.id === cur.id ? { ...f, at: plus(f.at, dx, dy) } : f)),
          Object.fromEntries(c.items.filter((i) => cur.cards.includes(i.id)).map((i) => [i.id, plus(i.at, dx, dy)])),
        );
        return;
      }
      case "move":
        finishMove(cur);
        return;
      case "box": {
        // A click on empty canvas clears the selection; a box selects what it touches.
        const b = boxOf(cur.x0, cur.y0, cur.x1, cur.y1);
        const hit = b.x1 - b.x0 < 3 && b.y1 - b.y0 < 3 ? [] : c.items.filter((i) => touches(c.rectOf(i), b)).map((i) => i.id);
        c.onSelect([...new Set([...cur.base, ...hit])]);
        return;
      }
      case "link":
        if (hover && !c.edges.some((x) => x.from === cur.from && x.to === hover)) c.onLink(cur.from, hover);
    }
  };
  const finishMove = (cur: Extract<Gesture, { kind: "move" }>) => {
    const on = c.selected.includes(cur.id);
    if (cur.moved) {
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 0);
      c.onMove(Object.fromEntries(c.items.filter((i) => cur.ids.includes(i.id)).map((i) => [i.id, plus(i.at, cur.dx, cur.dy)])));
      if (!on) c.onSelect([cur.id]);
    } else if (cur.additive) c.onSelect(on ? c.selected.filter((x) => x !== cur.id) : [...c.selected, cur.id]);
    else c.onSelect([cur.id]);
  };

  return {
    g,
    hover,
    justDragged,
    start: (e: RPointerEvent, gesture: Gesture) => {
      if (gesture.kind !== "move" && gesture.kind !== "frame") c.box.current?.setPointerCapture(e.pointerId);
      if (gesture.kind === "pan") c.stopView();
      setG(gesture);
    },
    move: (e: RPointerEvent) => {
      if (!g) return;
      // No button held means the press ended somewhere we didn't hear it: nothing drags without one.
      if (e.buttons === 0) {
        setG(null);
        setHover(null);
        return;
      }
      setG(next(g, e));
    },
    up: () => {
      if (g) finish(g);
      setHover(null);
      setG(null);
    },
  };
}
