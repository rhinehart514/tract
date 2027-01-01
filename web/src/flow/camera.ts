// How a surface is moved, shared by a flow's canvas and the map so both feel the same: a wheel pans, a
// pinch or a wheel with control zooms about the pointer, two fingers do both, and a drag is followed
// until it lifts.

import { useEffect, useRef, useState, type PointerEvent as Press, type RefObject } from "react";

export interface View {
  x: number;
  y: number;
  z: number;
}
export interface Point {
  x: number;
  y: number;
}

// The view with `by` times the zoom, keeping what's under `around` under `then`.
export const zoomed = (v: View, around: Point, by: number, min: number, max: number, then: Point = around): View => {
  const z = Math.min(max, Math.max(min, v.z * by));
  return { z, x: then.x - ((around.x - v.x) * z) / v.z, y: then.y - ((around.y - v.y) * z) / v.z };
};

export interface Gestures {
  view: View;
  onView: (v: View) => void;
  min: number;
  max: number;
  // Zoomed past one of these, in or out: whoever holds the surface takes it from there.
  past?: { under?: number; over?: number; go: (way: "in" | "out", around: Point) => void };
  // A second finger came down: whatever the first was doing is dropped.
  onPinch?: () => void;
}

export function useGestures(root: RefObject<HTMLElement | null>, g: Gestures) {
  // Kept in step by hand between renders, so fast events build on each other.
  const now = useRef(g.view);
  const held = useRef(g);
  useEffect(() => {
    now.current = g.view;
    held.current = g;
  });
  const fingers = useRef(new Map<number, Point>());
  // Set while two fingers are down, so neither moves anything or pans by itself.
  const pinching = useRef(false);

  // Made once: everything they read is in a ref, so whoever listens keeps the same ones.
  const [{ local, apply, zoom }] = useState(() => {
    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = root.current?.getBoundingClientRect();
      return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
    };
    const apply = (next: View) => {
      now.current = next;
      held.current.onView(next);
    };
    const zoom = (around: Point, by: number, then: Point = around) => {
      const { min, max, past } = held.current;
      const v = now.current;
      if (past?.under && by < 1 && v.z * by < past.under) return past.go("out", around);
      if (past?.over && by > 1 && v.z * by > past.over) return past.go("in", around);
      apply(zoomed(v, around, by, min, max, then));
    };
    return { local, apply, zoom };
  });

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      // A box with its own scrolling keeps it.
      if (e.target instanceof Element && e.target.closest("[data-scroll]")) return;
      e.preventDefault();
      // A trackpad pinch arrives as a wheel with the control key down.
      if (e.ctrlKey || e.metaKey) return zoom(local(e), Math.exp(-e.deltaY * 0.01));
      const v = now.current;
      apply({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [root, local, zoom, apply]);

  // Follows one pointer until it lifts.
  const follow = (start: Press, move: (e: PointerEvent, far: boolean) => void, end: (e: PointerEvent, far: boolean) => void) => {
    let far = false;
    const moving = (e: PointerEvent) => {
      if (e.pointerId !== start.pointerId || pinching.current) return;
      far ||= Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 5;
      if (far) move(e, far);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== start.pointerId) return;
      window.removeEventListener("pointermove", moving);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      end(e, far && !pinching.current && e.type !== "pointercancel");
    };
    window.addEventListener("pointermove", moving);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // Seen before anything inside: a second finger turns whatever the first was doing into a pinch.
  const finger = (e: Press) => {
    if (e.pointerType !== "touch") return;
    fingers.current.set(e.pointerId, local(e));
    const lift = (x: PointerEvent) => {
      fingers.current.delete(x.pointerId);
      if (!fingers.current.size) pinching.current = false;
      window.removeEventListener("pointermove", move);
    };
    const move = (x: PointerEvent) => {
      if (x.pointerId !== e.pointerId) return;
      const all = [...fingers.current.entries()];
      const other = all.find(([id]) => id !== x.pointerId)?.[1];
      const was = fingers.current.get(x.pointerId);
      const is = local(x);
      fingers.current.set(x.pointerId, is);
      if (!other || !was) return;
      const apart = (a: Point) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
      const mid = (a: Point) => ({ x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 });
      zoom(mid(was), apart(is) / apart(was), mid(is));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", lift, { once: true });
    window.addEventListener("pointercancel", lift, { once: true });
    if (fingers.current.size > 1) {
      pinching.current = true;
      held.current.onPinch?.();
    }
  };

  return { now, pinching, local, apply, zoom, follow, finger };
}
