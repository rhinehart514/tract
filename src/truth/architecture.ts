// The board in the .tract file: one board, no branches. Claude changes it directly, and
// every change Claude makes keeps the board as it was before in `history`, so you can
// undo it. Cards a person wrote or edited are theirs: Claude never changes or removes
// them; it can only say what it would change in its answer. Claude's brief on each card
// sits beside the board.

import { anchorTo, edgeKey, layout, problems, rebase } from "../core/architecture.ts";
import type { ArchEdge, ArchNode, Architecture, BoardChange, Brief } from "../core/types.ts";
import { GtmError, truthError } from "../shared/sql.ts";
import { filled, readDoc, updateDoc, type Tract } from "./files.ts";

// How many of Claude's changes can be undone.
const KEEP = 20;

// Positions are filled in for blocks that have none, so every reader sees a placed board.
const placed = (arch: Architecture, base?: Architecture): Architecture => {
  const issues = problems(arch);
  if (issues.length) throw truthError(`board: ${issues[0] ?? ""}`);
  return base ? anchorTo(base, arch) : layout(arch);
};

const clean = (a: Architecture): Tract["board"] => ({
  ...(a.frames?.length ? { frames: a.frames } : {}),
  nodes: a.nodes.map(filled),
  edges: a.edges,
});

const check = (a: Architecture): void => {
  const issues = problems(a);
  if (issues.length) throw new GtmError(issues[0] ?? "Invalid board.", 422, "architecture_invalid");
};

// What a card says, without where it sits or who wrote it.
const content = (n: ArchNode): string => JSON.stringify({ ...n, at: undefined, by: undefined });
const theirs = (n: ArchNode): boolean => n.by === "claude";
// Links from both boards that still join two of these cards, each once.
const joining = (ids: Set<string>, ...edges: ArchEdge[][]): ArchEdge[] => [...new Map(edges.flat().filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => [edgeKey(e), e])).values()];

// `file` is the product's .tract path.
export const readProduction = (file: string): Architecture => placed(readDoc(file).board);

// A person's edit. A card whose words they changed, or that they added, becomes theirs.
// With `base` (the board the edit was made on), only what the edit changed is written, onto
// the board as it is now: a window that hadn't seen Claude's latest change can't undo it.
export const writeProduction = (file: string, edit: Architecture, base?: Architecture): void => {
  check(edit);
  updateDoc(file, (d) => {
    const a = base ? rebase(placed(d.board), base, edit) : edit;
    check(a);
    const before = new Map(d.board.nodes.map((n) => [n.id, n]));
    const nodes = a.nodes.map((n): ArchNode => {
      const was = before.get(n.id);
      return !was || content(was) !== content(n) ? { ...n, by: "you" } : { ...n, by: was.by };
    });
    d.board = clean({ nodes, edges: a.edges, ...(a.frames ? { frames: a.frames } : {}) });
  });
};

export interface AgentEdit {
  by: string;
  why: string;
  // The agent run it belongs to, and whether it lands kept (the person's trust switch).
  run?: string;
  settled?: boolean;
}

// Claude's cards change freely; yours stay as they are and are named in `kept`.
const merge = (now: Architecture, next: Architecture) => {
  const wanted = new Map(next.nodes.map((n) => [n.id, n]));
  const out = { added: [] as string[], changed: [] as string[], removed: [] as string[], kept: [] as string[], nodes: [] as ArchNode[] };
  for (const n of now.nodes) {
    const w = wanted.get(n.id);
    const same = w !== undefined && content(w) === content(n);
    if (!theirs(n)) {
      if (!same) out.kept.push(n.id);
      out.nodes.push(n);
    } else if (!w) out.removed.push(n.id);
    else {
      if (!same) out.changed.push(n.id);
      out.nodes.push({ ...w, at: n.at, by: "claude" });
    }
  }
  const current = new Set(now.nodes.map((n) => n.id));
  for (const w of next.nodes.filter((x) => !current.has(x.id))) {
    out.added.push(w.id);
    out.nodes.push({ ...w, by: "claude" });
  }
  return out;
};

// Claude's edit, given as the whole board it wants. Returns what it changed and the cards of
// yours it left alone.
export const applyByAgent = (file: string, next: Architecture, e: AgentEdit): BoardChange => {
  check(next);
  let change: BoardChange = { at: "", by: e.by, why: e.why, added: [], changed: [], removed: [], kept: [] };
  updateDoc(file, (d) => {
    const now = d.board;
    const { nodes, added, changed, removed, kept } = merge(now, next);
    // Links Claude drew, plus yours that still join two cards.
    const edges = joining(new Set(nodes.map((n) => n.id)), next.edges, now.edges);
    change = { ...change, kept };
    if (!added.length && !changed.length && !removed.length && edges.length === now.edges.length) return;
    // Claude's draft of an empty board has nothing of yours to weigh it against: it's kept as it
    // lands (still undoable). With the person's trust switch on, it's kept as it lands too.
    const settled = now.nodes.length === 0 || e.settled;
    change = { at: new Date().toISOString(), by: e.by, why: e.why, added, changed, removed, kept, ...(settled ? { settled: true as const } : {}), ...(e.run ? { run: e.run } : {}) };
    d.history = [...d.history, { ...change, board: d.board }].slice(-KEEP);
    const frames = next.frames ?? now.frames;
    d.board = clean(placed({ nodes, edges, ...(frames ? { frames } : {}) }, now));
  });
  return change;
};

// Claude's changes, newest first.
export const listHistory = (file: string): BoardChange[] =>
  readDoc(file)
    .history.map((h): BoardChange => ({ at: h.at, by: h.by, why: h.why, added: h.added, changed: h.changed, removed: h.removed, kept: h.kept, ...(h.settled ? { settled: true as const } : {}), ...(h.run ? { run: h.run } : {}) }))
    .reverse();

// Keep one of Claude's changes: it stays undoable, but no window marks its cards any more.
export const keepChange = (file: string, at: string): void =>
  void updateDoc(file, (d) => {
    const h = d.history.find((x) => x.at === at);
    if (!h) throw new GtmError("That change is gone, so there's nothing to keep.", 404, "no_change");
    h.settled = true;
  });

// Undo one of Claude's changes: the board goes back to how it was before it, except cards you
// wrote or edited since, which stay as you left them. Every later change of Claude's goes too.
export const undoAgent = (file: string, at: string): Architecture => {
  updateDoc(file, (d) => {
    const i = d.history.findIndex((h) => h.at === at);
    const h = d.history[i];
    if (!h) throw new GtmError("That change can't be undone any more.", 404, "no_change");
    const yours = d.board.nodes.filter((n) => !theirs(n));
    const nodes = [...h.board.nodes.filter((n) => !yours.some((y) => y.id === n.id)), ...yours];
    const frames = h.board.frames ?? d.board.frames;
    d.board = clean({ nodes, edges: joining(new Set(nodes.map((n) => n.id)), h.board.edges, d.board.edges), ...(frames ? { frames } : {}) });
    d.history = d.history.slice(0, i);
  });
  return readProduction(file);
};

// Claude's read on each card ("" is the whole product), and the one next step it advises.
export const listBriefs = (file: string): Record<string, Brief> =>
  Object.fromEntries(Object.entries(readDoc(file).briefs).map(([id, b]) => [id, { nodeId: id, text: b.text, next: b.next, adopted: b.adopted, agent: b.by, at: b.at }]));

// A new brief replaces the old. Either half can come alone; the other half stays. An empty
// `next` clears the advice; a new one waits for the person's yes.
export const writeBrief = (file: string, b: { node: string; text: string; agent: string; next?: string }): Brief => {
  updateDoc(file, (doc) => {
    const was = doc.briefs[b.node];
    const step = b.next === undefined ? was?.next : b.next.trim();
    const adopted = b.next === undefined && was?.adopted;
    doc.briefs[b.node] = { text: b.text.trim() || was?.text || "", ...(step ? { next: step, ...(adopted ? { adopted } : {}) } : {}), by: b.agent, at: new Date().toISOString() };
  });
  const out = listBriefs(file)[b.node];
  if (!out) throw new GtmError("The brief wasn't saved.", 500);
  return out;
};

// A person makes Claude's suggested next step their own.
export const adoptBrief = (file: string, node: string): void =>
  void updateDoc(file, (doc) => {
    const b = doc.briefs[node];
    if (!b?.next) throw new GtmError("Claude hasn't suggested a next step here.", 404, "no_advice");
    b.adopted = true;
  });
