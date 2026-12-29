// The board in the .tract file: one board, no branches. Claude changes it directly, and
// every change Claude makes keeps the board as it was before in `history`, so you can
// undo it. Cards a person wrote or edited are theirs: Claude never changes or removes
// them; it can only say what it would change in its answer.

import { anchorTo, layout, problems, rebase } from "../core/architecture.ts";
import { cardText, findSubject, subjectProblems } from "../core/subjects.ts";
import { LINE_KINDS, type ArchNode, type Architecture, type BoardChange, type Subject } from "../core/types.ts";
import { GtmError, TruthError } from "../shared/errors.ts";
import { BoardSchema, readDoc, updateDoc, type Cofork } from "./files.ts";

export const ArchitectureSchema = BoardSchema;
// How many of Claude's changes can be undone.
const KEEP = 20;

// Positions are filled in for blocks that have none, so every reader sees a placed board.
const placed = (arch: Architecture, where: string, base?: Architecture): Architecture => {
  const issues = problems(arch);
  if (issues.length) throw new TruthError(`${where}: ${issues[0]}`);
  return base ? anchorTo(base, arch) : layout(arch);
};

const clean = (a: Architecture): Cofork["board"] => {
  // Each card without its empty fields: the same card, so the file's own type still fits it.
  const nodes = a.nodes.map((n) => Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined && v !== ""))) as Cofork["board"]["nodes"];
  return { ...(a.frames?.length ? { frames: a.frames } : {}), nodes, edges: a.edges };
};

const check = (a: Architecture): void => {
  const issues = problems(a);
  if (issues.length) throw new GtmError(issues[0] ?? "Invalid board.", 422, "architecture_invalid");
};

// What a card says, without where it sits or who wrote it.
const content = (n: ArchNode): string => JSON.stringify({ ...n, at: undefined, by: undefined });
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
export const readProduction = (file: string): Architecture => placed(readDoc(file).board, "board");

// A person's edit. A card whose words they changed, or that they added, becomes theirs.
// With `base` (the board the edit was made on), only what the edit changed is written, onto
// the board as it is now: a window that hadn't seen Claude's latest change can't undo it.
export const writeProduction = (file: string, edit: Architecture, base?: Architecture): void => {
  check(edit);
  updateDoc(file, (d) => {
    const a = base ? rebase(placed(d.board, "board"), base, edit) : edit;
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
    const subjects = d.subjects as Subject[];
    const bad = subjectProblems(next.nodes, subjects);
    if (bad.length) throw new GtmError(bad[0] ?? "A card references a subject that isn't there.", 422, "unknown_subject");
    const now = d.board;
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
    const held = [...wanted.values()].filter((w) => {
      const sent = next.nodes.find((x) => x.id === w.id);
      return sent && !sameText(shown({ ...sent, subject: w.subject }, subjects), w);
    });
    const added: string[] = [];
    const changed: string[] = [];
    const removed: string[] = [];
    const kept: string[] = [];
    const nodes: ArchNode[] = [];
    for (const n of now.nodes) {
      const w = wanted.get(n.id);
      if (theirs(n) && held.some((h) => h.id === n.id)) kept.push(n.id);
      if (!theirs(n)) {
        if (!w || content(w) !== content(n)) kept.push(n.id);
        nodes.push(n);
      } else if (!w) removed.push(n.id);
      else {
        if (content(w) !== content(n)) changed.push(n.id);
        nodes.push({ ...w, at: n.at, by: "claude" });
      }
    }
    for (const w of wanted.values()) {
      if (current.has(w.id)) continue;
      added.push(w.id);
      nodes.push({ ...w, by: "claude" });
    }
    const ids = new Set(nodes.map((n) => n.id));
    // Links Claude drew, plus yours that still join two cards. A line that means something (backs,
    // because, conflicts, opening) takes Claude's words; any other link (finds, tries, pays, or one
    // with no kind) keeps its own.
    const joined = new Map(now.edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => [edgeKey(e), e]));
    const lines: string[] = [];
    for (const e of next.edges) {
      if (!ids.has(e.from) || !ids.has(e.to)) continue;
      const k = edgeKey(e);
      const was = joined.get(k);
      if (was && !(LINE_KINDS as readonly string[]).includes(was.label ?? "")) continue;
      if (!was || JSON.stringify(was) !== JSON.stringify(e)) lines.push(k);
      joined.set(k, e);
    }
    const edges = [...joined.values()];
    if (!added.length && !changed.length && !removed.length && !lines.length && edges.length === now.edges.length) {
      change = { ...change, kept };
      return;
    }
    const at = new Date().toISOString();
    // Claude's draft of an empty board has nothing of yours to weigh it against: it's kept as it lands
    // (still undoable), so the first thing you see isn't a review of every card.
    // With the person's trust switch on, it's kept as it lands too.
    const first = now.nodes.length === 0;
    change = { at, by, why, added, changed, removed, kept, ...(lines.length ? { lines } : {}), ...(first || o.settled ? { settled: true as const } : {}), ...(o.run ? { run: o.run } : {}) };
    d.history = [...d.history, { ...change, board: d.board }].slice(-KEEP);
    const frames = next.frames ?? now.frames;
    d.board = clean(placed({ nodes, edges, ...(frames ? { frames } : {}) }, "board", now));
  });
  return change;
};

// Claude arranging the board because the person asked: where cards sit and the frames around them.
// Words never change, so it can move any card, the person's too. It's kept as it lands (a layout
// isn't something to review card by card) and undoes like any other change, cards going back where
// they were.
export interface Arrangement {
  // Each card to move, to a point on the board.
  moves: { card: string; at: [number, number] }[];
  // The frames as they should be, whole; unset leaves them as they are.
  frames?: NonNullable<Architecture["frames"]>;
}

export const arrangeByAgent = (file: string, a: Arrangement, by: string, why: string, o: { run?: string } = {}): BoardChange => {
  let change: BoardChange = { at: "", by, why, added: [], changed: [], removed: [], kept: [] };
  updateDoc(file, (d) => {
    const now = d.board;
    const to = new Map(a.moves.map((m) => [m.card, m.at]));
    for (const id of to.keys()) if (!now.nodes.some((n) => n.id === id)) throw new GtmError(`No card "${id}" on the board.`, 400, "no_card");
    const moved: string[] = [];
    const nodes = now.nodes.map((n) => {
      const at = to.get(n.id);
      if (!at || (n.at && n.at[0] === at[0] && n.at[1] === at[1])) return n;
      moved.push(n.id);
      return { ...n, at: [Math.round(at[0]), Math.round(at[1])] as [number, number] };
    });
    const framesChanged = a.frames !== undefined && JSON.stringify(a.frames) !== JSON.stringify(now.frames ?? []);
    if (!moved.length && !framesChanged) return;
    const at = new Date().toISOString();
    change = { at, by, why, added: [], changed: [], removed: [], kept: [], moved, settled: true, ...(o.run ? { run: o.run } : {}) };
    d.history = [...d.history, { ...change, board: d.board }].slice(-KEEP);
    const frames = a.frames ?? now.frames;
    d.board = clean({ nodes, edges: now.edges, ...(frames?.length ? { frames } : {}) });
  });
  return change;
};

const toChange = (h: Cofork["history"][number]): BoardChange => ({ at: h.at, by: h.by, why: h.why, added: h.added, changed: h.changed, removed: h.removed, kept: h.kept, ...(h.lines?.length ? { lines: h.lines } : {}), ...(h.moved?.length ? { moved: h.moved } : {}), ...(h.settled ? { settled: true as const } : {}), ...(h.run ? { run: h.run } : {}) });
export const listHistory = (file: string): BoardChange[] => readDoc(file).history.map(toChange).reverse();

// Every GTM's changes, the open one's and the ones put away, newest first, each saying which GTM it's
// on: a run that forked part way through is still one run.
export const listAllHistory = (file: string): BoardChange[] => {
  const d = readDoc(file);
  const away = d.pages.filter((p) => p.id !== d.page).flatMap((p) => (p.history ?? []).map((h) => ({ ...toChange(h), page: p.id })));
  return [...d.history.map((h) => ({ ...toChange(h), page: d.page })), ...away].sort((a, b) => b.at.localeCompare(a.at));
};

// Keep one of Claude's changes, on whichever GTM it is: it stays undoable, but no window marks its cards any more.
export const keepChange = (file: string, at: string): void => {
  updateDoc(file, (d) => {
    const h = [d.history, ...d.pages.filter((p) => p.id !== d.page).map((p) => p.history ?? [])].flat().find((x) => x.at === at);
    if (!h) throw new GtmError("That change is gone, so there's nothing to keep.", 404, "no_change");
    h.settled = true;
  });
};

// Undo one of Claude's changes: the board goes back to how it was before it, except cards you
// wrote or edited since, which stay as you left them.
export const undoAgent = (file: string, at: string): Architecture => {
  updateDoc(file, (d) => undoIn(d, at));
  return readProduction(file);
};
// The same, on a document whose open board is the one the change was made on.
export const undoIn = (d: Cofork, at: string): void => {
  const i = d.history.findIndex((h) => h.at === at);
  const h = d.history[i];
  if (!h) throw new GtmError("That change can't be undone any more.", 404, "no_change");
  const yours = (d.board.nodes as ArchNode[]).filter((n) => !theirs(n));
  const mine = yoursShow(d.board.nodes);
  const subjects = d.subjects as Subject[];
  // A card coming back shows its subject as it is now when a person's card shows it too: undoing
  // Claude never takes back a person's words.
  const back = (h.board.nodes as ArchNode[]).filter((n) => !yours.some((y) => y.id === n.id)).map((n) => (n.subject && mine.has(n.subject) ? shown({ ...n, label: "" }, subjects) : n));
  // Cards of yours that Claude moved in this change or a later one go back where they were.
  const movedYours = new Set(d.history.slice(i).flatMap((x) => x.moved ?? []));
  const was = new Map((h.board.nodes as ArchNode[]).map((n) => [n.id, n.at]));
  // A card that had no place stored before goes back to having none, so the board places it again.
  const unplaced = (n: ArchNode): ArchNode => {
    const rest = { ...n };
    delete rest.at;
    return rest;
  };
  const nodes = [...back, ...yours.map((n) => (!movedYours.has(n.id) || !was.has(n.id) ? n : was.get(n.id) ? { ...n, at: was.get(n.id) } : unplaced(n)))];
  const ids = new Set(nodes.map((n) => n.id));
  // Lines Claude drew or rewrote in this change or a later one go back to how they were before it;
  // links drawn any other way since stay.
  const drawn = new Set(d.history.slice(i).flatMap((x) => x.lines ?? []));
  const before = new Map(h.board.edges.map((e) => [edgeKey(e), e]));
  const now = d.board.edges.flatMap((e) => (drawn.has(edgeKey(e)) ? (before.has(edgeKey(e)) ? [before.get(edgeKey(e)) as (typeof h.board.edges)[number]] : []) : [e]));
  const edges = [...new Map([...h.board.edges, ...now].filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => [edgeKey(e), e])).values()];
  // An arrangement takes its frames back exactly, even to none.
  const frames = h.moved ? (h.board.frames ?? []) : (h.board.frames ?? d.board.frames);
  d.board = clean({ nodes, edges, ...(frames ? { frames } : {}) });
  // This change and every later one of Claude's are undone together.
  d.history = d.history.slice(0, i);
};
