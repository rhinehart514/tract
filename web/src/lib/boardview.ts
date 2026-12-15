// How a board is looked at: the same cards in four layouts, and two modes. Only the view changes;
// the board in the .tract file stays as you placed it (docs/intent.md).
import type { ArchEdge, ArchNode, BoardFrame } from "@core/types.ts";

export const BOARD_LAYOUTS = ["map", "flow", "tree", "list"] as const;
export type BoardLayout = (typeof BOARD_LAYOUTS)[number];
export const LAYOUT_LABEL: Record<BoardLayout, string> = { map: "Map", flow: "Flow", tree: "Tree", list: "List" };
// Think quiets numbers and brings notes, ideas and Claude's comments forward; Run is the board at work.
export const BOARD_MODES = ["think", "run"] as const;
export type BoardMode = (typeof BOARD_MODES)[number];

// A branch shown as Today (its pipeline and the drafts waiting on your yes) or as its Board.
export const BRANCH_VIEWS = ["today", "board"] as const;
export type BranchView = (typeof BRANCH_VIEWS)[number];

export const readPref = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
};
export const writePref = (key: string, v: string): void => {
  try {
    localStorage.setItem(key, v);
  } catch {
    // Private windows: the choice just isn't remembered.
  }
};

const COL_W = 340;
const ROW_H = 132;
// Below a section's heading, its question and its band.
const TOP = 256;

// Flow: each section is a column, left to right, like a flowchart. Within a column, cards a link
// leads into sit level with the card that leads to them where they can, then the rest in board order.
// Claude's comments ride beside the card they're about.
export const flowLayout = (
  nodes: ArchNode[],
  edges: ArchEdge[],
  columnOf: (n: ArchNode) => number,
  columns: number,
  title: (col: number) => string,
): { at: Record<string, [number, number]>; frames: BoardFrame[] } => {
  const comments = nodes.filter((n) => n.kind === "note" && n.by === "claude" && n.on && nodes.some((m) => m.id === n.on));
  const placed = nodes.filter((n) => !comments.includes(n));
  const cols: ArchNode[][] = Array.from({ length: columns }, () => []);
  for (const n of [...placed].sort((a, b) => (a.at?.[1] ?? 0) - (b.at?.[1] ?? 0) || (a.at?.[0] ?? 0) - (b.at?.[0] ?? 0))) cols[Math.min(columns - 1, Math.max(0, columnOf(n)))]?.push(n);
  const row = new Map<string, number>();
  const at: Record<string, [number, number]> = {};
  cols.forEach((list, c) => {
    const taken = new Set<number>();
    // Level with what leads in from the column before, when that row is free.
    const wants = list.map((n) => {
      const from = edges.filter((e) => e.to === n.id).map((e) => row.get(e.from)).filter((r): r is number => r !== undefined);
      return { n, want: from.length ? Math.min(...from) : null };
    });
    for (const { n, want } of wants.filter((w) => w.want !== null)) {
      let r = want ?? 0;
      while (taken.has(r)) r++;
      taken.add(r);
      row.set(n.id, r);
    }
    let next = 0;
    for (const { n } of wants.filter((w) => w.want === null)) {
      while (taken.has(next)) next++;
      taken.add(next);
      row.set(n.id, next);
    }
    // Claude's comments sit right under the card they're about: what's below moves down a row.
    for (const n of comments.filter((m) => list.some((x) => x.id === m.on))) {
      const r = (row.get(n.on ?? "") ?? 0) + 1;
      for (const [id, v] of row) if (v >= r && (list.some((x) => x.id === id) || comments.some((x) => x.id === id && x.on && list.some((y) => y.id === x.on)))) row.set(id, v + 1);
      row.set(n.id, r);
    }
    for (const n of [...list, ...comments.filter((m) => list.some((x) => x.id === m.on))]) at[n.id] = [c * COL_W + 24, TOP + (row.get(n.id) ?? 0) * ROW_H];
  });
  const rows = Math.max(1, ...[...row.values()].map((r) => r + 1));
  const frames: BoardFrame[] = Array.from({ length: columns }, (_, c) => ({ id: `lane-${c}`, label: title(c), at: [c * COL_W, 24] as [number, number], size: [COL_W - 24, TOP - 24 + rows * ROW_H + 24] as [number, number] }));
  return { at, frames };
};

// Tree: why each thing exists. What nothing leads into sits at the top; each link goes one level
// down, by the shortest way (a loop back to the top doesn't push anything deeper). A wide level wraps.
// Work that serves nothing and nothing serves floats off to the right, so you can see it's loose.
export const treeLayout = (nodes: ArchNode[], edges: ArchEdge[]): { at: Record<string, [number, number]>; loose: string[] } => {
  const ids = new Set(nodes.map((n) => n.id));
  const comments = nodes.filter((n) => n.kind === "note" && n.by === "claude" && n.on && ids.has(n.on));
  const live = edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to && e.label !== "about");
  const linked = new Set(live.flatMap((e) => [e.from, e.to]));
  const loose = nodes.filter((n) => !linked.has(n.id) && !comments.includes(n)).map((n) => n.id);
  const depth = new Map<string, number>();
  const walk = (starts: string[]) => {
    const queue = starts.filter((id) => !depth.has(id));
    for (const id of queue) depth.set(id, 0);
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i] ?? "";
      for (const e of live)
        if (e.from === id && !depth.has(e.to)) {
          depth.set(e.to, (depth.get(id) ?? 0) + 1);
          queue.push(e.to);
        }
    }
  };
  walk(nodes.filter((n) => linked.has(n.id) && !live.some((e) => e.to === n.id)).map((n) => n.id));
  // A loop with no way in: start it at its first card.
  for (const n of nodes) if (linked.has(n.id) && !depth.has(n.id)) walk([n.id]);
  const levels = new Map<number, string[]>();
  for (const n of nodes) if (depth.has(n.id)) levels.set(depth.get(n.id) ?? 0, [...(levels.get(depth.get(n.id) ?? 0) ?? []), n.id]);
  const PER_ROW = 6;
  const W = 300;
  const at: Record<string, [number, number]> = {};
  let y = 64;
  for (const d of [...levels.keys()].sort((a, b) => a - b)) {
    const list = levels.get(d) ?? [];
    list.forEach((id, i) => (at[id] = [24 + (i % PER_ROW) * W, y + Math.floor(i / PER_ROW) * 120]));
    y += Math.ceil(list.length / PER_ROW) * 120 + 90;
  }
  const x0 = 24 + PER_ROW * W + 120;
  loose.forEach((id, i) => (at[id] = [x0 + (i % 2) * W, 64 + Math.floor(i / 2) * 120]));
  for (const n of comments) {
    const t = at[n.on ?? ""];
    if (t) at[n.id] = [t[0] + 40, t[1] + 64];
  }
  return { at, loose };
};

// Single-letter shortcuts (Y, S, X on Today; V, H, N, C on the board; J, K at home) can be turned off
// in Settings, so a stray key or speech input never opens a post or dismisses someone (WCAG 2.1.4).
export const SINGLE_KEYS = "tract:single-keys";
export const singleKeysOn = (): boolean => readPref(SINGLE_KEYS, ["on", "off"] as const, "on") === "on";
// A single printable key with no modifier: what the setting turns off.
export const isSingleKey = (e: KeyboardEvent): boolean => e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey;
