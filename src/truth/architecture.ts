// The board in the .tract file: one board, no branches. Every write is a batch of ops against a
// revision (core/boardops.ts). Claude changes it directly, and every change Claude makes keeps the
// board as it was before in the undo history (Postgres, ./history.ts), so you can undo it. Cards a
// person wrote or edited are theirs: Claude never changes or removes them; it can only say what it
// would change in its answer.

import { anchorTo, layout, problems } from "../core/architecture.ts";
import { applyOps, diffOps, type Applied, type OpBatch, type OpResult } from "../core/boardops.ts";
import { subjectProblems } from "../core/subjects.ts";
import { NAMED_VALUE } from "../core/cards.ts";
import { type ArchNode, type Architecture, type BoardChange, type BoardFrame, type Subject } from "../core/types.ts";
import { GtmError, TruthError } from "../shared/errors.ts";
import { z } from "zod";
import { FRAMES } from "../core/distribution.ts";
import { ArchitectureSchema, CardSchema, folded, FrameSchema, NumberSourceSchema, readDoc, revOf, updateDoc, writeDoc, type Tract } from "./files.ts";
import type { BoardHistory, HistoryEntry } from "./history.ts";

export { ArchitectureSchema };
// How many of Claude's changes can be undone.
const KEEP = 20;

// Positions are filled in for blocks that have none, so every reader sees a placed board.
const placed = (arch: Architecture, where: string, base?: Architecture): Architecture => {
  const issues = problems(arch);
  if (issues.length) throw new TruthError(`${where}: ${issues[0]}`);
  return base ? anchorTo(base, arch) : layout(arch);
};

const check = (a: Architecture): void => {
  const issues = problems(a);
  if (issues.length) throw new GtmError(issues[0] ?? "Invalid board.", 422, "architecture_invalid");
};

const theirs = (n: ArchNode | undefined): boolean => n?.by === "claude";

// `file` is the product's .tract path.
export const readProduction = (file: string): Architecture => placed(readDoc(file).board as Architecture, "board");

// A person's edit. A card whose words they changed, or that they added, becomes theirs.
// With `base` (the board the edit was made on), only what the edit changed is written, onto
// the board as it is now: a window that hadn't seen Claude's latest change can't undo it.
// It goes through the same ops as every other write: the difference from `base` (or from the board now).
export const writeProduction = (file: string, edit: Architecture, base?: Architecture): void => {
  check(edit);
  const now = readProduction(file);
  const ops = diffOps(base ?? now, edit);
  if (!ops.length) return;
  const r = applyNow(file, { base: revOf(file), ops, by: "you", why: "" });
  if (!r.applied.ok) throw new GtmError(`${r.applied.gone.join(", ")} ${r.applied.gone.length === 1 ? "isn't" : "aren't"} on the board any more.`, 409, "card_gone");
};

// Claude's edit, given as the whole board it wants. Its own cards change freely; yours stay as
// they are. Returns what it changed and the cards of yours it left alone. The wanted board is
// turned into ops against the board as it is now (where its cards sit is the board's, not the
// agent's copy's), so nothing a person did meanwhile is lost.
export const applyByAgent = async (file: string, history: BoardHistory, next: Architecture, by: string, why: string, o: { run?: string; settled?: boolean } = {}): Promise<BoardChange> => {
  check(next);
  const d = readDoc(file);
  const subjects = d.subjects as Subject[];
  const bad = subjectProblems(next.nodes, subjects);
  if (bad.length) throw new GtmError(bad[0] ?? "A card references a subject that isn't there.", 422, "unknown_subject");
  const now = readProduction(file);
  const current = new Map(now.nodes.map((n) => [n.id, n]));
  // Where a card sits is the board's: an existing card keeps its place and pin; a new one without a
  // place goes to the right of the board (a comment just above what it's on).
  const nodes = next.nodes.map((w): ArchNode => {
    const n = current.get(w.id);
    const out: ArchNode = { ...w };
    delete out.pinned;
    if (n) {
      if (n.at) out.at = n.at;
      if (n.pinned) out.pinned = true;
    }
    return out;
  });
  const frames = next.frames ?? now.frames;
  const want = anchorTo(now, { nodes, ...(frames ? { frames } : {}) });
  const ops = diffOps(now, want);
  const r = applyNow(file, { base: revOf(file), ops, by, why, ...(o.run ? { run: o.run } : {}) }, { settled: o.settled });
  await record(history, r);
  return r.change;
};

export const listHistory = async (file: string, history: BoardHistory): Promise<BoardChange[]> => {
  const d = readDoc(file);
  return (await history.list(d.product, d.page)).map((h) => Object.fromEntries(Object.entries(h).filter(([k]) => k !== "board")) as unknown as BoardChange).reverse();
};

// Keep one of Claude's changes: it stays undoable, but no window marks its cards any more.
export const keepChange = async (file: string, history: BoardHistory, at: string): Promise<void> => {
  const d = readDoc(file);
  if (!(await history.settle(d.product, d.page, at))) throw new GtmError("That change is gone, so there's nothing to keep.", 404, "no_change");
};

// The cards and frames one change touched.
const touchedBy = (h: BoardChange): Set<string> => new Set([...h.added, ...h.changed, ...h.removed, ...(h.moved ?? []), ...(h.frames ?? []).map((f) => `frame:${f}`)]);

// Why undoing the change at `at` would take a later one's work with it, or null. `list` is oldest first;
// later changes whose time is in `also` are being undone with it (a run, newest first).
export const undoRefusal = (list: BoardChange[], at: string, also: Set<string>, name: (id: string) => string): string | null => {
  const i = list.findIndex((x) => x.at === at);
  const h = list[i];
  if (!h) return null;
  const mine = touchedBy(h);
  for (const later of list.slice(i + 1)) {
    if (also.has(later.at)) continue;
    const both = [...touchedBy(later)].filter((id) => mine.has(id));
    if (both.length) return `${later.by === "claude" ? "Claude" : later.by} changed ${both.map(name).join(", ")} again after this${later.why ? ` (“${later.why}”)` : ""}. Undo that change first.`;
  }
  return null;
};

// Undo one of Claude's changes, and only that one: each card it added goes, each card it changed or
// removed comes back as it was before it, each card it moved goes back, and each frame it touched is as
// it was. A card a person has written or edited since is theirs and stays; a card they placed by hand
// stays where they put it. When a later change touched the same card or frame, the undo is refused with
// a sentence naming it: undo that one first. Later history is never taken with it.
export const undoAgent = async (file: string, history: BoardHistory, at: string): Promise<Architecture> => {
  const d0 = readDoc(file);
  const list = await history.list(d0.product, d0.page);
  const i = list.findIndex((x) => x.at === at);
  const h = list[i];
  if (!h) throw new GtmError("That change can't be undone any more.", 404, "no_change");
  const name = (id: string): string => {
    const f = id.startsWith("frame:") ? [...(h.board.frames ?? []), ...(d0.board.frames ?? [])].find((x) => `frame:${x.id}` === id) : undefined;
    const n = [...h.board.nodes, ...(d0.board.nodes as ArchNode[])].find((x) => x.id === id);
    const words = (f?.label ?? n?.label ?? "").trim();
    return words ? `“${words.length > 60 ? `${words.slice(0, 59)}…` : words}”` : `“${id.replace(/^frame:/, "")}”`;
  };
  const refused = undoRefusal(list, at, new Set(), name);
  if (refused) throw new GtmError(refused, 409, "changed_since");
  const was = new Map(h.board.nodes.map((n) => [n.id, n]));
  updateDoc(file, (d) => {
    const now = new Map((d.board.nodes as ArchNode[]).map((n) => [n.id, n]));
    const out = new Map(now);
    for (const id of h.added) if (theirs(now.get(id))) out.delete(id);
    for (const id of [...h.changed, ...h.removed]) {
      const before = was.get(id);
      const n = now.get(id);
      if (!before || (n && !theirs(n))) continue;
      out.set(id, n?.pinned && n.at ? { ...before, at: n.at, pinned: true } : n?.at && !h.moved?.includes(id) ? { ...before, at: n.at } : before);
    }
    for (const id of h.moved ?? []) {
      const n = out.get(id);
      const before = was.get(id);
      if (!n || !before?.at || (n.pinned && !before.pinned)) continue;
      out.set(id, { ...n, at: before.at, ...(before.pinned ? { pinned: true } : {}) });
    }
    let frames = d.board.frames ? [...d.board.frames] : [];
    for (const f of h.frames ?? []) {
      const before = (h.board.frames ?? []).find((x) => x.id === f);
      frames = before ? (frames.some((x) => x.id === f) ? frames.map((x) => (x.id === f ? before : x)) : [...frames, before]) : frames.filter((x) => x.id !== f);
    }
    // In the order the board had them, the ones coming back after.
    const order = [...(d.board.nodes as ArchNode[]).map((n) => n.id), ...h.board.nodes.map((n) => n.id)];
    const nodes = [...new Set(order)].flatMap((id) => (out.has(id) ? [out.get(id) as ArchNode] : []));
    // A person's comment on a card the undo takes away goes on the frame it sits in or the nearest card.
    d.board = folded({ nodes, ...(frames.length ? { frames } : {}) });
  });
  await history.remove(d0.product, d0.page, at);
  return readProduction(file);
};

// ------------------------------------------------------------------ ops

// A batch applied to the file as it is now, read and written with nothing awaited in between, so
// two writers in one process can't interleave. `kept`: cards the caller already left alone.
type Applying = { applied: Applied; change: BoardChange; before: Architecture; product: string; page: string; rev: string };
const applyNow = (file: string, batch: OpBatch, o: { settled?: boolean; kept?: string[] } = {}): Applying => {
  const d = readDoc(file);
  const before = placed(d.board as Architecture, "board");
  const agent = batch.by !== "you";
  const applied = applyOps(before, undefined, batch);
  const base: BoardChange = { at: "", by: batch.by, why: batch.why, added: [], changed: [], removed: [], kept: o.kept ?? [] };
  const out = { before, product: d.product, page: d.page };
  if (!applied.ok) return { ...out, applied, change: base, rev: revOf(file) };
  const kept = [...new Set([...applied.kept, ...(o.kept ?? [])])];
  if (!applied.added.length && !applied.changed.length && !applied.removed.length && !applied.moved.length && !applied.frames) return { ...out, applied, change: { ...base, kept }, rev: revOf(file) };
  check(applied.board);
  const valid = ArchitectureSchema.safeParse(applied.board);
  if (!valid.success) throw new GtmError(`That change doesn't make a valid card: ${valid.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`, 422, "architecture_invalid");
  if (agent) {
    const touched = applied.board.nodes.filter((n) => applied.added.includes(n.id) || applied.changed.includes(n.id));
    const bad = subjectProblems(touched, d.subjects as Subject[]);
    if (bad.length) throw new GtmError(bad[0] ?? "A card references a subject that isn't there.", 422, "unknown_subject");
  }
  // Claude's draft of an empty board has nothing of yours to weigh it against: it's kept as it lands
  // (still undoable), so the first thing you see isn't a review of every card.
  // With the person's trust switch on, it's kept as it lands too.
  const first = before.nodes.length === 0;
  const frameIds = applied.frames ? changedFrames(before.frames ?? [], applied.board.frames ?? []) : [];
  const change: BoardChange = {
    ...base,
    at: new Date().toISOString(),
    added: applied.added,
    changed: applied.changed,
    removed: applied.removed,
    kept,
    ...(applied.moved.length ? { moved: applied.moved } : {}),
    ...(frameIds.length ? { frames: frameIds } : {}),
    ...(agent && (first || o.settled) ? { settled: true as const } : {}),
    ...(batch.run ? { run: batch.run } : {}),
  };
  d.board = applied.board;
  writeDoc(file, d);
  return { ...out, applied, change, rev: revOf(file) };
};

// The frames that differ between two boards: added, removed or changed.
const changedFrames = (a: BoardFrame[], b: BoardFrame[]): string[] => {
  const A = new Map(a.map((f) => [f.id, JSON.stringify(f)]));
  const B = new Map(b.map((f) => [f.id, JSON.stringify(f)]));
  return [...new Set([...A.keys(), ...B.keys()])].filter((id) => A.get(id) !== B.get(id));
};

// An agent's change goes into the undo history with the board as it was before it.
const record = async (history: BoardHistory, r: Applying): Promise<void> => {
  if (!r.change.at || r.change.by === "you") return;
  const entry: HistoryEntry = { ...r.change, board: r.before };
  await history.push(r.product, r.page, entry, KEEP);
};

// Apply a batch of ops to the open GTM's board. A person's batch makes the cards it changes theirs; an
// agent's can't change a person's cards or move a pinned one (reported as kept) and is one undoable
// change in its run, like applyByAgent's. A batch made on an older revision is replayed: the only
// refusal is a card that's gone.
export const applyOpsBy = async (file: string, history: BoardHistory, batch: OpBatch, o: { settled?: boolean } = {}): Promise<OpResult> => {
  const r = applyNow(file, batch, o);
  if (!r.applied.ok) return { ok: false, reason: "gone", cards: r.applied.gone, rev: r.rev };
  await record(history, r);
  return { ok: true, rev: r.rev, change: r.change, placed: r.applied.placed };
};

// A file from before the history moved to Postgres keeps it in `history` (and each closed GTM's in its
// page). On first read it moves to Postgres, oldest first, and leaves the file.
export const adoptHistory = async (file: string, history: BoardHistory): Promise<void> => {
  const d = readDoc(file);
  const old: [string, Tract["history"]][] = [...(d.history.length ? [[d.page, d.history] as [string, Tract["history"]]] : []), ...d.pages.flatMap((p) => (p.id !== d.page && p.history?.length ? [[p.id, p.history] as [string, Tract["history"]]] : []))];
  if (!old.length) return;
  for (const [page, entries] of old) {
    const there = await history.list(d.product, page);
    for (const e of entries) {
      if (there.some((x) => x.at === e.at && x.by === e.by)) continue;
      await history.push(d.product, page, { at: e.at, by: e.by, why: e.why, added: e.added, changed: e.changed, removed: e.removed, kept: e.kept, ...(e.lines?.length ? { lines: e.lines } : {}), ...(e.settled ? { settled: true as const } : {}), ...(e.run ? { run: e.run } : {}), board: e.board }, KEEP);
    }
  }
  updateDoc(file, (x) => {
    x.history = [];
    for (const p of x.pages) delete p.history;
  });
};

// ------------------------------------------------------------------ the batch as it arrives

const Pt = z.tuple([z.number().finite(), z.number().finite()]);
const CardId = z.string().min(1).max(120);
const FIELDS = ["kind", "label", "on", "act", "value", "copy", "frame", "claim", "source", "race"] as const;
const CardRefSchema = z.discriminatedUnion("to", [
  z.object({ to: z.literal("named"), value: z.string().regex(NAMED_VALUE) }),
  z.object({ to: z.literal("copy"), asset: CardId, frame: z.enum(FRAMES) }),
  z.object({ to: z.literal("fact"), claim: z.string().regex(/^[a-z0-9_.-]+$/i) }),
  z.object({ to: z.literal("number"), source: NumberSourceSchema }),
]);
const PlacementSchema = z.union([z.object({ at: Pt }), z.object({ near: CardId }), z.object({ into: z.string().min(1).max(120) }), z.object({ view: z.literal(true) })]);
export const BoardOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), card: CardSchema, place: PlacementSchema }),
  z.object({ op: z.literal("words"), card: CardId, label: z.string().max(2000) }),
  z.object({ op: z.literal("edit"), card: CardId, set: z.partialRecord(z.enum(FIELDS), z.unknown()).optional(), unset: z.array(z.enum(FIELDS)).optional() }),
  z.object({ op: z.literal("move"), card: CardId, at: Pt, pin: z.boolean() }),
  z.object({ op: z.literal("bind"), card: CardId, to: CardRefSchema }),
  z.object({ op: z.literal("remove"), card: CardId }),
  z.object({ op: z.literal("frame"), frame: z.union([z.object({ id: CardId, remove: z.literal(true) }), FrameSchema]) }),
]);
// What the app sends: the revision it read and its ops. It's always the person's ("you").
export const OpBatchSchema = z.object({ base: z.string().max(64), ops: z.array(BoardOpSchema).min(1).max(500), why: z.string().max(300).default("") });
