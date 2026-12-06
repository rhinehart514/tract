// Everything that writes to a product, as it happens, in plain words: a person's edits, an agent's
// (Claude Code, Codex, Cursor, anything on tract mcp), a tool's numbers, and the file changing
// outside Tract (a git checkout, a hand edit). Each board write keeps the board after it, so a day
// can be replayed and the cards that keep changing show up.
//
// An agent's writes are grouped into runs, one per prompt: begin_run names it, and writes from the
// same agent within a while of each other fall into the same run when nobody named one. A run is
// judged, kept or undone as one.

import { unquote } from "../core/claimtext.ts";
import { frameOf } from "../core/shapes.ts";
import type { ActivityEntry, ActivityKind, AgentRun, Architecture, ArchNode, BoardChange, Checkpoint, Snapshot } from "../core/types.ts";
import { GtmError, json, num, str, type Row, type Sql } from "../shared/sql.ts";

// How long an agent's unnamed writes keep falling into the same run.
const RUN_GAP_MS = 20 * 60_000;
// How much of each product's activity is kept.
const KEEP_ROWS = 800;

const now = () => new Date().toISOString();
const content = (n: ArchNode): string => JSON.stringify({ ...n, at: undefined, by: undefined });
const quote = (label: string) => {
  const s = unquote(label);
  return `“${s.length > 48 ? `${s.slice(0, 46)}…` : s}”`;
};
const list = (labels: string[]): string => {
  const q = labels.map(quote);
  return q.length <= 2 ? q.join(" and ") : `${q.slice(0, 2).join(", ")} and ${q.length - 2} more`;
};
const cards = (n: number) => `${n} card${n === 1 ? "" : "s"}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface BoardDiff {
  added: string[];
  changed: string[];
  removed: string[];
  moved: string[];
  linked: [string, string][];
  unlinked: [string, string][];
  framesAdded: string[];
  framesRemoved: string[];
  framesRenamed: string[];
}

type Keyed = { id: string };
// Ids in `a` that aren't in `b`.
const missing = <T extends Keyed>(a: T[], b: T[]): T[] => a.filter((x) => !b.some((y) => y.id === x.id));
const linkKey = (e: { from: string; to: string }) => `${e.from}\u0000${e.to}`;
// Links in `a` but not `b` whose two cards are both in `ids` (a link that went with its card isn't news).
const links = (a: Architecture["edges"], b: Architecture["edges"], ids: Set<string>): [string, string][] => {
  const other = new Set(b.map(linkKey));
  return a.filter((e) => !other.has(linkKey(e)) && ids.has(e.from) && ids.has(e.to)).map((e) => [e.from, e.to]);
};

export const diffBoards = (before: Architecture | null, after: Architecture): BoardDiff => {
  const b: Architecture = before ?? { nodes: [], edges: [] };
  const was = new Map(b.nodes.map((n) => [n.id, n]));
  const kept = after.nodes.flatMap((n) => {
    const w = was.get(n.id);
    return w ? [{ n, w }] : [];
  });
  const [framesWere, framesAre] = [b.frames ?? [], after.frames ?? []];
  return {
    added: missing(after.nodes, b.nodes).map((n) => n.id),
    changed: kept.filter(({ n, w }) => content(w) !== content(n)).map(({ n }) => n.id),
    moved: kept.filter(({ n, w }) => content(w) === content(n) && JSON.stringify(w.at) !== JSON.stringify(n.at)).map(({ n }) => n.id),
    removed: missing(b.nodes, after.nodes).map((n) => n.id),
    linked: links(after.edges, b.edges, new Set(was.keys())),
    unlinked: links(b.edges, after.edges, new Set(after.nodes.map((n) => n.id))),
    framesAdded: missing(framesAre, framesWere).map((f) => f.label),
    framesRemoved: missing(framesWere, framesAre).map((f) => f.label),
    framesRenamed: framesAre.filter((f) => framesWere.some((o) => o.id === f.id && o.label !== f.label)).map((f) => f.label),
  };
};

export const emptyDiff = (d: BoardDiff): boolean => Object.values(d).every((v: unknown[]) => v.length === 0);

// A diff in words: "added 3 cards to Pricing; changed “Waitlist”".
export const sayDiff = (d: BoardDiff, before: Architecture | null, after: Architecture): string => {
  const label = (id: string) => after.nodes.find((n) => n.id === id)?.label ?? before?.nodes.find((n) => n.id === id)?.label ?? id;
  const some = (ids: string[]) => (ids.length > 2 ? cards(ids.length) : list(ids.map(label)));
  // New cards that all landed in one frame say which.
  const frames = new Set(d.added.map((id) => frameOf(after.nodes.find((n) => n.id === id)?.at, after.frames)?.label));
  const [frame] = frames.size === 1 ? [...frames] : [];
  const link = (e: [string, string]) => `linked ${quote(label(e[0]))} to ${quote(label(e[1]))}`;
  // Each kind of change, said when it happened. Moving cards is only news when nothing else changed.
  const said: [unknown[], () => string][] = [
    [d.added, () => `added ${some(d.added)}${frame ? ` to ${frame}` : ""}`],
    [d.changed, () => `changed ${list(d.changed.map(label))}`],
    [d.removed, () => `removed ${some(d.removed)}`],
    [d.linked, () => (d.linked.length === 1 && d.linked[0] ? link(d.linked[0]) : `drew ${d.linked.length} links`)],
    [d.unlinked, () => `removed ${d.unlinked.length === 1 ? "a link" : `${d.unlinked.length} links`}`],
    [d.framesAdded, () => `framed ${list(d.framesAdded)}`],
    [d.framesRenamed, () => `renamed a frame to ${list(d.framesRenamed)}`],
    [d.framesRemoved, () => `removed the frame ${list(d.framesRemoved)}`],
  ];
  const parts = said.filter(([xs]) => xs.length).map(([, say]) => say());
  if (!parts.length && d.moved.length) parts.push(`moved ${d.moved.length === 1 ? quote(label(d.moved[0] ?? "")) : cards(d.moved.length)}`);
  return capital(parts.join("; ") || "changed the board");
};

const touched = (d: BoardDiff): string[] => [...new Set([...d.added, ...d.changed, ...d.removed, ...d.moved, ...d.linked.flat(), ...d.unlinked.flat()])];

// Who an MCP client is, by the name it gives when it connects.
const CLIENTS: [RegExp, string][] = [[/claude/, "Claude Code"], [/codex/, "Codex"], [/cursor/, "Cursor"], [/t3/, "T3 Code"], [/windsurf|codeium/, "Windsurf"], [/zed/, "Zed"], [/gemini/, "Gemini"]];
export const agentName = (client: string | undefined): string => (client ? (CLIENTS.find(([re]) => re.test(client.toLowerCase()))?.[1] ?? client) : "An agent");

export interface Line {
  page?: string;
  who: string;
  kind: ActivityKind;
  said: string;
  cards?: string[];
  run?: string | null;
  board?: Architecture;
}

const toEntry = (r: Row): ActivityEntry => ({ id: num(r.id), page: str(r.page), at: str(r.at), who: str(r.who), kind: str(r.kind) as ActivityKind, said: str(r.said), cards: json<string[]>(r.cards, []), run: r.run == null ? null : str(r.run) });
const boardOf = (r: Row): Architecture => json<Architecture>(r.board, { nodes: [], edges: [] });
const toCheckpoint = (r: Row): Checkpoint => ({ id: num(r.id), page: str(r.page), name: str(r.name), by: str(r.by), at: str(r.at), cards: boardOf(r).nodes.length });

// What a run did to the board in the end: a card added then changed is added; added then removed is nothing.
const netChange = (mine: BoardChange[]) => {
  const added = new Set<string>();
  const changed = new Set<string>();
  const removed = new Set<string>();
  for (const h of mine) {
    for (const c of h.added) added.add(c);
    for (const c of h.changed) if (!added.has(c)) changed.add(c);
    for (const c of h.removed) {
      if (added.delete(c)) continue;
      changed.delete(c);
      removed.add(c);
    }
  }
  return { added: [...added], changed: [...changed], removed: [...removed] };
};

export const createActivity = (db: Sql) => {
  const lastBoard = (product: string, page: string): Architecture | null => {
    const r = db.one("select board from activity where product = ? and page = ? and board is not null order by id desc limit 1", product, page);
    return r ? json<Architecture | null>(r.board, null) : null;
  };
  const record = (product: string, e: Line): ActivityEntry => {
    const at = now();
    const { id } = db.run("insert into activity (product, page, at, who, kind, said, cards, run, board) values (?, ?, ?, ?, ?, ?, ?, ?, ?)", product, e.page ?? "", at, e.who, e.kind, e.said, JSON.stringify(e.cards ?? []), e.run ?? null, e.board ? JSON.stringify(e.board) : null);
    if (e.run) db.run("update agent_runs set last_at = ? where id = ?", at, e.run);
    // Old lines go; the newest KEEP_ROWS stay.
    if (id % 50 === 0) db.run("delete from activity where product = ? and id <= (select id from activity where product = ? order by id desc limit 1 offset ?)", product, product, KEEP_ROWS);
    return { id, page: e.page ?? "", at, who: e.who, kind: e.kind, said: e.said, cards: e.cards ?? [], run: e.run ?? null };
  };
  const beginRun = (product: string, agent: string, prompt: string): string => {
    const [id, at] = [`${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, now()];
    db.run("insert into agent_runs (id, product, agent, prompt, started_at, last_at) values (?, ?, ?, ?, ?, ?)", id, product, agent, prompt.trim().slice(0, 300), at, at);
    return id;
  };
  const started = (board: Architecture) => `Started following ${cards(board.nodes.length)}`;
  return {
    record,
    beginRun,
    // The board as Tract first sees a page, so the first write after it has something to compare with.
    baseline(product: string, page: string, board: Architecture) {
      if (!lastBoard(product, page)) record(product, { page, who: "Tract", kind: "board", said: started(board), board });
    },
    // A board write: compared with the last board seen for that page, what changed (if anything) is recorded.
    // The first board seen for a page is where its story starts, not something that just happened.
    observe(product: string, w: { page: string; who: string; board: Architecture; run?: string | null; lead?: string }): ActivityEntry | null {
      const before = lastBoard(product, w.page);
      const d = diffBoards(before, w.board);
      if (before && emptyDiff(d)) return null;
      const said = before ? sayDiff(d, before, w.board) : started(w.board);
      return record(product, { page: w.page, who: w.who, kind: "board", said: w.lead ? `${w.lead}: ${said.charAt(0).toLowerCase()}${said.slice(1)}` : said, cards: before ? touched(d) : [], run: w.run ?? null, board: w.board });
    },
    list: (product: string, o: { since?: number; limit?: number } = {}) => db.all("select * from activity where product = ? and id > ? order by id desc limit ?", product, o.since ?? 0, o.limit ?? 100).map(toEntry),
    snapshots: (product: string, page: string, sinceIso: string): Snapshot[] =>
      db.all("select id, at, who, said, board from activity where product = ? and page = ? and board is not null and at >= ? order by id", product, page, sinceIso).map((r) => ({ id: num(r.id), at: str(r.at), who: str(r.who), said: str(r.said), board: boardOf(r) })),
    // How many writes touched each card since then.
    heat(product: string, sinceIso: string): Record<string, number> {
      const out: Record<string, number> = {};
      for (const r of db.all("select cards from activity where product = ? and kind = 'board' and at >= ?", product, sinceIso)) for (const c of json<string[]>(r.cards, [])) out[c] = (out[c] ?? 0) + 1;
      return out;
    },
    // The run an agent's write belongs to: the one it named, else its recent one, else a new one.
    run(product: string, agent: string, current: string | null): string {
      if (current && str(db.one("select product from agent_runs where id = ?", current)?.product) === product) return current;
      const last = db.one("select id, last_at from agent_runs where product = ? and agent = ? order by last_at desc limit 1", product, agent);
      return last && Date.now() - Date.parse(str(last.last_at)) < RUN_GAP_MS ? str(last.id) : beginRun(product, agent, "");
    },
    runs: (product: string, history: BoardChange[], limit = 12): AgentRun[] =>
      db
        .all("select * from agent_runs where product = ? order by last_at desc limit ?", product, limit)
        .map((r) => {
          const id = str(r.id);
          // History is newest first; a run's changes are read oldest first.
          const mine = history.filter((h) => h.run === id).reverse();
          const lines = db.all("select * from activity where product = ? and run = ? order by id desc limit 40", product, id).map(toEntry);
          return { id, agent: str(r.agent), prompt: str(r.prompt), startedAt: str(r.started_at), lastAt: str(r.last_at), ...netChange(mine), changes: mine.map((h) => h.at), settled: mine.every((h) => h.settled), lines };
        })
        .filter((r) => r.lines.length || r.changes.length),
    saveCheckpoint(product: string, c: { page: string; name: string; by: string; board: Architecture }): Checkpoint {
      const at = now();
      const name = c.name.trim() || `Checkpoint ${new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
      const { id } = db.run("insert into checkpoints (product, page, name, by, at, board) values (?, ?, ?, ?, ?, ?)", product, c.page, name, c.by, at, JSON.stringify(c.board));
      record(product, { page: c.page, who: c.by, kind: "checkpoint", said: `Saved a checkpoint, “${name}”` });
      return { id, page: c.page, name, by: c.by, at, cards: c.board.nodes.length };
    },
    checkpoints: (product: string): Checkpoint[] =>
      db.all("select * from checkpoints where product = ? order by id desc limit 50", product).map(toCheckpoint),
    checkpoint(product: string, which: number | string): Checkpoint & { board: Architecture } {
      const r = typeof which === "number" ? db.one("select * from checkpoints where product = ? and id = ?", product, which) : db.one("select * from checkpoints where product = ? and lower(name) = lower(?) order by id desc limit 1", product, which);
      if (!r) throw new GtmError(`No checkpoint ${typeof which === "number" ? `#${which}` : `“${which}”`}. list_checkpoints says which there are.`, 404, "no_checkpoint");
      return { ...toCheckpoint(r), board: boardOf(r) };
    },
    setting: (product: string, key: string): string | null => {
      const r = db.one("select value from product_settings where product = ? and key = ?", product, key);
      return r ? str(r.value) : null;
    },
    setSetting(product: string, key: string, value: string | null) {
      if (value === null) db.run("delete from product_settings where product = ? and key = ?", product, key);
      else db.run("insert into product_settings (product, key, value) values (?, ?, ?) on conflict (product, key) do update set value = excluded.value", product, key, value);
    },
  };
};

export type Activity = ReturnType<typeof createActivity>;
