// Where everything on the map sits: worked out from what there is, the same every time. A business is an
// area in one of four columns, its loops in the order they were first seen, so a new one goes at the end
// and nothing already there moves. A business dragged by hand stays where it was put. Pure.

import type { Flow } from "../../../src/core/flow.ts";
import { layout, WIDTH } from "../flow/layout.ts";
import { readPlaces, type Places } from "../flow/places.ts";
import type { View } from "../flow/camera.ts";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
// A phone holds one business across the screen and swipes to the next.
export interface Shape {
  cell: { w: number; h: number };
  // Loops across a business, and businesses across the map; 0 is one row of all of them.
  across: number;
  columns: number;
}
export const WIDE: Shape = { cell: { w: 960, h: 620 }, across: 2, columns: 4 };
// Up to four businesses sit two by two, so each is twice as large as in a single row.
const FEW = 4;
export const PHONE: Shape = { cell: { w: 760, h: 1260 }, across: 1, columns: 0 };
// Room between two loops for the line that says one starts the other.
export const GAP = 140;
export const PAD = 80;
export const HEAD = 190;

// Kept as they were first seen; what's new goes at the end, oldest day first and as given within a day.
export const steady = (kept: readonly string[], here: { key: string; day: string }[]): string[] => {
  const present = new Set(here.map((x) => x.key));
  const had = new Set(kept);
  const fresh = here.filter((x) => !had.has(x.key)).sort((a, b) => a.day.localeCompare(b.day));
  return [...kept.filter((k) => present.has(k)), ...fresh.map((x) => x.key)];
};
// What to remember: everything ever seen, so one that goes and comes back has its old turn.
export const remember = (kept: readonly string[], order: readonly string[]): string[] => [...kept, ...order.filter((k) => !kept.includes(k))];

export interface Placed {
  areas: Map<string, Rect>;
  cells: Map<string, Rect>;
}
export const arrange = (businesses: string[], loops: { at: string; space: string }[], moved: Record<string, { x: number; y: number }>, shape: Shape): Placed => {
  const areas = new Map<string, Rect>();
  const cells = new Map<string, Rect>();
  const { cell, across, columns } = shape;
  const w = across * cell.w + (across - 1) * GAP + 2 * PAD;
  const foot: number[] = [];
  businesses.forEach((space, i) => {
    const mine = loops.filter((l) => l.space === space);
    const rows = Math.max(1, Math.ceil(mine.length / across));
    const h = HEAD + rows * cell.h + (rows - 1) * GAP + PAD;
    const column = columns ? i % (businesses.length <= FEW ? 2 : columns) : i;
    const at = moved[space] ?? { x: column * (w + GAP * 2), y: foot[column] ?? 0 };
    // Its turn in the column is kept even when it's been dragged elsewhere, so nothing below jumps up.
    foot[column] = (foot[column] ?? 0) + h + GAP * 2;
    areas.set(space, { x: at.x, y: at.y, w, h });
    // Back and forth, so a loop and the one it starts are beside each other and the line crosses nothing.
    mine.forEach((l, n) => {
      const row = Math.floor(n / across);
      const col = row % 2 ? across - 1 - (n % across) : n % across;
      cells.set(l.at, { x: at.x + PAD + col * (cell.w + GAP), y: at.y + HEAD + row * (cell.h + GAP), ...cell });
    });
  });
  return { areas, cells };
};

export const around = (rects: Rect[]): Rect => {
  if (!rects.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
};
export interface Room {
  w: number;
  h: number;
  top: number;
  foot: number;
}
// The view with a rectangle as large as fits, in the middle of what isn't covered.
export const fit = (r: Rect, room: Room, most = 2): View => {
  const h = Math.max(120, room.h - room.top - room.foot);
  const z = Math.min(most, (room.w - 24) / r.w, h / r.h);
  return { z, x: room.w / 2 - (r.x + r.w / 2) * z, y: room.top + h / 2 - (r.y + r.h / 2) * z };
};
export const onScreen = (r: Rect, v: View): Rect => ({ x: v.x + r.x * v.z, y: v.y + r.y * v.z, w: r.w * v.z, h: r.h * v.z });
export const seen = (r: Rect, room: { w: number; h: number }): boolean => r.x + r.w > 0 && r.y + r.h > 0 && r.x < room.w && r.y < room.h;

// Between two views: the zoom goes evenly and what's in the middle of the screen travels straight.
export const between = (a: View, b: View, t: number, room: { w: number; h: number }): View => {
  const z = a.z * Math.pow(b.z / a.z, t);
  const mid = { x: room.w / 2, y: room.h / 2 };
  const from = { x: (mid.x - a.x) / a.z, y: (mid.y - a.y) / a.z };
  const to = { x: (mid.x - b.x) / b.z, y: (mid.y - b.y) / b.z };
  // Paced by the zoom, so a long way out doesn't race across the screen.
  const s = Math.abs(1 / b.z - 1 / a.z) < 1e-9 ? t : (1 / z - 1 / a.z) / (1 / b.z - 1 / a.z);
  return { z, x: mid.x - (from.x + (to.x - from.x) * s) * z, y: mid.y - (from.y + (to.y - from.y) * s) * z };
};

// ---- the boxes inside a loop's cell

export const BOX_H = 130;
// A loop's name and counts stay their own size, so their strip has to hold them well zoomed out.
export const NAME = 160;
export interface Inside {
  // Flow coordinates to the cell's: x * s + dx.
  s: number;
  dx: number;
  dy: number;
  dir: Flow["dir"];
  at: Places;
}
// The same layout the canvas uses, shrunk to fit the cell, so going in moves nothing.
export const inside = (flow: Flow, text: string, cell: { w: number; h: number }): Inside => {
  const places = readPlaces(text);
  const dir: Flow["dir"] = cell.h > cell.w && !Object.keys(places).length ? "TD" : flow.dir;
  const at = layout(flow, {}, dir, places);
  const boxes = around(flow.boxes.map((b) => ({ x: at[b.id]?.x ?? 0, y: at[b.id]?.y ?? 0, w: b.kind === "if" ? 264 : WIDTH, h: BOX_H })));
  const room = { w: cell.w - 80, h: cell.h - NAME - 60 };
  const s = Math.min(1, room.w / boxes.w, room.h / boxes.h);
  return { s, dx: cell.w / 2 - (boxes.x + boxes.w / 2) * s, dy: NAME + room.h / 2 - (boxes.y + boxes.h / 2) * s, dir, at };
};
// Where the canvas's own view has to be for its boxes to land on these, and back.
export const canvasView = (v: View, cell: Rect, i: Inside): View => ({ z: i.s * v.z, x: v.x + (cell.x + i.dx) * v.z, y: v.y + (cell.y + i.dy) * v.z });
export const mapView = (canvas: View, cell: Rect, i: Inside): View => {
  const z = canvas.z / i.s;
  return { z, x: canvas.x - (cell.x + i.dx) * z, y: canvas.y - (cell.y + i.dy) * z };
};

// How much of a loop is drawn, by how wide it is on screen.
export type Detail = "mark" | "name" | "card" | "boxes";
// A tall one, as on a phone, has room for its boxes sooner.
export const detailOf = (wide: number, tall = 0): Detail => (wide < 64 ? "mark" : wide < 130 ? "name" : wide >= 380 || (wide >= 240 && tall > wide) ? "boxes" : "card");

// ---- where each person's dot goes

export interface Spot {
  person: string;
  x: number;
  y: number;
}
const STEP = 10;
// Dots for the people of one loop, on screen. What doesn't fit is a number, never a made-up dot.
export const spots = (people: { at: string; box: string }[], rect: Rect, i: Inside, z: number): { spots: Spot[]; more: { x: number; y: number; n: number }[] } => {
  const out: Spot[] = [];
  const more: { x: number; y: number; n: number }[] = [];
  const row = (ids: string[], x: number, y: number, wide: number, rows: number) => {
    const across = Math.max(1, Math.floor(wide / STEP));
    const room = across * rows;
    const shown = ids.length > room ? room - Math.min(room - 1, 4) : ids.length;
    for (let n = 0; n < shown; n++) out.push({ person: ids[n] ?? "", x: x + (n % across) * STEP + STEP / 2, y: y - Math.floor(n / across) * STEP });
    if (ids.length > shown) more.push({ x: x + (shown % across) * STEP + 2, y: y - Math.floor(shown / across) * STEP, n: ids.length - shown });
  };
  const detail = detailOf(rect.w, rect.h);
  if (detail === "mark" || !people.length) return { spots: out, more };
  if (detail !== "boxes") {
    const roomy = detail === "card";
    row(people.map((p) => p.at), rect.x + 10, rect.y + rect.h - (roomy ? 12 : 8), rect.w - 20, roomy && rect.h > 120 ? 2 : 1);
    return { spots: out, more };
  }
  const k = i.s * z;
  const by = new Map<string, string[]>();
  for (const p of people) by.set(p.box, [...(by.get(p.box) ?? []), p.at]);
  for (const [box, ids] of by) {
    const at = i.at[box];
    if (!at) continue;
    // Under its box, clear of its words.
    row(ids, rect.x + i.dx * z + at.x * k + 2, rect.y + i.dy * z + at.y * k + BOX_H * k + 8, WIDTH * k - 4, 1);
  }
  return { spots: out, more };
};
