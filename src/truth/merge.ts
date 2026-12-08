// git's merge driver for .tract files: `tract merge %O %A %B` (installed by tract init, src/truth/start.ts).
// Two branches that both changed the go-to-market merge by id, three ways, and the file always comes
// out as valid YAML with no conflict markers:
//   - cards, links and frames: what either side added is kept; what one side took away goes, unless the
//     other side changed it meanwhile;
//   - layout: the other side's position, unless only this side moved the card;
//   - a card reworded on both sides keeps this side's words, and the other side's arrive as a note
//     pinned to it ("On pricing-test this said ...") for the person to decide;
//   - every other field merges three ways per key, and this side wins a true clash.
// A conflict becomes something on the board to decide, not a broken file.

import { readRaw, writeMerged } from "./files.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a) ?? null) === JSON.stringify(canon(b) ?? null);
const withIds = (v: unknown): v is Obj[] => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === "string");

// One value, three ways: a side that didn't change it takes the other's; a true clash keeps ours.
const merge3 = (base: unknown, ours: unknown, theirs: unknown): unknown => {
  if (same(ours, theirs)) return ours;
  if (same(base, ours)) return theirs;
  if (same(base, theirs)) return ours;
  if (isObj(ours) && isObj(theirs) && (base === undefined || isObj(base))) return mergeObj(base ?? {}, ours, theirs);
  if (withIds(ours) && withIds(theirs) && (base === undefined || withIds(base))) return mergeById(base ?? [], ours, theirs, merge3);
  return ours;
};

const mergeObj = (base: Obj, ours: Obj, theirs: Obj, field: (k: string, b: unknown, o: unknown, t: unknown) => unknown = (_k, b, o, t) => merge3(b, o, t)): Obj => {
  const keys = [...Object.keys(ours), ...Object.keys(theirs).filter((k) => !(k in ours))];
  const out: Obj = {};
  for (const k of keys) {
    const v = field(k, base[k], ours[k], theirs[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
};

// A list of things with ids: ours in its order, then what only theirs added. One side's deletion
// holds unless the other side changed the thing since.
const mergeById = <T extends Obj>(base: T[], ours: T[], theirs: T[], item: (b: T | undefined, o: T, t: T) => unknown): T[] => {
  const b = new Map(base.map((x) => [x.id as string, x]));
  const t = new Map(theirs.map((x) => [x.id as string, x]));
  const o = new Map(ours.map((x) => [x.id as string, x]));
  const out: T[] = [];
  for (const x of ours) {
    const id = x.id as string;
    const tx = t.get(id);
    const bx = b.get(id);
    if (tx) out.push(item(bx, x, tx) as T);
    else if (!bx || !same(bx, x)) out.push(x);
  }
  for (const x of theirs) {
    const id = x.id as string;
    if (o.has(id)) continue;
    const bx = b.get(id);
    if (!bx || !same(bx, x)) out.push(x);
  }
  return out;
};

const edgeKey = (e: Obj): string => `${String(e.from)}->${String(e.to)}`;
const keyed = (list: unknown): Obj[] => (Array.isArray(list) ? list.filter(isObj).map((e) => ({ ...e, id: edgeKey(e) })) : []);
const unkeyed = (list: Obj[]): Obj[] => list.map((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== "id")));

// A board's cards with their `at` moved into its layout block, as an older file may still have them.
type Side = { board: Obj; layout: Obj };
const sideOf = (board: unknown, layout: unknown): Side => {
  const b = isObj(board) ? structuredClone(board) : {};
  const l: Obj = isObj(layout) ? { ...layout } : {};
  if (Array.isArray(b.nodes))
    b.nodes = b.nodes.filter(isObj).map((n) => {
      const { at, ...rest } = n;
      if (Array.isArray(at) && typeof n.id === "string" && !(n.id in l)) l[n.id] = at;
      return rest;
    });
  return { board: b, layout: l };
};

const nodesOf = (b: Obj): Obj[] => (withIds(b.nodes) ? b.nodes : []);
const text = (n: Obj | undefined, k: "label" | "notes"): string => (typeof n?.[k] === "string" ? (n[k] as string) : "");

// One board three ways, with its layout. `other`: the other side's name, for the note on a clash.
const mergeBoard = (base: Side, ours: Side, theirs: Side, other: string): Side => {
  const clashes: { card: Obj; said: string }[] = [];
  const nodes = mergeById(nodesOf(base.board), nodesOf(ours.board), nodesOf(theirs.board), (b, o, t) => {
    const words = (["label", "notes"] as const).filter((k) => text(o, k) !== text(t, k) && text(b, k) !== text(o, k) && text(b, k) !== text(t, k));
    if (words.length) clashes.push({ card: o, said: words.map((k) => text(t, k)).filter(Boolean).join(" / ") });
    return mergeObj(b ?? {}, o, t, (k, bv, ov, tv) => ((k === "label" || k === "notes") && words.includes(k) ? ov : merge3(bv, ov, tv)));
  });
  const taken = new Set(nodes.map((n) => n.id as string));
  const notes: Obj[] = clashes.map(({ card, said }) => {
    let id = `${String(card.id)}-on-other`.slice(0, 60);
    for (let i = 2; taken.has(id); i++) id = `${String(card.id)}-on-other-${i}`;
    taken.add(id);
    return { id, kind: "note", label: `On ${other} this said “${said}”`, status: "idea", on: card.id };
  });
  const edges = unkeyed(mergeById(keyed(base.board.edges), keyed(ours.board.edges), keyed(theirs.board.edges), (b, o, t) => merge3(b, o, t)));
  const ids = new Set([...nodes, ...notes].map((n) => n.id as string));
  const board: Obj = mergeObj(base.board, ours.board, theirs.board, (k, bv, ov, tv) => {
    if (k === "nodes") return [...nodes, ...notes];
    if (k === "edges") return edges.filter((e) => ids.has(String(e.from)) && ids.has(String(e.to)));
    return merge3(bv, ov, tv);
  });
  // Where each card sits: theirs, unless only ours moved it.
  const layout: Obj = {};
  for (const id of [...ids].sort()) {
    const b = base.layout[id];
    const o = ours.layout[id];
    const t = theirs.layout[id];
    const at = o !== undefined && !same(o, b) && same(t, b) ? o : (t ?? o);
    if (at !== undefined) layout[id] = at;
  }
  // A note from a clash sits just right of its card.
  for (const n of notes) {
    const at = layout[String(n.on)];
    if (Array.isArray(at) && typeof at[0] === "number" && typeof at[1] === "number") layout[n.id as string] = [at[0] + 300, at[1]];
  }
  return { board, layout };
};

// Three parsed files to one. Each GTM (page) merges its own board the same way.
export const mergeDocs = (base: Obj, ours: Obj, theirs: Obj, other = "the other branch"): Obj => {
  const page = (d: Obj, id: string): Obj | undefined => (Array.isArray(d.pages) ? d.pages.filter(isObj).find((p) => p.id === id) : undefined);
  const main = mergeBoard(sideOf(base.board, base.layout), sideOf(ours.board, ours.layout), sideOf(theirs.board, theirs.layout), other);
  return mergeObj(base, ours, theirs, (k, bv, ov, tv) => {
    if (k === "board") return main.board;
    if (k === "layout") return Object.keys(main.layout).length ? main.layout : undefined;
    if (k === "pages" && withIds(ov) && withIds(tv))
      return mergeById(withIds(bv) ? bv : [], ov, tv, (b, o, t) => {
        const id = o.id as string;
        const has = [b, o, t].some((p) => p && "board" in p);
        const m = has ? mergeBoard(sideOf(page(base, id)?.board, page(base, id)?.layout), sideOf(o.board, o.layout), sideOf(t.board, t.layout), other) : null;
        return mergeObj(b ?? {}, o, t, (pk, pb, po, pt) => {
          if (m && pk === "board") return m.board;
          if (m && pk === "layout") return Object.keys(m.layout).length ? m.layout : undefined;
          return merge3(pb, po, pt);
        });
      });
    return merge3(bv, ov, tv);
  });
};

// What git calls the other side: `git merge <branch>` names it in GITHEAD_<sha>.
export const otherName = (env: NodeJS.ProcessEnv = process.env): string => {
  const named = Object.entries(env).find(([k, v]) => k.startsWith("GITHEAD_") && v && v !== "HEAD")?.[1];
  return named ? `\`${named}\`` : "the other branch";
};

// `tract merge <base> <ours> <theirs>`: the result goes in `ours`, as git expects. False when no side
// could be read at all (git then reports the conflict as usual).
export const mergeFiles = (basePath: string, oursPath: string, theirsPath: string, other = otherName()): boolean => {
  const [base, ours, theirs] = [readRaw(basePath), readRaw(oursPath), readRaw(theirsPath)];
  if (ours && theirs) {
    writeMerged(oursPath, mergeDocs(base ?? {}, ours, theirs, other));
    return true;
  }
  // One side isn't a .tract file git can read: the side that is stands.
  const only = ours ?? theirs ?? base;
  if (!only) return false;
  writeMerged(oursPath, only);
  return true;
};
