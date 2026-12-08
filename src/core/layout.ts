// Tidy (docs/adr/0023): each frame's cards packed into rows inside it, by their real size (sizeOf), and
// the cards outside every frame packed the same way to the right of the frames. A card a person placed
// by hand (pinned) stays where it is and the rest pack around it. A comment sits right after what it's
// on. A frame grows taller when its cards need the room; it never shrinks or moves. A race (core/race.ts)
// is one block: its arms stay where the fork put them, side by side, its comments sit under the arms, its
// frame grows to wrap them, and no other card is packed into it. Pure: board in, positions and frames out.

import { frameOf, sizeOf, type Point } from "./cards.ts";
import { hullOf, RACE_PAD, RACE_TOP } from "./race.ts";
import type { ArchNode, Architecture, BoardFrame } from "./types.ts";

export interface TidyOptions {
  // Room between cards, and inside a frame around them.
  gap: number;
  pad: number;
  // Room at a frame's top for its name.
  head: number;
  // How wide the cards outside every frame run before a new row starts.
  looseWidth: number;
}
const DEFAULTS: TidyOptions = { gap: 28, pad: 32, head: 40, looseWidth: 1400 };

export interface Tidied {
  at: Record<string, Point>;
  frames: BoardFrame[];
}

type Box = { x: number; y: number; w: number; h: number };
const frameBox = (f: BoardFrame): Box => ({ x: f.at[0], y: f.at[1], w: f.size[0], h: f.size[1] });
const hits = (a: Box, b: Box, gap: number): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

// Rows from left to right inside [x0, x0 + width), clear of what's fixed; returns each card's place
// and the bottom of the last row.
const pack = (cards: ArchNode[], x0: number, y0: number, width: number, fixed: Box[], o: TidyOptions): { at: Record<string, Point>; bottom: number } => {
  const at: Record<string, Point> = {};
  let x = x0;
  let y = y0;
  let rowH = 0;
  let bottom = y0;
  for (const n of cards) {
    const [w, h] = sizeOf(n);
    for (let i = 0; i < 400; i++) {
      if (x > x0 && x + w > x0 + width) {
        x = x0;
        y += rowH + o.gap;
        rowH = 0;
      }
      const me: Box = { x, y, w, h };
      const hit = fixed.find((f) => hits(me, f, o.gap));
      if (!hit) break;
      x = hit.x + hit.w + o.gap;
    }
    at[n.id] = [Math.round(x), Math.round(y)];
    fixed.push({ x, y, w, h });
    x += w + o.gap;
    rowH = Math.max(rowH, h);
    bottom = Math.max(bottom, y + h);
  }
  return { at, bottom };
};

// Cards in reading order, each comment right after what it's on.
const ordered = (cards: ArchNode[]): ArchNode[] => {
  const ids = new Set(cards.map((n) => n.id));
  const byOn = new Map<string, ArchNode[]>();
  for (const n of cards) if (n.kind === "note" && n.on && ids.has(n.on)) byOn.set(n.on, [...(byOn.get(n.on) ?? []), n]);
  const out: ArchNode[] = [];
  const put = (n: ArchNode): void => {
    out.push(n);
    for (const c of byOn.get(n.id) ?? []) put(c);
  };
  const top = cards.filter((n) => !(n.kind === "note" && n.on && ids.has(n.on))).sort((a, b) => (a.at?.[1] ?? 0) - (b.at?.[1] ?? 0) || (a.at?.[0] ?? 0) - (b.at?.[0] ?? 0));
  for (const n of top) put(n);
  return out;
};

export const tidy = (board: Architecture, pinned: ReadonlySet<string> = new Set(), options: Partial<TidyOptions> = {}): Tidied => {
  const o = { ...DEFAULTS, ...options };
  const frames = (board.frames ?? []).map((f) => ({ ...f, at: [...f.at] as Point, size: [...f.size] as Point }));
  const byId = new Map(board.nodes.map((n) => [n.id, n]));
  // Race frames: the frames some card races in. Only their own cards and comments go in them.
  const races = new Set(board.nodes.flatMap((n) => (n.race && frames.some((f) => f.id === n.race?.race) ? [n.race.race] : [])));
  const plain = frames.filter((f) => !races.has(f.id));
  // The frame each card belongs to: a comment follows what it's on, a race's card its race, every other
  // card the plain frame its corner is in.
  const home = (n: ArchNode, seen = new Set<string>()): string | null => {
    if (n.race && races.has(n.race.race)) return n.race.race;
    if (n.kind === "note" && n.on && !seen.has(n.id)) {
      if (frames.some((f) => f.id === n.on)) return n.on;
      const target = byId.get(n.on);
      if (target) return home(target, seen.add(n.id));
    }
    return n.at ? (frameOf({ frames: plain }, n.at)?.id ?? null) : null;
  };
  const fixed: Box[] = board.nodes.filter((n) => pinned.has(n.id) && n.at).map((n) => {
    const [w, h] = sizeOf(n);
    const p = n.at as Point;
    return { x: p[0], y: p[1], w, h };
  });
  const at: Record<string, Point> = {};
  // Each race first, as one block: its arms stay put, its comments go under them, and its frame grows to
  // wrap them all. Then the whole race frame is fixed, so nothing else is packed into it.
  const raced = new Set<string>();
  for (const f of frames.filter((x) => races.has(x.id))) {
    const arms = board.nodes.filter((n) => n.race?.race === f.id && n.at);
    const notes = ordered(board.nodes.filter((n) => !n.race && !pinned.has(n.id) && home(n) === f.id));
    for (const n of [...arms, ...notes]) raced.add(n.id);
    const [x, y, w, h] = hullOf(arms);
    const below = notes.length ? pack(notes, x, y + h + o.gap, Math.max(w, ...notes.map((n) => sizeOf(n)[0])), [...fixed, ...arms.map((n) => ({ x: (n.at as Point)[0], y: (n.at as Point)[1], w: sizeOf(n)[0], h: sizeOf(n)[1] }))], o) : null;
    if (below) Object.assign(at, below.at);
    const right = Math.max(x + w, ...notes.map((n) => (below?.at[n.id]?.[0] ?? 0) + sizeOf(n)[0]));
    const bottom = below ? below.bottom : y + h;
    const x0 = Math.min(f.at[0], Math.round(x - RACE_PAD));
    const y0 = Math.min(f.at[1], Math.round(y - RACE_TOP));
    f.size = [Math.max(f.at[0] + f.size[0], Math.round(right + RACE_PAD)) - x0, Math.max(f.at[1] + f.size[1], Math.round(bottom + RACE_PAD)) - y0];
    f.at = [x0, y0];
    fixed.push(frameBox(f));
  }
  const moving = board.nodes.filter((n) => !pinned.has(n.id) && !raced.has(n.id));
  // Inside each plain frame, smallest first, so a frame inside another keeps its own cards.
  for (const f of [...plain].sort((a, b) => a.size[0] * a.size[1] - b.size[0] * b.size[1])) {
    const mine = ordered(moving.filter((n) => home(n) === f.id));
    if (!mine.length) continue;
    const width = Math.max(f.size[0] - o.pad * 2, ...mine.map((n) => sizeOf(n)[0]));
    const r = pack(mine, f.at[0] + o.pad, f.at[1] + o.head, width, fixed, o);
    Object.assign(at, r.at);
    f.size = [Math.max(f.size[0], width + o.pad * 2), Math.max(f.size[1], r.bottom + o.pad - f.at[1])];
  }
  // Outside every frame: to the right of the frames, level with the top.
  const loose = ordered(moving.filter((n) => home(n) === null));
  if (loose.length) {
    const right = frames.length ? Math.max(...frames.map((f) => f.at[0] + f.size[0])) + o.gap * 2 : 0;
    const top = frames.length ? Math.min(...frames.map((f) => f.at[1])) : 0;
    Object.assign(at, pack(loose, right, top, o.looseWidth, [...fixed, ...frames.map(frameBox)], o).at);
  }
  return { at, frames };
};

// A board's first look (a file with no frames yet): every card goes in the frame it belongs in, by what it
// points at, so the board reads as the go-to-market at a glance instead of a pile. The promise leads, then
// who buys, then the rest; a comment goes where what it's on goes. With a promise in the file and no card
// for it, a promise card is added first in its frame. Frames sit side by side; tidy then packs each one.
// `kindOf` is a subject's kind (audience, rival...), from the file. Pure.
export interface FirstLayout extends Tidied {
  // A card to add (the promise), already placed in its frame.
  added: ArchNode[];
}
const GROUPS: { id: string; label: string }[] = [
  { id: "promise", label: "What we promise" },
  { id: "buyers", label: "Who buys" },
  { id: "around", label: "Alternatives and partners" },
  { id: "facts", label: "What's true" },
  { id: "copy", label: "What we say" },
  { id: "numbers", label: "What we count" },
];
export const firstLayout = (board: Architecture, kindOf: (subject: string) => string | undefined, o: { promise: boolean } = { promise: false }): FirstLayout => {
  const byId = new Map(board.nodes.map((n) => [n.id, n]));
  const groupOf = (n: ArchNode, seen = new Set<string>()): string => {
    if (n.kind === "note" && n.on && !seen.has(n.id)) {
      const t = byId.get(n.on);
      if (t) return groupOf(t, seen.add(n.id));
    }
    if (n.kind === "named") {
      const v = n.value ?? "";
      if (v === "promise" || v === "price" || v === "offer") return "promise";
      if (v.startsWith("fact:")) return "facts";
      if (v.startsWith("subject:")) return kindOf(v.slice(8)) === "audience" ? "buyers" : "around";
      return "promise";
    }
    if (n.kind === "fact") return "facts";
    if (n.kind === "copy") return "copy";
    if (n.kind === "number") return "numbers";
    return "around";
  };
  const hasPromise = board.nodes.some((n) => n.kind === "named" && n.value === "promise");
  const added: ArchNode[] = o.promise && !hasPromise ? [{ id: board.nodes.some((n) => n.id === "promise") ? "the-promise" : "promise", kind: "named", label: "", value: "promise" }] : [];
  const nodes = [...added, ...board.nodes];
  const groups = GROUPS.map((g) => ({ ...g, cards: nodes.filter((n) => groupOf(n) === g.id) })).filter((g) => g.cards.length);
  // Each frame as wide as about three cards a row (fewer when it holds fewer), side by side.
  const gap = 80;
  // A frame's id never collides with a card's.
  const taken = new Set(nodes.map((n) => n.id));
  let x = 0;
  const frames: BoardFrame[] = [];
  const placed: ArchNode[] = [];
  for (const g of groups) {
    const widest = Math.max(...g.cards.map((n) => sizeOf(n)[0]));
    const across = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(g.cards.length))));
    const w = Math.max(320, Math.round(across * widest + (across - 1) * DEFAULTS.gap + DEFAULTS.pad * 2));
    frames.push({ id: taken.has(g.id) ? `${g.id}-frame` : g.id, label: g.label, at: [x, 0], size: [w, 160] });
    // Every card starts at its frame's corner, unpinned; tidy packs them by their real size.
    for (const n of g.cards) {
      const card: ArchNode = { ...n, at: [x + DEFAULTS.pad, DEFAULTS.head] };
      delete card.pinned;
      placed.push(card);
    }
    x += w + gap;
  }
  const t = tidy({ ...board, frames, nodes: placed });
  return { at: t.at, frames: t.frames, added: added.map((n) => ({ ...n, at: t.at[n.id] })) };
};
