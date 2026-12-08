// The board in the .tract file: one board, no branches. Every write is a batch of ops against a
// revision (core/boardops.ts). Claude changes it directly, and every change Claude makes keeps the
// board as it was before in the undo history (Postgres, ./history.ts), so you can undo it. Cards a
// person wrote or edited are theirs: Claude never changes or removes them; it can only say what it
// would change in its answer.

import { anchorTo, layout, problems } from "../core/architecture.ts";
import { applyOps, diffOps, type Applied, type OpBatch, type OpResult } from "../core/boardops.ts";
import { cardText, findSubject, subjectProblems } from "../core/subjects.ts";
import { type ArchNode, type Architecture, type BoardChange, type Subject } from "../core/types.ts";
import { GtmError, TruthError } from "../shared/errors.ts";
import { z } from "zod";
import { FRAMES } from "../core/distribution.ts";
import { BoardSchema, NumberSourceSchema, readDoc, revOf, updateDoc, writeDoc, type Tract } from "./files.ts";
import type { BoardHistory, HistoryEntry } from "./history.ts";

export const ArchitectureSchema = BoardSchema;
// How many of Claude's changes can be undone.
const KEEP = 20;

// Positions are filled in for blocks that have none, so every reader sees a placed board.
const placed = (arch: Architecture, where: string, base?: Architecture): Architecture => {
  const issues = problems(arch);
  if (issues.length) throw new TruthError(`${where}: ${issues[0]}`);
  return base ? anchorTo(base, arch) : layout(arch);
};

const clean = (a: Architecture): Tract["board"] =>
  ({
    ...(a.frames?.length ? { frames: a.frames } : {}),
    nodes: a.nodes.map((n) => Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined && v !== ""))),
    edges: a.edges,
  }) as Tract["board"];

const check = (a: Architecture): void => {
  const issues = problems(a);
  if (issues.length) throw new GtmError(issues[0] ?? "Invalid board.", 422, "architecture_invalid");
};

const theirs = (n: ArchNode | undefined): boolean => n?.by === "claude";

// A card that references a subject shows the subject's words when it doesn't bring its own (an agent
// can send just the reference).
const shown = (n: ArchNode, subjects: Subject[]): ArchNode => {
  const s = n.subject ? findSubject(subjects, n.subject) : null;
  if (!s) return n;
  const t = cardText(s);
  return { ...n, subject: s.id, label: n.label?.trim() ? n.label : t.label, ...(n.label?.trim() ? {} : { notes: t.notes, url: t.url }) };
};
const sameText = (a: ArchNode, b: ArchNode): boolean => a.label === b.label && (a.notes ?? "") === (b.notes ?? "") && (a.url ?? "") === (b.url ?? "");
// Subjects a person's card shows: Claude can't rename those, since that would change the person's card.
const yoursShow = (nodes: ArchNode[]): Set<string> => new Set(nodes.flatMap((n) => (!theirs(n) && n.subject ? [n.subject] : [])));
const edgeKey = (e: { from: string; to: string }) => `${e.from}->${e.to}`;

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
  const mine = yoursShow(now.nodes);
  const wanted = new Map(
    next.nodes.map((sent) => {
      const n = current.get(sent.id);
      // A card sent back without its reference keeps the one it has.
      const raw = !sent.subject && n?.subject && n.kind === sent.kind ? { ...sent, subject: n.subject } : sent;
      const w = shown(raw, subjects);
      // Renaming a subject a person's card shows would change their card: Claude's card keeps the subject's words.
      return [w.id, n && theirs(n) && w.subject && mine.has(w.subject) && w.subject === n.subject && !sameText(w, n) ? { ...w, label: n.label, notes: n.notes, url: n.url } : w];
    }),
  );
  const held = new Set(
    [...wanted.values()].flatMap((w) => {
      const sent = next.nodes.find((x) => x.id === w.id);
      return sent && !sameText(shown({ ...sent, subject: w.subject }, subjects), w) && theirs(current.get(w.id)) ? [w.id] : [];
    }),
  );
  // Where a card sits is the board's: an existing card keeps its place and pin; a new one without a
  // place goes to the foot of its kind's column.
  const nodes = [...wanted.values()].map((w): ArchNode => {
    const n = current.get(w.id);
    const out: ArchNode = { ...w };
    delete out.pinned;
    if (n) {
      if (n.at) out.at = n.at;
      if (n.pinned) out.pinned = true;
    }
    return out;
  });
  const ids = new Set([...nodes.map((n) => n.id), ...now.nodes.map((n) => n.id)]);
  // Links Claude drew, plus every link that's there now: Claude never takes a link away.
  const edges = new Map(now.edges.map((e) => [edgeKey(e), e]));
  for (const e of next.edges) if (ids.has(e.from) && ids.has(e.to)) edges.set(edgeKey(e), e);
  const frames = next.frames ?? now.frames;
  const want = anchorTo(now, { nodes, edges: [...edges.values()], ...(frames ? { frames } : {}) });
  const ops = diffOps(now, want).filter((op) => op.op !== "unlink");
  const r = applyNow(file, { base: revOf(file), ops, by, why, ...(o.run ? { run: o.run } : {}) }, { settled: o.settled, kept: [...held] });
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

// Undo one of Claude's changes: the board goes back to how it was before it, except cards you
// wrote or edited since, which stay as you left them, and cards you placed by hand, which stay where you put them.
export const undoAgent = async (file: string, history: BoardHistory, at: string): Promise<Architecture> => {
  const d0 = readDoc(file);
  const list = await history.list(d0.product, d0.page);
  const i = list.findIndex((h) => h.at === at);
  const h = list[i];
  if (!h) throw new GtmError("That change can't be undone any more.", 404, "no_change");
  updateDoc(file, (d) => {
    const yours = (d.board.nodes as ArchNode[]).filter((n) => !theirs(n));
    const mine = yoursShow(d.board.nodes as ArchNode[]);
    const subjects = d.subjects as Subject[];
    const pinned = new Map((d.board.nodes as ArchNode[]).flatMap((n) => (n.pinned && n.at ? [[n.id, n.at] as const] : [])));
    // A card coming back shows its subject as it is now when a person's card shows it too: undoing
    // Claude never takes back a person's words.
    const back = h.board.nodes
      .filter((n) => !yours.some((y) => y.id === n.id))
      .map((n) => (n.subject && mine.has(n.subject) ? shown({ ...n, label: "" }, subjects) : n))
      .map((n): ArchNode => {
        const p = pinned.get(n.id);
        return p ? { ...n, at: p, pinned: true } : n;
      });
    const nodes = [...back, ...yours];
    const ids = new Set(nodes.map((n) => n.id));
    // Lines Claude drew or rewrote in this change or a later one go back to how they were before it;
    // links drawn any other way since stay.
    const drawn = new Set(list.slice(i).flatMap((x) => x.lines ?? []));
    const before = new Map(h.board.edges.map((e) => [edgeKey(e), e]));
    const now = d.board.edges.flatMap((e) => (drawn.has(edgeKey(e)) ? (before.has(edgeKey(e)) ? [before.get(edgeKey(e)) as (typeof h.board.edges)[number]] : []) : [e]));
    const edges = [...new Map([...h.board.edges, ...now].filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => [edgeKey(e), e])).values()];
    const frames = (h.board.frames ?? d.board.frames) as Architecture["frames"];
    d.board = clean({ nodes, edges, ...(frames ? { frames } : {}) });
  });
  // This change and every later one of Claude's are undone together.
  await history.cut(d0.product, d0.page, at);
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
  if (!applied.added.length && !applied.changed.length && !applied.removed.length && !applied.lines.length && !applied.moved.length && !applied.frames) return { ...out, applied, change: { ...base, kept }, rev: revOf(file) };
  check(applied.board);
  const valid = BoardSchema.safeParse(applied.board);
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
  const change: BoardChange = {
    ...base,
    at: new Date().toISOString(),
    added: applied.added,
    changed: applied.changed,
    removed: applied.removed,
    kept,
    ...(applied.lines.length ? { lines: applied.lines } : {}),
    ...(applied.moved.length ? { moved: applied.moved } : {}),
    ...(agent && (first || o.settled) ? { settled: true as const } : {}),
    ...(batch.run ? { run: batch.run } : {}),
  };
  d.board = clean(applied.board);
  writeDoc(file, d);
  return { ...out, applied, change, rev: revOf(file) };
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
      await history.push(d.product, page, { at: e.at, by: e.by, why: e.why, added: e.added, changed: e.changed, removed: e.removed, kept: e.kept, ...(e.lines?.length ? { lines: e.lines } : {}), ...(e.settled ? { settled: true as const } : {}), ...(e.run ? { run: e.run } : {}), board: e.board as Architecture }, KEEP);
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
const NodeSchema = BoardSchema.shape.nodes.unwrap().element;
const FIELDS = ["kind", "label", "subject", "status", "surface", "url", "audience", "perception", "agentReadable", "notes", "shape", "area", "image", "find", "on", "act", "value", "copy", "frame", "claim", "source", "race"] as const;
const CardRefSchema = z.discriminatedUnion("to", [
  z.object({ to: z.literal("named"), value: z.string().regex(/^(promise|price|offer|fact:[a-z0-9_.-]+)$/i) }),
  z.object({ to: z.literal("copy"), asset: CardId, frame: z.enum(FRAMES) }),
  z.object({ to: z.literal("fact"), claim: z.string().regex(/^[a-z0-9_.-]+$/i) }),
  z.object({ to: z.literal("number"), source: NumberSourceSchema }),
]);
const PlacementSchema = z.union([z.object({ at: Pt }), z.object({ near: CardId }), z.object({ into: z.string().min(1).max(120) }), z.object({ view: z.literal(true) })]);
export const BoardOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), card: NodeSchema, place: PlacementSchema }),
  z.object({ op: z.literal("words"), card: CardId, label: z.string().max(2000).optional(), notes: z.string().max(4000).optional() }),
  z.object({ op: z.literal("edit"), card: CardId, set: z.partialRecord(z.enum(FIELDS), z.unknown()).optional(), unset: z.array(z.enum(FIELDS)).optional() }),
  z.object({ op: z.literal("move"), card: CardId, at: Pt, pin: z.boolean() }),
  z.object({ op: z.literal("bind"), card: CardId, to: CardRefSchema }),
  z.object({ op: z.literal("link"), from: CardId, to: CardId, label: z.string().max(40).optional(), says: z.string().max(140).optional() }),
  z.object({ op: z.literal("unlink"), from: CardId, to: CardId }),
  z.object({ op: z.literal("remove"), card: CardId }),
  z.object({ op: z.literal("frame"), frame: z.union([z.object({ id: CardId, remove: z.literal(true) }), z.object({ id: CardId, label: z.string(), at: Pt, size: Pt, area: BoardSchema.shape.frames.unwrap().element.shape.area })]) }),
]);
// What the app sends: the revision it read and its ops. It's always the person's ("you").
export const OpBatchSchema = z.object({ base: z.string().max(64), ops: z.array(BoardOpSchema).min(1).max(500), why: z.string().max(300).default("") });
