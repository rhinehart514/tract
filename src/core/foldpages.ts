// GTM pages fold into frames on read (docs/adr/0024). An older file held several GTMs as pages, each
// with its own board, bet and offer, and one of them open. Now a product has one board, and a frame can
// set its own promise, price or offer for the copy inside it (docs/adr/0023), so a page is a frame:
//
// - The open page's board is the board. Its own offer lines, if it set any, become the product's: they're
//   what its board and copy read.
// - Every other page with something on it becomes a frame named after it, right of the board. Its cards
//   move inside it with their ids (a card whose id is taken gets the page's id after it), and comments
//   follow the cards they're on. The frame sets each line the page read differently from the product.
// - What a frame can't hold, a page's own groups of buyers and its bet, becomes a comment on the frame.
// - An empty page with nothing of its own goes.
//
// Pure: the file reader runs it, and the first save writes the one board.

import { CARD_SIZE, sizeOf, type Point } from "./cards.ts";
import { FRAME_VALUES, type ArchNode, type Architecture, type BoardFrame, type FrameValue } from "./types.ts";

export type Lines = Record<FrameValue, string>;

// A page as an older file holds it, its board already folded into the five primitives.
export interface OldPage {
  id: string;
  name: string;
  board?: Architecture;
  offer?: { promise?: string; price?: string; offer?: string; audiences?: string[] };
  bet?: { says: string; test?: { by: string; pass: string } };
}

export interface PagesIn {
  // The open page's board, and its id.
  board: Architecture;
  page: string;
  pages: OldPage[];
  // The product's own lines, and its groups of buyers by id (to name a page's own).
  lines: Lines;
  groups: { id: string; name: string }[];
}

export interface PagesOut {
  board: Architecture;
  lines: Lines;
}

const GAP = 160;
const PAD = 40;
const HEAD = 56;

const ownLines = (p: OldPage | undefined): Partial<Lines> =>
  Object.fromEntries(FRAME_VALUES.flatMap((k) => (p?.offer?.[k]?.trim() ? [[k, p.offer[k]?.trim() ?? ""]] : []))) as Partial<Lines>;

// Where a board's cards and frames reach: its right edge and its top.
const extent = (b: Architecture): { right: number; top: number } | null => {
  const boxes: [number, number, number][] = [...b.nodes.flatMap((n) => (n.at ? [[n.at[0], n.at[1], n.at[0] + sizeOf(n)[0]] as [number, number, number]] : [])), ...(b.frames ?? []).map((f) => [f.at[0], f.at[1], f.at[0] + f.size[0]] as [number, number, number])];
  if (!boxes.length) return null;
  return { right: Math.max(...boxes.map((x) => x[2])), top: Math.min(...boxes.map((x) => x[1])) };
};

export const foldPages = (i: PagesIn): PagesOut => {
  const open = i.pages.find((p) => p.id === i.page);
  // The open page's own lines are what its copy read: they become the product's.
  const lines: Lines = { ...i.lines, ...ownLines(open) };
  const nodes: ArchNode[] = [...i.board.nodes];
  const frames: BoardFrame[] = [...(i.board.frames ?? [])];
  const taken = new Set([...nodes.map((n) => n.id), ...frames.map((f) => f.id)]);
  const fresh = (id: string, page: string): string => {
    let out = taken.has(id) ? `${id}-${page}` : id;
    for (let n = 2; taken.has(out); n++) out = `${id}-${page}-${n}`;
    taken.add(out);
    return out;
  };
  const at = extent(i.board);
  let x = at ? at.right + GAP : 0;
  const top = at?.top ?? 0;

  for (const p of i.pages) {
    if (p.id === i.page) continue;
    const own = ownLines(p);
    // What this page read for each line: its own, else the product's as it was then.
    const values = Object.fromEntries(FRAME_VALUES.flatMap((k) => {
      const reads = own[k] ?? i.lines[k];
      return reads.trim() && reads !== lines[k] ? [[k, reads]] : [];
    })) as Partial<Lines>;
    const groups = (p.offer?.audiences ?? []).map((id) => i.groups.find((g) => g.id === id)?.name ?? id);
    const board = p.board ?? { nodes: [] };
    const said = [groups.length ? `Groups of buyers for “${p.name}”: ${groups.join(", ")}.` : "", p.bet?.says.trim() ? `The bet for “${p.name}”: ${p.bet.says.trim()}${p.bet.test?.pass ? `. Passes at ${p.bet.test.pass}${p.bet.test.by ? ` by ${p.bet.test.by}` : ""}.` : "."}` : ""].filter(Boolean);
    if (!board.nodes.length && !board.frames?.length && !Object.keys(values).length && !said.length) continue;

    // Ids first, so a comment follows the card it's on and a number the card it reads.
    const frameId = fresh(p.id, p.id);
    const ids = new Map<string, string>();
    for (const n of board.nodes) ids.set(n.id, fresh(n.id, p.id));
    for (const f of board.frames ?? []) ids.set(f.id, fresh(f.id, p.id));
    const to = (id: string) => ids.get(id) ?? id;

    // The page's cards keep their places relative to each other; unplaced ones go in a row below.
    const placed = board.nodes.filter((n) => n.at);
    const boxes = [...placed.map((n) => [n.at as Point, sizeOf(n)] as const), ...(board.frames ?? []).map((f) => [f.at, f.size] as const)];
    const minX = boxes.length ? Math.min(...boxes.map(([a]) => a[0])) : 0;
    const minY = boxes.length ? Math.min(...boxes.map(([a]) => a[1])) : 0;
    let maxX = boxes.length ? Math.max(...boxes.map(([a, s]) => a[0] + s[0])) : CARD_SIZE.note[0];
    let maxY = boxes.length ? Math.max(...boxes.map(([a, s]) => a[1] + s[1])) : 0;
    const dx = x + PAD - minX;
    const dy = top + HEAD - minY;
    const shift = (a: Point): Point => [a[0] + dx, a[1] + dy];
    let row = boxes.length ? maxY + PAD : minY;
    let rowX = minX;
    const nextSpot = (size: Point): Point => {
      const spot: Point = [rowX, row];
      rowX += size[0] + PAD / 2;
      maxX = Math.max(maxX, spot[0] + size[0]);
      maxY = Math.max(maxY, spot[1] + size[1]);
      return spot;
    };

    for (const n of board.nodes) {
      const { race: _race, ...rest } = n;
      void _race;
      const moved: ArchNode = { ...rest, id: to(n.id), at: shift(n.at ?? nextSpot(sizeOf(n))) };
      if (n.on) moved.on = to(n.on);
      if (n.source?.from === "reading") moved.source = { ...n.source, card: to(n.source.card) };
      nodes.push(moved);
    }
    if (said.length) {
      row = maxY + PAD;
      rowX = minX;
      for (const words of said) nodes.push({ id: fresh(`${p.id}-note`, p.id), kind: "note", label: words, on: frameId, at: shift(nextSpot(CARD_SIZE.note)) });
    }
    const frameValues = Object.keys(values).length ? { values } : {};
    // A frame inside the page reads the page's lines too, its own first.
    for (const f of board.frames ?? []) frames.push({ ...f, id: to(f.id), at: shift(f.at), ...(Object.keys(values).length || f.values ? { values: { ...values, ...f.values } } : {}) });
    const size: Point = [Math.max(maxX - minX, CARD_SIZE.note[0]) + PAD * 2, Math.max(maxY - minY, CARD_SIZE.note[1]) + HEAD + PAD];
    frames.push({ id: frameId, label: p.name, at: [x, top], size, ...frameValues });
    x += size[0] + GAP;
  }
  return { board: { nodes, ...(frames.length ? { frames } : {}) }, lines };
};
