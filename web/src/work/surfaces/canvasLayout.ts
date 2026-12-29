// Where each card of the canvas goes. Every card has a slot in one calm tree whether or not somebody
// put it somewhere, so dragging one never makes its neighbours close the gap. Pure.

export const WIDE = 232;
export const TALL = 40;
const ALONG = 56;
const BETWEEN = 12;
// More leaves than this under one card go into columns, so sixty ideas aren't one long ladder.
const LADDER = 10;

export interface Node {
  id: string;
  h: number;
  // What it grew from, or is for.
  parent?: string | undefined;
}
export type Place = Record<string, [number, number]>;
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// The tree with nobody's placing taken into account, parents before their children.
const slots = (nodes: Node[]): { at: Map<string, [number, number]>; order: Node[]; parent: Map<string, string> } => {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parent = new Map<string, string>();
  for (const n of nodes) {
    if (!n.parent || !byId.has(n.parent)) continue;
    // A ring of "grew from" has no top: the link that would close it is left out of the tree.
    let up: string | undefined = n.parent;
    while (up && up !== n.id) up = parent.get(up);
    if (!up) parent.set(n.id, n.parent);
  }
  const kids = new Map<string, Node[]>();
  for (const n of nodes) {
    const p = parent.get(n.id);
    if (p) kids.set(p, [...(kids.get(p) ?? []), n]);
  }
  const at = new Map<string, [number, number]>();
  const order: Node[] = [];
  const lay = (n: Node, x: number, y: number): number => {
    order.push(n);
    const mine = kids.get(n.id) ?? [];
    const branches = mine.filter((k) => kids.has(k.id));
    const leaves = mine.filter((k) => !kids.has(k.id));
    let cursor = y;
    for (const b of branches) cursor += lay(b, x + WIDE + ALONG, cursor) + BETWEEN;
    const across = Math.max(1, Math.ceil(leaves.length / LADDER));
    for (let i = 0; i < leaves.length; i += across) {
      const row = leaves.slice(i, i + across);
      row.forEach((leaf, c) => {
        order.push(leaf);
        at.set(leaf.id, [x + WIDE + ALONG + c * (WIDE + BETWEEN), cursor]);
      });
      cursor += Math.max(...row.map((r) => r.h)) + BETWEEN;
    }
    const total = Math.max(n.h, cursor - y - BETWEEN);
    at.set(n.id, [x, y + Math.round((total - n.h) / 2)]);
    return total;
  };
  const roots = nodes.filter((n) => !parent.has(n.id));
  let y = 0;
  for (const r of roots) if (kids.has(r.id)) y += lay(r, 0, y) + BETWEEN * 3;
  // What's joined to nothing sits in a block underneath, as near square as it goes.
  const lone = roots.filter((r) => !kids.has(r.id));
  const across = Math.max(1, Math.min(6, Math.ceil(Math.sqrt(lone.length / 3))));
  for (let i = 0; i < lone.length; i += across) {
    const row = lone.slice(i, i + across);
    row.forEach((n, c) => {
      order.push(n);
      at.set(n.id, [c * (WIDE + BETWEEN), y]);
    });
    y += Math.max(...row.map((r) => r.h)) + BETWEEN;
  }
  return { at, order, parent };
};

const CELL = 256;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// What was placed stays exactly there. The rest keeps its slot, moved with whatever it grew from, and
// steps down past anything already standing there.
export const arrangeCanvas = (nodes: Node[], place: Place): Place => {
  const { at, order, parent } = slots(nodes);
  const out: Place = {};
  const grid = new Map<string, Rect[]>();
  const cells = (r: Rect): string[] => {
    const keys: string[] = [];
    for (let i = Math.floor(r.x / CELL); i <= Math.floor((r.x + r.w) / CELL); i++) for (let j = Math.floor(r.y / CELL); j <= Math.floor((r.y + r.h) / CELL); j++) keys.push(`${i},${j}`);
    return keys;
  };
  const take = (r: Rect) => {
    for (const k of cells(r)) {
      const c = grid.get(k);
      if (c) c.push(r);
      else grid.set(k, [r]);
    }
  };
  const inTheWay = (r: Rect): Rect | undefined => {
    for (const k of cells(r)) {
      const hit = grid.get(k)?.find((o) => overlaps(r, o));
      if (hit) return hit;
    }
    return undefined;
  };
  for (const n of order) {
    const put = Object.hasOwn(place, n.id) ? place[n.id] : undefined;
    if (!put) continue;
    out[n.id] = put;
    take({ x: put[0], y: put[1], w: WIDE, h: n.h });
  }
  for (const n of order) {
    if (out[n.id]) continue;
    const slot = at.get(n.id) ?? [0, 0];
    const p = parent.get(n.id);
    const [from, was] = [p ? out[p] : undefined, p ? at.get(p) : undefined];
    const r: Rect = { x: from && was ? from[0] + slot[0] - was[0] : slot[0], y: from && was ? from[1] + slot[1] - was[1] : slot[1], w: WIDE, h: n.h };
    for (let hit = inTheWay(r); hit; hit = inTheWay(r)) r.y = hit.y + hit.h + BETWEEN;
    out[n.id] = [r.x, r.y];
    take(r);
  }
  return out;
};

export const bounds = (rects: Rect[]): Rect => {
  if (!rects.length) return { x: 0, y: 0, w: 0, h: 0 };
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rects) [x0, y0, x1, y1] = [Math.min(x0, r.x), Math.min(y0, r.y), Math.max(x1, r.x + r.w), Math.max(y1, r.y + r.h)];
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

// Centred, no bigger than life. Too big to read at `least`, it starts at its top left corner.
export const fitView = (rects: Rect[], room: { w: number; h: number }, least: number): { x: number; y: number; z: number } => {
  const b = bounds(rects);
  if (!b.w) return { x: room.w / 2, y: room.h / 2, z: 1 };
  const pad = 24;
  const z = Math.min(1, Math.max(least, Math.min((room.w - pad * 2) / b.w, (room.h - pad * 2) / b.h)));
  return {
    x: b.w * z > room.w - pad * 2 ? pad - b.x * z : room.w / 2 - (b.x + b.w / 2) * z,
    y: b.h * z > room.h - pad * 2 ? pad - b.y * z : room.h / 2 - (b.y + b.h / 2) * z,
    z,
  };
};
