// The board in the .tract file: one board, no branches. Claude changes it directly, and
// every change Claude makes keeps the board as it was before in `history`, so you can
// undo it. Cards a person wrote or edited are theirs: Claude never changes or removes
// them; it can only say what it would change in its answer.

import { anchorTo, layout, problems, rebase } from "../core/architecture.ts";
import type { ArchNode, Architecture, BoardChange } from "../core/types.ts";
import { GtmError, TruthError } from "../shared/errors.ts";
import { BoardSchema, readDoc, updateDoc, type Tract } from "./files.ts";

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

// What a card says, without where it sits or who wrote it.
const content = (n: ArchNode): string => JSON.stringify({ ...n, at: undefined, by: undefined });
const theirs = (n: ArchNode | undefined): boolean => n?.by === "claude";
const edgeKey = (e: { from: string; to: string }) => `${e.from}->${e.to}`;

// `file` is the product's .tract path.
export const readProduction = (file: string): Architecture => placed(readDoc(file).board as Architecture, "board");

// A person's edit. A card whose words they changed, or that they added, becomes theirs.
// With `base` (the board the edit was made on), only what the edit changed is written, onto
// the board as it is now: a window that hadn't seen Claude's latest change can't undo it.
export const writeProduction = (file: string, edit: Architecture, base?: Architecture): void => {
  check(edit);
  updateDoc(file, (d) => {
    const a = base ? rebase(placed(d.board as Architecture, "board"), base, edit) : edit;
    check(a);
    const before = new Map((d.board.nodes as ArchNode[]).map((n) => [n.id, n]));
    const nodes = a.nodes.map((n): ArchNode => {
      const was = before.get(n.id);
      return !was || content(was) !== content(n) ? { ...n, by: "you" } : { ...n, by: was.by };
    });
    d.board = clean({ nodes, edges: a.edges, ...(a.frames ? { frames: a.frames } : {}) });
  });
};

// Claude's edit, given as the whole board it wants. Its own cards change freely; yours stay as
// they are. Returns what it changed and the cards of yours it left alone.
export const applyByAgent = (file: string, next: Architecture, by: string, why: string, o: { run?: string; settled?: boolean } = {}): BoardChange => {
  check(next);
  let change: BoardChange = { at: "", by, why, added: [], changed: [], removed: [], kept: [] };
  updateDoc(file, (d) => {
    const now = d.board as Architecture;
    const current = new Map(now.nodes.map((n) => [n.id, n]));
    const wanted = new Map(next.nodes.map((n) => [n.id, n]));
    const added: string[] = [];
    const changed: string[] = [];
    const removed: string[] = [];
    const kept: string[] = [];
    const nodes: ArchNode[] = [];
    for (const n of now.nodes) {
      const w = wanted.get(n.id);
      if (!theirs(n)) {
        if (!w || content(w) !== content(n)) kept.push(n.id);
        nodes.push(n);
      } else if (!w) removed.push(n.id);
      else {
        if (content(w) !== content(n)) changed.push(n.id);
        nodes.push({ ...w, at: n.at, by: "claude" });
      }
    }
    for (const w of next.nodes) {
      if (current.has(w.id)) continue;
      added.push(w.id);
      nodes.push({ ...w, by: "claude" });
    }
    const ids = new Set(nodes.map((n) => n.id));
    // Links Claude drew, plus yours that still join two cards.
    const edges = [...new Map([...next.edges, ...now.edges].filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => [edgeKey(e), e])).values()];
    if (!added.length && !changed.length && !removed.length && edges.length === now.edges.length) {
      change = { ...change, kept };
      return;
    }
    const at = new Date().toISOString();
    // Claude's draft of an empty board has nothing of yours to weigh it against: it's kept as it lands
    // (still undoable), so the first thing you see isn't a review of every card.
    // With the person's trust switch on, it's kept as it lands too.
    const first = now.nodes.length === 0;
    change = { at, by, why, added, changed, removed, kept, ...(first || o.settled ? { settled: true as const } : {}), ...(o.run ? { run: o.run } : {}) };
    d.history = [...d.history, { ...change, board: d.board }].slice(-KEEP);
    const frames = next.frames ?? now.frames;
    d.board = clean(placed({ nodes, edges, ...(frames ? { frames } : {}) }, "board", now));
  });
  return change;
};

export const listHistory = (file: string): BoardChange[] =>
  readDoc(file)
    .history.map((h): BoardChange => ({ at: h.at, by: h.by, why: h.why, added: h.added, changed: h.changed, removed: h.removed, kept: h.kept, ...(h.settled ? { settled: true as const } : {}), ...(h.run ? { run: h.run } : {}) }))
    .reverse();

// Keep one of Claude's changes: it stays undoable, but no window marks its cards any more.
export const keepChange = (file: string, at: string): void => {
  updateDoc(file, (d) => {
    const h = d.history.find((x) => x.at === at);
    if (!h) throw new GtmError("That change is gone, so there's nothing to keep.", 404, "no_change");
    h.settled = true;
  });
};

// Undo one of Claude's changes: the board goes back to how it was before it, except cards you
// wrote or edited since, which stay as you left them.
export const undoAgent = (file: string, at: string): Architecture => {
  updateDoc(file, (d) => {
    const i = d.history.findIndex((h) => h.at === at);
    const h = d.history[i];
    if (!h) throw new GtmError("That change can't be undone any more.", 404, "no_change");
    const yours = (d.board.nodes as ArchNode[]).filter((n) => !theirs(n));
    const back = (h.board.nodes as ArchNode[]).filter((n) => !yours.some((y) => y.id === n.id));
    const nodes = [...back, ...yours];
    const ids = new Set(nodes.map((n) => n.id));
    const edges = [...new Map([...h.board.edges, ...d.board.edges].filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => [edgeKey(e), e])).values()];
    const frames = (h.board.frames ?? d.board.frames) as Architecture["frames"];
    d.board = clean({ nodes, edges, ...(frames ? { frames } : {}) });
    // This change and every later one of Claude's are undone together.
    d.history = d.history.slice(0, i);
  });
  return readProduction(file);
};
