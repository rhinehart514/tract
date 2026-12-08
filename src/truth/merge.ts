// git's merge driver for .tract files: `tract merge %O %A %B` (installed by tract init, src/truth/start.ts).
// Two branches that both changed the go-to-market merge by id, three ways, and the file always comes
// out as valid YAML with no conflict markers:
//   - cards, links and frames: what either side added is kept; what one side took away goes, unless the
//     other side changed it meanwhile;
//   - layout: the other side's position, unless only this side moved the card;
//   - a true clash on what a card says or points at (a comment's words, a number's name, a card's value,
//     copy, frame, fact or source) keeps this side's, and the other side's arrives as a comment on the
//     card ("On `pricing-test` this said ...", "... this was drawn as “listing”") for the person to decide;
//   - a true clash on a frame's own values or name keeps this side's, with the other side's as a comment
//     on the frame ("On `pricing-test` this frame's {price} was “$39”");
//   - each side is read in today's shape first (an older file's board folds, core/fold.ts), so a branch
//     made before the fold merges against one made after it card by card, not old words against new;
//   - every other field merges three ways per key, and this side wins a true clash.
// A conflict becomes something on the board to decide, not a broken file.

import { readDoc, readRaw, writeMerged } from "./files.ts";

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

// A board's cards with their `at` (and a person's pin) moved into its layout block, as a file read in
// today's shape, or an older file, has them.
type Side = { board: Obj; layout: Obj };
const sideOf = (board: unknown, layout: unknown): Side => {
  const b = isObj(board) ? structuredClone(board) : {};
  const l: Obj = isObj(layout) ? { ...layout } : {};
  if (Array.isArray(b.nodes))
    b.nodes = b.nodes.filter(isObj).map((n) => {
      const { at, pinned, ...rest } = n;
      if (Array.isArray(at) && typeof n.id === "string" && !(n.id in l)) l[n.id] = pinned === true ? [at[0], at[1], "you"] : at;
      return rest;
    });
  return { board: b, layout: l };
};

const nodesOf = (b: Obj): Obj[] => (withIds(b.nodes) ? b.nodes : []);
const text = (n: Obj | undefined, k: "label" | "notes"): string => (typeof n?.[k] === "string" ? (n[k] as string) : "");
// Both sides changed it from the base, to different things.
const clash = (b: unknown, o: unknown, t: unknown): boolean => !same(o, t) && !same(b, o) && !same(b, t);

// What a card points at (core/cards.ts), and how the comment on a clash says the other side's pointer.
const POINTERS = ["value", "copy", "frame", "claim", "source"] as const;
type Pointer = (typeof POINTERS)[number];
const sourceWords = (v: unknown): string => {
  if (!isObj(v)) return String(v ?? "nothing");
  if (v.from === "results") return `results of ${String(v.asset)}${typeof v.kind === "string" ? ` (${v.kind})` : ""}`;
  if (v.from === "reading") return `readings of ${String(v.card)}${typeof v.label === "string" ? ` (${v.label})` : ""}`;
  if (v.from === "bet") return "the bet's count";
  return JSON.stringify(v);
};
const pointerWords = (k: Pointer, v: unknown): string => {
  if (v === undefined || v === null || v === "") return `had no ${k}`;
  if (k === "value") return `showed “{${String(v)}}”`;
  if (k === "copy") return `showed the copy “${String(v)}”`;
  if (k === "frame") return `was drawn as “${String(v)}”`;
  if (k === "claim") return `showed the fact “${String(v)}”`;
  return `counted “${sourceWords(v)}”`;
};

// One board three ways, with its layout. `other`: the other side's name, for the note on a clash.
const mergeBoard = (base: Side, ours: Side, theirs: Side, other: string): Side => {
  // Each clash: what it's on (a card or a frame) and what the other side had, in words.
  const clashes: { on: string; says: string }[] = [];
  const nodes = mergeById(nodesOf(base.board), nodesOf(ours.board), nodesOf(theirs.board), (b, o, t) => {
    const words = (["label", "notes"] as const).filter((k) => clash(text(b, k), text(o, k), text(t, k)));
    const said = words.map((k) => text(t, k)).filter(Boolean).join(" / ");
    const pointers = POINTERS.filter((k) => clash(b?.[k], o[k], t[k]));
    const parts = [...(said ? [`said “${said}”`] : []), ...pointers.map((k) => pointerWords(k, t[k]))];
    if (parts.length) clashes.push({ on: o.id as string, says: `On ${other} this ${parts.join("; ")}` });
    const keep = new Set<string>([...words, ...pointers]);
    return mergeObj(b ?? {}, o, t, (k, bv, ov, tv) => (keep.has(k) ? ov : merge3(bv, ov, tv)));
  });
  const frames = withIds(ours.board.frames) && withIds(theirs.board.frames)
    ? mergeById(withIds(base.board.frames) ? base.board.frames : [], ours.board.frames, theirs.board.frames, (b, o, t) => {
        const bv = isObj(b?.values) ? b.values : {};
        const ov = isObj(o.values) ? o.values : {};
        const tv = isObj(t.values) ? t.values : {};
        const values = [...new Set([...Object.keys(ov), ...Object.keys(tv)])].filter((k) => tv[k] !== undefined && clash(bv[k], ov[k], tv[k]));
        const named = clash(b?.label, o.label, t.label);
        const parts = [...(named ? [`this frame was called “${String(t.label)}”`] : []), ...values.map((k) => `this frame's {${k}} was “${String(tv[k])}”`)];
        if (parts.length) clashes.push({ on: o.id as string, says: `On ${other} ${parts.join("; ")}` });
        return mergeObj(b ?? {}, o, t, (k, fb, fo, ft) => {
          if (k === "label" && named) return fo;
          if (k === "values" && isObj(fo) && isObj(ft)) return mergeObj(isObj(fb) ? fb : {}, fo, ft, (vk, vb, vo, vt) => (values.includes(vk) ? vo : merge3(vb, vo, vt)));
          return merge3(fb, fo, ft);
        });
      })
    : undefined;
  const taken = new Set([...nodes.map((n) => n.id as string), ...(frames ?? []).map((f) => f.id as string)]);
  const notes: Obj[] = clashes.map(({ on, says }) => {
    let id = `${on}-on-other`.slice(0, 60);
    for (let i = 2; taken.has(id); i++) id = `${on.slice(0, 48)}-on-other-${i}`;
    taken.add(id);
    return { id, kind: "note", label: says, on };
  });
  const ids = new Set([...nodes, ...notes].map((n) => n.id as string));
  const board: Obj = mergeObj(base.board, ours.board, theirs.board, (k, bv, ov, tv) => {
    if (k === "nodes") return [...nodes, ...notes];
    if (k === "frames" && frames) return frames;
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
  // A comment from a clash sits just right of its card, or inside its frame's top right corner.
  const frameAt = (id: string): unknown => {
    const f = (frames ?? []).find((x) => x.id === id);
    return f && Array.isArray(f.at) && Array.isArray(f.size) ? [Number(f.at[0]) + Math.max(0, Number(f.size[0]) - 300), Number(f.at[1]) + 40] : undefined;
  };
  for (const n of notes) {
    const card = layout[String(n.on)];
    if (Array.isArray(card) && typeof card[0] === "number" && typeof card[1] === "number") layout[n.id as string] = [card[0] + 300, card[1]];
    else if (frameAt(String(n.on))) layout[n.id as string] = frameAt(String(n.on));
  }
  return { board, layout };
};

// Three parsed files to one. Each GTM (page) merges its own board the same way.
export const mergeDocs = (base: Obj, ours: Obj, theirs: Obj, other = "the other branch"): Obj => {
  const page = (d: Obj, id: string): Obj | undefined => (Array.isArray(d.pages) ? d.pages.filter(isObj).find((p) => p.id === id) : undefined);
  // A board and its layout block, merged; the layout is set after, since a side read in today's shape
  // keeps positions on its cards and has no layout block of its own.
  const withBoard = (out: Obj, m: Side | null): Obj => {
    if (!m) return out;
    const { layout: _l, ...rest } = out;
    void _l;
    return { ...rest, board: m.board, ...(Object.keys(m.layout).length ? { layout: m.layout } : {}) };
  };
  const main = mergeBoard(sideOf(base.board, base.layout), sideOf(ours.board, ours.layout), sideOf(theirs.board, theirs.layout), other);
  const merged = mergeObj(base, ours, theirs, (k, bv, ov, tv) => {
    if (k === "pages" && withIds(ov) && withIds(tv))
      return mergeById(withIds(bv) ? bv : [], ov, tv, (b, o, t) => {
        const id = o.id as string;
        const has = [b, o, t].some((p) => p && "board" in p);
        const m = has ? mergeBoard(sideOf(page(base, id)?.board, page(base, id)?.layout), sideOf(o.board, o.layout), sideOf(t.board, t.layout), other) : null;
        return withBoard(mergeObj(b ?? {}, o, t, (pk, pb, po, pt) => (pk === "board" || pk === "layout" ? undefined : merge3(pb, po, pt))), m);
      });
    return k === "board" || k === "layout" ? undefined : merge3(bv, ov, tv);
  });
  return withBoard(merged, main);
};

// What git calls the other side: `git merge <branch>` names it in GITHEAD_<sha>.
export const otherName = (env: NodeJS.ProcessEnv = process.env): string => {
  const named = Object.entries(env).find(([k, v]) => k.startsWith("GITHEAD_") && v && v !== "HEAD")?.[1];
  return named ? `\`${named}\`` : "the other branch";
};

// `tract merge <base> <ours> <theirs>`: the result goes in `ours`, as git expects. False when no side
// could be read at all (git then reports the conflict as usual).
// A side as the reader brings it forward (every board folded into today's shape), or null when it isn't
// a .tract file this Tract can read.
const forward = (path: string): Obj | null => {
  try {
    return structuredClone(readDoc(path)) as unknown as Obj;
  } catch {
    return null;
  }
};

export const mergeFiles = (basePath: string, oursPath: string, theirsPath: string, other = otherName()): boolean => {
  // Both sides read as .tract files: merge them in today's shape. The base may be missing (git passes an
  // empty file when the two sides added it separately) or not read as one, and then counts as it is.
  const [o, t] = [forward(oursPath), forward(theirsPath)];
  if (o && t) {
    writeMerged(oursPath, mergeDocs(forward(basePath) ?? readRaw(basePath) ?? {}, o, t, other));
    return true;
  }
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
