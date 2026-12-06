// A product page's state: what's selected, your edits to the board with ⌘Z, and Claude's last
// change to keep or undo.

import { useEffect, useEffectEvent, useState } from "react";
import { rebase } from "@core/architecture.ts";
import { unquote } from "@core/claimtext.ts";
import type { ArchEdge, ArchNode, Architecture, BoardChange, BoardFrame, NodeKind, Workspace } from "@core/types.ts";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { freeId, messageOf, plural, slug } from "@/lib/utils";
import { NEW_LABEL } from "../story/plain";

// ---------------------------------------------------------------- what's selected

// Nothing (the GTM itself), some cards, one card being edited where it sits, or a piece of copy.
export type Sel = { kind: "none" } | { kind: "cards"; ids: string[] } | { kind: "edit"; id: string } | { kind: "copy"; id: string };
export const NONE: Sel = { kind: "none" };
export const idsOf = (s: Sel): string[] => {
  switch (s.kind) {
    case "cards":
      return s.ids;
    case "edit":
      return [s.id];
    case "none":
    case "copy":
      return [];
  }
};
// The one card in the address (#/p/<product>/b/<card>), if one is selected.
export const cardOf = (s: Sel): string | null => {
  const ids = idsOf(s);
  return ids.length === 1 ? (ids[0] ?? null) : null;
};

// ---------------------------------------------------------------- your edits, undo and redo

type Snap = { id: number; before: Architecture; after: Architecture; said: string; at: number };
type Stack = { undos: Snap[]; redos: Snap[] };
type Moves = Record<string, [number, number]>;
// Undo entries need ids that never repeat, across products and remounts.
let entries = 0;
// The toast's Undo runs after renders it didn't see, so it asks through an event the page answers.
const UNDO_EVENT = "tract:undo";

const frameSaid = (was: BoardFrame[], now: BoardFrame[], moved: boolean): [string, boolean] => {
  if (moved && now.some((f) => f.id.startsWith("lane-")) && !was.some((f) => f.id.startsWith("lane-"))) return ["Tidied into frames", false];
  if (now.length > was.length) return ["Added a frame", false];
  if (now.length < was.length) return ["Removed a frame", false];
  return [moved ? "Moved a frame" : "Changed a frame", true];
};

// Each entry keeps the board before and after your edit. Undo carries back only what that edit
// changed, onto the board as it is now, so Claude's later changes stay. A toast says what changed,
// with Undo; a quiet edit (a move, a rename) takes any toast away, so Undo only undoes the latest.
export function useBoard(arch: Architecture, onChange: (a: Architecture, base: Architecture) => Promise<void>) {
  const [stack, setStack] = useState<Stack>({ undos: [], redos: [] });
  const commit = (next: Architecture, said: string, quiet = false) => {
    const at = Date.now();
    const id = ++entries;
    setStack((h) => {
      const prev = h.undos.at(-1);
      // Moving the same cards again within a moment (a run of nudges) is one step to undo.
      if (prev && said.startsWith("Moved") && prev.said === said && at - prev.at < 1500) return { undos: [...h.undos.slice(0, -1), { ...prev, after: next, at }], redos: [] };
      return { undos: [...h.undos.slice(-49), { id, before: arch, after: next, said, at }], redos: [] };
    });
    void onChange(next, arch);
    if (quiet) toast.clear();
    else toast.show(said, { label: "Undo", run: () => window.dispatchEvent(new Event(UNDO_EVENT)) });
  };
  const step = (back: boolean): boolean => {
    const s = (back ? stack.undos : stack.redos).at(-1);
    if (!s) return false;
    void onChange(back ? rebase(arch, s.after, s.before) : rebase(arch, s.before, s.after), arch);
    setStack((h) => (back ? { undos: h.undos.slice(0, -1), redos: [...h.redos, s] } : { undos: [...h.undos, s], redos: h.redos.slice(0, -1) }));
    toast.show(`${back ? "Undid" : "Redid"}: ${s.said}`);
    return true;
  };
  const undoEvent = useEffectEvent(() => step(true));
  useEffect(() => {
    const on = () => {
      undoEvent();
    };
    window.addEventListener(UNDO_EVENT, on);
    return () => window.removeEventListener(UNDO_EVENT, on);
  }, []);

  const labelOf = (id: string) => unquote(arch.nodes.find((n) => n.id === id)?.label ?? id);
  const nodes = (f: (n: ArchNode) => ArchNode) => arch.nodes.map(f);
  const sameEdge = (a: ArchEdge) => (b: ArchEdge) => a.from === b.from && a.to === b.to;
  return {
    step,
    patch: (id: string, change: Partial<ArchNode>, said: string) => commit({ ...arch, nodes: nodes((n) => (n.id === id ? { ...n, ...change } : n)) }, said, true),
    // A new card or note where you put it, named so it reads like a sentence. Answers its id.
    add: (kind: NodeKind, at: [number, number] | undefined, label = NEW_LABEL[kind]): string => {
      const id = freeId(slug(label), new Set(arch.nodes.map((n) => n.id)));
      commit({ ...arch, nodes: [...arch.nodes, { id, kind, label, status: "idea", ...(at ? { at } : {}), ...(kind === "surface" ? { surface: "owned" as const } : {}) }] }, `Added “${unquote(label)}”`, true);
      return id;
    },
    remove: (ids: string[]) => {
      const gone = new Set(ids);
      commit({ ...arch, nodes: arch.nodes.filter((m) => !gone.has(m.id)), edges: arch.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)) }, ids.length === 1 ? `Deleted “${labelOf(ids[0] ?? "")}”` : `Deleted ${plural(ids.length, "card")}`);
    },
    move: (to: Moves) => {
      const ids = Object.keys(to);
      commit({ ...arch, nodes: nodes((n) => ({ ...n, at: to[n.id] ?? n.at })) }, ids.length === 1 ? `Moved “${labelOf(ids[0] ?? "")}”` : `Moved ${plural(ids.length, "card")}`, true);
    },
    // Frames change as one list, with any cards that moved along (a frame dragged with its cards, Tidy).
    frames: (frames: BoardFrame[], moves: Moves) => {
      const [said, quiet] = frameSaid(arch.frames ?? [], frames, Object.keys(moves).length > 0);
      commit({ ...arch, frames, nodes: nodes((n) => ({ ...n, at: moves[n.id] ?? n.at })) }, said, quiet);
    },
    link: (from: string, to: string) => commit({ ...arch, edges: [...arch.edges, { from, to }] }, `Linked “${labelOf(from)}” to “${labelOf(to)}”`),
    unlink: (e: ArchEdge) => commit({ ...arch, edges: arch.edges.filter((x) => !sameEdge(e)(x)) }, `Removed the link from “${labelOf(e.from)}” to “${labelOf(e.to)}”`),
  };
}

export type Board = ReturnType<typeof useBoard>;

// ---------------------------------------------------------------- Claude's last change

// The agents Tract names by the client they connect with; older changes and unnamed agents were Claude.
const AGENTS = new Set(["Codex", "Cursor", "T3 Code", "Windsurf", "Zed", "Gemini"]);
// Undoing more than this many edits at once asks first.
const BIG = 6;

// The newest change, judged with the rest of its run when it belongs to one: one prompt, kept or undone as one.
const lastChange = (ws: Workspace): BoardChange | null => {
  const newest = ws.history[0] ?? null;
  const run = newest?.run ? ws.runs.find((r) => r.id === newest.run) : undefined;
  if (!newest || !run) return newest;
  return { ...newest, by: run.agent, why: run.prompt || newest.why, added: run.added, changed: run.changed, removed: run.removed, ...(run.settled ? { settled: true as const } : {}) };
};

const unkept = (last: BoardChange | null, keeping: string | null): BoardChange | null => (last && last.settled !== true && keeping !== last.at ? last : null);
const sizeOf = (c: BoardChange | null): number => (c ? c.added.length + c.changed.length + c.removed.length : 0);

// Claude's change you haven't kept: its new cards are ghosts until you keep them; undo takes it
// back (asking first when it's big). Kept is saved in the .tract file, so every window stops marking it.
export function useAgentChange(ws: Workspace, onReload: () => void, onError: (m: string) => void) {
  const [keeping, setKeeping] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [sure, setSure] = useState(false);
  const last = lastChange(ws);
  // Once the file says it's kept, the file speaks for it again (an agent can still mark it unkept).
  if (keeping !== null && last?.at === keeping && last.settled === true) setKeeping(null);
  const open = unkept(last, keeping);
  const size = sizeOf(open);
  const run = open?.run ?? null;
  const fail = (e: unknown) => onError(messageOf(e));
  const keep = () => {
    if (!open) return;
    setKeeping(open.at);
    (run ? api.keepRun(ws.product, run) : api.keepChange(ws.product, open.at)).then(onReload, (e: unknown) => {
      setKeeping(null);
      fail(e);
    });
  };
  const undo = (confirmed = false) => {
    if (!open) return;
    setSure(size > BIG && !confirmed);
    if (size > BIG && !confirmed) return;
    setUndoing(true);
    (run ? api.undoRun(ws.product, run) : api.undo(ws.product, open.at)).then(onReload, fail).finally(() => setUndoing(false));
  };
  // A few cards are marked (dashed, "Changed"); a whole new board needs no marks.
  const marked = open && open.added.length + open.changed.length <= BIG ? open : null;
  return {
    open,
    who: open && AGENTS.has(open.by) ? open.by : "Claude",
    size,
    keep,
    undo,
    undoing,
    sure,
    setSure,
    ghosts: new Set<string>(open?.added ?? []),
    freshOf: (n: ArchNode): "added" | "changed" | null => {
      if (!marked || n.by !== "claude") return null;
      if (marked.added.includes(n.id)) return "added";
      return marked.changed.includes(n.id) ? "changed" : null;
    },
  };
}

export type AgentChange = ReturnType<typeof useAgentChange>;

// "added 2 cards, removed 1 card": a change in words, skipping what's zero.
export const tally = (c: BoardChange): string =>
  [
    ["added", c.added.length],
    ["changed", c.changed.length],
    ["removed", c.removed.length],
  ]
    .flatMap(([verb, n]) => (n ? [`${verb} ${plural(Number(n), "card")}`] : []))
    .join(", ");
