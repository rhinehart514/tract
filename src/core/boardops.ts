// Writes to the board as operations against a revision (docs/explorations/visual-canvas.md, section 1).
// Every writer (the app, an agent's tool, propose_architecture's whole board turned into a diff) sends
// a batch of ops that each name their card by id, so applying a batch to a newer file than the one it
// was made on is a replay, not a merge. The only refusal is a card that no longer exists. Pure: the
// server applies it to the file, the app diffs its edits into it.

import { sizeOf, type CardRef, type Point } from "./cards.ts";
import { LINE_KINDS, type ArchEdge, type ArchNode, type Architecture, type BoardChange, type BoardFrame } from "./types.ts";

// The sha256 of the .tract file's bytes, first 16 hex.
export type Rev = string;

// What a card says: everything stored on it except its id, where it sits, who wrote it and its pin.
export type CardFields = Omit<ArchNode, "id" | "at" | "by" | "pinned">;
// A card as it lands: who wrote it comes from the batch, where it sits from its placement.
export type NewCard = Omit<ArchNode, "at" | "by" | "pinned">;

export type Placement =
  | { at: Point } // there (an agent's lands just below when a card is in the way)
  | { near: string } // just right of a card, lower when taken
  | { into: string } // inside a frame, by id or label
  | { view: true }; // open space to the right of the board

export type BoardOp =
  | { op: "add"; card: NewCard; place: Placement }
  | { op: "words"; card: string; label?: string; notes?: string }
  // Any other field of a card's content: its status, surface, url, pointer, area. `unset` clears fields.
  | { op: "edit"; card: string; set?: Partial<CardFields>; unset?: (keyof CardFields)[] }
  | { op: "move"; card: string; at: Point; pin: boolean }
  | { op: "bind"; card: string; to: CardRef }
  | { op: "link"; from: string; to: string; label?: string; says?: string }
  | { op: "unlink"; from: string; to: string }
  | { op: "remove"; card: string }
  | { op: "frame"; frame: BoardFrame | { id: string; remove: true } };

export interface OpBatch {
  base: Rev;
  ops: BoardOp[];
  // "you" for a person; otherwise the agent's name.
  by: "you" | string;
  why: string;
  run?: string;
}

export type OpResult =
  | { ok: true; rev: Rev; change: BoardChange; placed: Record<string, Point> }
  | { ok: false; reason: "gone"; cards: string[]; rev: Rev }; // only when a target was deleted

// ------------------------------------------------------------------ layout
// Positions as the file keeps them: one line per card, `you` when a person put it there.
export type LayoutEntry = [number, number] | [number, number, "you"];
export type BoardLayout = Record<string, LayoutEntry>;

const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The layout block of a board whose cards carry their positions, sorted by id.
export const layoutOf = (board: Pick<Architecture, "nodes">): BoardLayout =>
  Object.fromEntries(
    [...board.nodes]
      .sort(byId)
      .flatMap((n) => (n.at ? [[n.id, (n.pinned ? [Math.round(n.at[0]), Math.round(n.at[1]), "you"] : [Math.round(n.at[0]), Math.round(n.at[1])]) as LayoutEntry] as const] : [])),
  );

// Each card takes its position (and pin) from the layout block; a card it doesn't name keeps its own.
export const withLayout = <A extends Pick<Architecture, "nodes">>(board: A, layout: BoardLayout | undefined): A => {
  if (!layout) return board;
  return {
    ...board,
    nodes: board.nodes.map((n) => {
      const l = layout[n.id];
      if (!l) return n;
      const out: ArchNode = { ...n, at: [l[0], l[1]] };
      if (l[2] === "you") out.pinned = true;
      else delete out.pinned;
      return out;
    }),
  };
};

export const pinnedOf = (board: Pick<Architecture, "nodes">): string[] => board.nodes.filter((n) => n.pinned).map((n) => n.id);

// ------------------------------------------------------------------ placement
const GAP = 24;
type Rect = { x: number; y: number; w: number; h: number };
const rectOf = (n: ArchNode): Rect | null => {
  if (!n.at) return null;
  const [w, h] = sizeOf(n);
  return { x: n.at[0], y: n.at[1], w, h };
};
const hits = (a: Rect, b: Rect): boolean => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

// Down from a spot until it touches none of `around`.
const clearDown = (at: Point, size: Point, around: Rect[]): Point => {
  let y = at[1];
  for (let i = 0; i < 400; i++) {
    const me = { x: at[0], y, w: size[0], h: size[1] };
    const hit = around.find((r) => hits(me, r));
    if (!hit) break;
    y = hit.y + hit.h + GAP;
  }
  return [Math.round(at[0]), Math.round(y)];
};

// Where a new card goes. Every card on the board is in the way, at its real size.
export const placeCard = (board: Architecture, card: Pick<ArchNode, "kind" | "frame">, place: Placement, o: { agent: boolean } = { agent: false }): Point => {
  const size = sizeOf(card);
  const all = board.nodes.flatMap((n) => rectOf(n) ?? []);
  if ("at" in place) {
    // A person puts a card where they click. An agent's lands there or just below, clear of every card
    // (what the person placed by hand, and what the agent placed a moment ago).
    if (!o.agent) return [Math.round(place.at[0]), Math.round(place.at[1])];
    return clearDown(place.at, size, all);
  }
  if ("near" in place) {
    const n = board.nodes.find((x) => x.id === place.near);
    const r = n ? rectOf(n) : null;
    if (r) return clearDown([r.x + r.w + GAP * 2, r.y], size, all);
  }
  if ("into" in place) {
    const want = place.into.trim().toLowerCase();
    const f = (board.frames ?? []).find((x) => x.id === place.into || x.label.trim().toLowerCase() === want);
    if (f) {
      // Left to right, then down, inside the frame; below what's there when it's full.
      const pad = GAP * 2;
      for (let y = f.at[1] + pad; y + size[1] <= f.at[1] + f.size[1]; y += GAP * 2)
        for (let x = f.at[0] + pad / 2; x + size[0] <= f.at[0] + f.size[0]; x += GAP * 2) {
          const me = { x, y, w: size[0], h: size[1] };
          if (!all.some((r) => hits(me, r))) return [Math.round(x), Math.round(y)];
        }
      return clearDown([f.at[0] + pad / 2, f.at[1] + pad], size, all);
    }
  }
  // Open space to the right of everything, level with the top.
  const xs = [...all.map((r) => r.x + r.w), ...(board.frames ?? []).map((f) => f.at[0] + f.size[0])];
  const ys = [...all.map((r) => r.y), ...(board.frames ?? []).map((f) => f.at[1])];
  if (!xs.length) return [0, 0];
  return clearDown([Math.max(...xs) + GAP * 4, Math.min(...ys)], size, all);
};

// ------------------------------------------------------------------ apply
const edgeKey = (e: { from: string; to: string }): string => `${e.from}->${e.to}`;
// What a card says, keys in order, without where it sits, who wrote it or its pin.
const said = (n: ArchNode): string =>
  JSON.stringify(
    Object.entries(n)
      .filter(([k, v]) => k !== "at" && k !== "by" && k !== "pinned" && v !== undefined && v !== "")
      .sort(([a], [b]) => a.localeCompare(b)),
  );
const POINTERS = ["value", "copy", "frame", "claim", "source"] as const;

export type Applied =
  | {
      ok: true;
      board: Architecture;
      layout: BoardLayout;
      added: string[];
      changed: string[];
      removed: string[];
      // Cards the batch couldn't change: a person's card an agent tried to change, or a pinned one it tried to move.
      kept: string[];
      lines: string[];
      moved: string[];
      // The frames changed.
      frames: boolean;
      // Where each added card landed, by the id it got (an id that was taken gets a free one).
      placed: Record<string, Point>;
    }
  | { ok: false; gone: string[] };

const freeId = (taken: Set<string>, id: string): string => {
  if (!taken.has(id)) return id;
  for (let i = 2; ; i++) if (!taken.has(`${id}-${i}`)) return `${id}-${i}`;
};

// Apply a batch to the board as it is now. `layout` is the file's layout block; positions in it win
// over a card's own. Nothing is applied when a card an op names is gone.
export const applyOps = (board: Architecture, layout: BoardLayout | undefined, batch: OpBatch): Applied => {
  const agent = batch.by !== "you";
  const start = withLayout(structuredClone(board), layout);
  const nodes = new Map(start.nodes.map((n) => [n.id, n]));
  const order = start.nodes.map((n) => n.id);
  const edges = new Map(start.edges.map((e) => [edgeKey(e), e]));
  let frames = start.frames ? [...start.frames] : undefined;
  const was = new Map(start.nodes.map((n) => [n.id, { said: said(n), at: n.at ? `${n.at[0]},${n.at[1]}` : "", by: n.by }]));
  const gone = new Set<string>();
  const kept = new Set<string>();
  const lines = new Set<string>();
  const added: string[] = [];
  const removed = new Set<string>();
  const placed: Record<string, Point> = {};
  let framesChanged = false;
  // An added card whose id was taken gets a free one; later ops in the batch follow it.
  const renamed = new Map<string, string>();
  const idOf = (id: string): string => renamed.get(id) ?? id;
  // A person's card is one an agent didn't write.
  const yours = (n: ArchNode): boolean => n.by !== "claude";
  const target = (id: string): ArchNode | null => {
    const n = nodes.get(idOf(id));
    if (!n) gone.add(id);
    return n ?? null;
  };
  // An agent may change only its own cards.
  const mayChange = (n: ArchNode): boolean => {
    if (agent && yours(n)) {
      kept.add(n.id);
      return false;
    }
    return true;
  };
  const touch = (n: ArchNode, next: ArchNode): void => {
    nodes.set(n.id, said(next) !== said(n) ? { ...next, by: agent ? "claude" : "you" } : next);
  };

  for (const op of batch.ops) {
    switch (op.op) {
      case "add": {
        const id = freeId(new Set(nodes.keys()), op.card.id);
        if (id !== op.card.id) renamed.set(op.card.id, id);
        const at = placeCard({ nodes: [...nodes.values()], edges: [], ...(frames ? { frames } : {}) }, op.card, op.place, { agent });
        const n: ArchNode = { ...structuredClone(op.card), id, at, by: agent ? "claude" : "you" };
        nodes.set(id, n);
        order.push(id);
        added.push(id);
        placed[id] = at;
        break;
      }
      case "words": {
        const n = target(op.card);
        if (!n || !mayChange(n)) break;
        const next = { ...n };
        if (op.label !== undefined) next.label = op.label;
        if (op.notes !== undefined) {
          if (op.notes.trim()) next.notes = op.notes;
          else delete next.notes;
        }
        touch(n, next);
        break;
      }
      case "edit": {
        const n = target(op.card);
        if (!n || !mayChange(n)) break;
        const unset = new Set<string>(op.unset ?? []);
        const next = Object.fromEntries(Object.entries({ ...n, ...structuredClone(op.set ?? {}) }).filter(([k]) => !unset.has(k))) as unknown as ArchNode;
        touch(n, next);
        break;
      }
      case "bind": {
        const n = target(op.card);
        if (!n || !mayChange(n)) break;
        const next = Object.fromEntries(Object.entries({ ...n, kind: op.to.to }).filter(([k]) => !(POINTERS as readonly string[]).includes(k))) as unknown as ArchNode;
        if (op.to.to === "named") next.value = op.to.value;
        else if (op.to.to === "copy") Object.assign(next, { copy: op.to.asset, frame: op.to.frame });
        else if (op.to.to === "fact") next.claim = op.to.claim;
        else next.source = structuredClone(op.to.source);
        touch(n, next);
        break;
      }
      case "move": {
        const n = target(op.card);
        if (!n) break;
        // What a person put somewhere stays there: an agent can't move a pinned card.
        if (agent && n.pinned) {
          kept.add(n.id);
          break;
        }
        const next: ArchNode = { ...n, at: [Math.round(op.at[0]), Math.round(op.at[1])] };
        if (op.pin && !agent) next.pinned = true;
        nodes.set(n.id, next);
        break;
      }
      case "remove": {
        const n = nodes.get(idOf(op.card));
        // Already gone: what the op wanted is so.
        if (!n || !mayChange(n)) break;
        nodes.delete(n.id);
        removed.add(n.id);
        for (const [k, e] of edges) if (e.from === n.id || e.to === n.id) edges.delete(k);
        break;
      }
      case "link": {
        const from = target(op.from);
        const to = target(op.to);
        if (!from || !to) break;
        const e: ArchEdge = { from: from.id, to: to.id, ...(op.label ? { label: op.label } : {}), ...(op.says ? { says: op.says } : {}) };
        const k = edgeKey(e);
        const had = edges.get(k);
        // An agent rewrites only a line that means something (backs, because, conflicts, opening); a
        // plain link (finds, tries, pays) keeps its own words.
        if (agent && had && !(LINE_KINDS as readonly string[]).includes(had.label ?? "")) break;
        if (had && JSON.stringify(had) === JSON.stringify(e)) break;
        edges.set(k, e);
        lines.add(k);
        break;
      }
      case "unlink": {
        const k = edgeKey({ from: idOf(op.from), to: idOf(op.to) });
        const e = edges.get(k);
        if (!e) break;
        // An agent can't take away a link that ends on a person's card.
        const ends = [nodes.get(e.from), nodes.get(e.to)].filter((n): n is ArchNode => Boolean(n));
        const mine = ends.find((n) => yours(n));
        if (agent && mine) {
          kept.add(mine.id);
          break;
        }
        edges.delete(k);
        lines.delete(k);
        break;
      }
      case "frame": {
        const f = op.frame;
        const list = frames ?? [];
        if ("remove" in f) {
          if (!list.some((x) => x.id === f.id)) break;
          frames = list.filter((x) => x.id !== f.id);
        } else {
          const i = list.findIndex((x) => x.id === f.id);
          if (i >= 0 && JSON.stringify(list[i]) === JSON.stringify(f)) break;
          frames = i >= 0 ? list.map((x, j) => (j === i ? structuredClone(f) : x)) : [...list, structuredClone(f)];
        }
        framesChanged = true;
        break;
      }
    }
  }
  if (gone.size) return { ok: false, gone: [...gone] };

  const out = order.flatMap((id) => nodes.get(id) ?? []);
  const changed: string[] = [];
  const moved: string[] = [];
  for (const n of out) {
    const w = was.get(n.id);
    if (!w || added.includes(n.id)) continue;
    if (w.said !== said(n)) changed.push(n.id);
    if (w.at !== (n.at ? `${n.at[0]},${n.at[1]}` : "")) moved.push(n.id);
  }
  // A link whose card went goes with it.
  const ids = new Set(out.map((n) => n.id));
  const keptEdges = [...edges.values()].filter((e) => ids.has(e.from) && ids.has(e.to));
  const next: Architecture = { nodes: out, edges: keptEdges, ...(frames?.length ? { frames } : {}) };
  return {
    ok: true,
    board: next,
    layout: layoutOf(next),
    added,
    changed,
    removed: [...removed],
    kept: [...kept],
    lines: [...lines].filter((k) => keptEdges.some((e) => edgeKey(e) === k)),
    moved,
    frames: framesChanged,
    placed,
  };
};

// ------------------------------------------------------------------ diff
// The ops that turn one board into another: what the app sends for an edit it made on `from`, and
// what propose_architecture's whole board becomes on the server.
export const diffOps = (from: Architecture, to: Architecture): BoardOp[] => {
  const ops: BoardOp[] = [];
  const before = new Map(from.nodes.map((n) => [n.id, n]));
  const after = new Map(to.nodes.map((n) => [n.id, n]));
  for (const n of from.nodes) if (!after.has(n.id)) ops.push({ op: "remove", card: n.id });
  for (const n of to.nodes) {
    const was = before.get(n.id);
    if (!was) {
      const card: NewCard = { ...n };
      delete (card as ArchNode).at;
      delete (card as ArchNode).by;
      delete (card as ArchNode).pinned;
      ops.push({ op: "add", card, place: n.at ? { at: n.at } : { view: true } });
      if (n.pinned && n.at) ops.push({ op: "move", card: n.id, at: n.at, pin: true });
      continue;
    }
    if (said(was) !== said(n)) {
      const keys = new Set([...Object.keys(was), ...Object.keys(n)].filter((k) => !["id", "at", "by", "pinned"].includes(k))) as Set<keyof CardFields>;
      const set: Partial<CardFields> = {};
      const unset: (keyof CardFields)[] = [];
      for (const k of keys) {
        const a = was[k];
        const b = n[k];
        if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue;
        if (b === undefined || b === "") {
          if (a !== undefined && a !== "") unset.push(k);
        } else (set as Record<string, unknown>)[k] = structuredClone(b);
      }
      const words = Object.keys(set).every((k) => k === "label" || k === "notes") && unset.every((k) => k === "notes");
      if (words) ops.push({ op: "words", card: n.id, ...("label" in set ? { label: set.label } : {}), ...("notes" in set ? { notes: set.notes } : unset.includes("notes") ? { notes: "" } : {}) });
      else ops.push({ op: "edit", card: n.id, ...(Object.keys(set).length ? { set } : {}), ...(unset.length ? { unset } : {}) });
    }
    const moved = n.at && (!was.at || was.at[0] !== n.at[0] || was.at[1] !== n.at[1]);
    if (n.at && (moved || (n.pinned && !was.pinned))) ops.push({ op: "move", card: n.id, at: n.at, pin: Boolean(n.pinned) });
  }
  const fromE = new Map(from.edges.map((e) => [edgeKey(e), e]));
  const toE = new Map(to.edges.map((e) => [edgeKey(e), e]));
  for (const [k, e] of fromE) if (!toE.has(k)) ops.push({ op: "unlink", from: e.from, to: e.to });
  for (const [k, e] of toE) if (JSON.stringify(fromE.get(k)) !== JSON.stringify(e)) ops.push({ op: "link", from: e.from, to: e.to, ...(e.label ? { label: e.label } : {}), ...(e.says ? { says: e.says } : {}) });
  const fromF = new Map((from.frames ?? []).map((f) => [f.id, f]));
  const toF = new Map((to.frames ?? []).map((f) => [f.id, f]));
  for (const id of fromF.keys()) if (!toF.has(id)) ops.push({ op: "frame", frame: { id, remove: true } });
  for (const [id, f] of toF) if (JSON.stringify(fromF.get(id)) !== JSON.stringify(f)) ops.push({ op: "frame", frame: f });
  return ops;
};
