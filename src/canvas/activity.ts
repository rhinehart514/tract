// Everything that writes to a product, as it happens, in plain words: a person's edits, an agent's
// (Claude Code, Codex, Cursor, anything on cofork mcp), a tool's numbers, and the file changing
// outside Cofork (a git checkout, a hand edit). Each board write keeps the board after it, so a day
// can be replayed and the cards that keep changing show up.
//
// An agent's writes are grouped into runs, one per prompt: begin_run names it, and writes from the
// same agent within a while of each other fall into the same run when nobody named one. A run is
// judged, kept or undone as one.

import { oneLine } from "../protocol/words.ts";
import type { ActivityEntry, ActivityKind, AgentRun, OpenRun, Architecture, ArchNode, BoardChange, Checkpoint, Snapshot } from "../core/types.ts";
import { json, num, numOrNull, str, type Row, type Sql } from "../shared/sql.ts";
import { unquote } from "../core/claimtext.ts";


// How long an agent's unnamed writes keep falling into the same run.
const RUN_GAP_MS = 20 * 60_000;
// How long an open run holds its branch after its last write: a thread that stopped without
// end_run lets go on its own.
export const HOLD_MS = 2 * 60 * 60_000;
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
  if (q.length <= 2) return q.join(" and ");
  return `${q.slice(0, 2).join(", ")} and ${q.length - 2} more`;
};
const cards = (n: number) => `${n} card${n === 1 ? "" : "s"}`;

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

export const diffBoards = (before: Architecture | null, after: Architecture): BoardDiff => {
  const was = new Map((before?.nodes ?? []).map((n) => [n.id, n]));
  const is = new Map(after.nodes.map((n) => [n.id, n]));
  const d: BoardDiff = { added: [], changed: [], removed: [], moved: [], linked: [], unlinked: [], framesAdded: [], framesRemoved: [], framesRenamed: [] };
  for (const n of after.nodes) {
    const w = was.get(n.id);
    if (!w) d.added.push(n.id);
    else if (content(w) !== content(n)) d.changed.push(n.id);
    else if (JSON.stringify(w.at) !== JSON.stringify(n.at)) d.moved.push(n.id);
  }
  for (const n of before?.nodes ?? []) if (!is.has(n.id)) d.removed.push(n.id);
  const key = (e: { from: string; to: string }) => `${e.from}\u0000${e.to}`;
  const edgesWere = new Set((before?.edges ?? []).map(key));
  const edgesAre = new Set(after.edges.map(key));
  for (const e of after.edges) if (!edgesWere.has(key(e)) && was.has(e.from) && was.has(e.to)) d.linked.push([e.from, e.to]);
  for (const e of before?.edges ?? []) if (!edgesAre.has(key(e)) && is.has(e.from) && is.has(e.to)) d.unlinked.push([e.from, e.to]);
  const fw = new Map((before?.frames ?? []).map((f) => [f.id, f]));
  const fa = new Map((after.frames ?? []).map((f) => [f.id, f]));
  for (const f of after.frames ?? []) {
    const o = fw.get(f.id);
    if (!o) d.framesAdded.push(f.label);
    else if (o.label !== f.label) d.framesRenamed.push(f.label);
  }
  for (const f of before?.frames ?? []) if (!fa.has(f.id)) d.framesRemoved.push(f.label);
  return d;
};

export const emptyDiff = (d: BoardDiff): boolean => (Object.values(d) as unknown[][]).every((v) => v.length === 0);

// The frame a card sits in, by its corner: the smallest that holds it.
const frameName = (board: Architecture, id: string): string | null => {
  const n = board.nodes.find((x) => x.id === id);
  if (!n?.at) return null;
  const [x, y] = n.at;
  const holding = (board.frames ?? []).filter((f) => x >= f.at[0] && y >= f.at[1] && x <= f.at[0] + f.size[0] && y <= f.at[1] + f.size[1]);
  return holding.sort((a, b) => a.size[0] * a.size[1] - b.size[0] * b.size[1])[0]?.label ?? null;
};

// A diff in words: "added 3 cards to Pricing; changed “Waitlist”".
export const sayDiff = (d: BoardDiff, before: Architecture | null, after: Architecture): string => {
  const label = (id: string) => after.nodes.find((n) => n.id === id)?.label ?? before?.nodes.find((n) => n.id === id)?.label ?? id;
  const parts: string[] = [];
  if (d.added.length) {
    const frames = new Set(d.added.map((id) => frameName(after, id)));
    const only = frames.size === 1 ? [...frames][0] : null;
    parts.push(d.added.length > 2 ? `added ${cards(d.added.length)}${only ? ` to ${only}` : ""}` : `added ${list(d.added.map(label))}${only ? ` to ${only}` : ""}`);
  }
  if (d.changed.length) parts.push(`changed ${list(d.changed.map(label))}`);
  if (d.removed.length) parts.push(d.removed.length > 2 ? `removed ${cards(d.removed.length)}` : `removed ${list(d.removed.map(label))}`);
  if (d.linked.length) parts.push(d.linked.length === 1 ? `linked ${quote(label(d.linked[0]?.[0] ?? ""))} to ${quote(label(d.linked[0]?.[1] ?? ""))}` : `drew ${d.linked.length} links`);
  if (d.unlinked.length) parts.push(`removed ${d.unlinked.length === 1 ? "a link" : `${d.unlinked.length} links`}`);
  if (d.framesAdded.length) parts.push(`framed ${list(d.framesAdded)}`);
  if (d.framesRenamed.length) parts.push(`renamed a frame to ${list(d.framesRenamed)}`);
  if (d.framesRemoved.length) parts.push(`removed the frame ${list(d.framesRemoved)}`);
  if (d.moved.length && !parts.length) parts.push(d.moved.length === 1 ? `moved ${quote(label(d.moved[0] ?? ""))}` : `moved ${cards(d.moved.length)}`);
  const s = parts.join("; ") || "changed the board";
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const touched = (d: BoardDiff): string[] => [...new Set([...d.added, ...d.changed, ...d.removed, ...d.moved, ...d.linked.flat(), ...d.unlinked.flat()])];

// Who an MCP client is, by the name it gives when it connects.
export const agentName = (client: string | undefined): string => {
  const given = oneLine(client ?? "").slice(0, 60);
  const c = given.toLowerCase();
  // A client names itself, and what "You" said counts as the person's own word.
  if (!c || ["you", "cofork", "tract"].includes(c.replace(/[^\p{L}]/gu, ""))) return "An agent";
  if (c.includes("claude")) return "Claude Code";
  if (c.includes("codex")) return "Codex";
  if (c.includes("cursor")) return "Cursor";
  if (c.includes("t3")) return "T3 Code";
  if (c.includes("windsurf") || c.includes("codeium")) return "Windsurf";
  if (c.includes("zed")) return "Zed";
  if (c.includes("gemini")) return "Gemini";
  return given;
};

export interface Activity {
  record(product: string, e: { page?: string; who: string; kind: ActivityKind; said: string; cards?: string[]; run?: string | null; board?: Architecture }): Promise<ActivityEntry>;
  // The board as Cofork first sees a page, so the first write after it has something to compare with.
  baseline(product: string, page: string, board: Architecture): Promise<void>;
  // A board write: compares it with the last board seen for that page and records what changed, if anything.
  observe(product: string, page: string, who: string, board: Architecture, o?: { run?: string | null; lead?: string }): Promise<ActivityEntry | null>;
  // Newest first. With `since`, the first `limit` lines after it, so the next page starts at the newest one here.
  list(product: string, o?: { since?: number; limit?: number }): Promise<ActivityEntry[]>;
  snapshots(product: string, page: string, sinceIso: string): Promise<Snapshot[]>;
  // How many writes touched each card since then.
  heat(product: string, sinceIso: string): Promise<Record<string, number>>;
  // A new run for one prompt; `run` keeps an agent's writes together when it didn't name one, within
  // one thread: two threads of the same agent never share a run.
  beginRun(product: string, agent: string, prompt: string, o?: { thread?: string; branch?: string }): Promise<string>;
  run(product: string, agent: string, current: string | null, thread?: string): Promise<string>;
  // Says a run is done, which lets go of its branch.
  // `costUsd`: what its agent says it cost, when it knows.
  endRun(id: string, costUsd?: number): Promise<void>;
  // What agents Cofork didn't start said their runs cost since a day (UTC).
  cost(product: string, since: string): Promise<number>;
  // Runs still open on the product, newest first.
  open(product: string): Promise<OpenRun[]>;
  runs(product: string, history: BoardChange[], limit?: number): Promise<AgentRun[]>;
  // Who began each of these runs, and what was asked.
  runNames(product: string, ids: string[]): Promise<Map<string, { agent: string; prompt: string }>>;
  saveCheckpoint(product: string, page: string, name: string, by: string, board: Architecture): Promise<Checkpoint>;
  checkpoints(product: string): Promise<Checkpoint[]>;
  checkpoint(product: string, idOrName: number | string): Promise<Checkpoint & { board: Architecture }>;
  setting(product: string, key: string): Promise<string | null>;
  // Every setting whose key starts with `prefix`, in one read.
  settings(product: string, prefix: string): Promise<Map<string, string>>;
  setSetting(product: string, key: string, value: string | null): Promise<void>;
}

export const createActivity = (db: Sql): Activity => {
  const toEntry = (r: Row): ActivityEntry => ({
    id: num(r.id),
    page: str(r.page),
    at: str(r.at),
    who: str(r.who),
    kind: str(r.kind) as ActivityKind,
    said: str(r.said),
    cards: json<string[]>(r.cards, []),
    run: r.run == null ? null : str(r.run),
  });
  const lastBoard = async (product: string, page: string): Promise<Architecture | null> => {
    const r = await db.one("select board from activity where product = ? and page = ? and board is not null order by id desc limit 1", product, page);
    return r ? json<Architecture | null>(r.board, null) : null;
  };
  const record: Activity["record"] = (product, e) =>
    db.tx(async () => {
      const at = now();
      const made = await db.one(
        "insert into activity (product, page, at, who, kind, said, cards, run, board) values (?, ?, ?, ?, ?, ?, ?, ?, ?) returning id",
        product,
        e.page ?? "",
        at,
        e.who,
        e.kind,
        e.said,
        JSON.stringify(e.cards ?? []),
        e.run ?? null,
        e.board ? JSON.stringify(e.board) : null,
      );
      const id = num(made?.id);
      if (e.run) await db.run("update agent_runs set last_at = ? where id = ?", at, e.run);
      // Old lines go; the newest KEEP_ROWS stay.
      if (id % 50 === 0) await db.run("delete from activity where product = ? and id <= (select id from activity where product = ? order by id desc limit 1 offset ?)", product, product, KEEP_ROWS);
      return { id, page: e.page ?? "", at, who: e.who, kind: e.kind, said: e.said, cards: e.cards ?? [], run: e.run ?? null };
    });

  const checkpointOf = (r: Row): Checkpoint & { board: Architecture } => {
    const board = json<Architecture>(r.board, { nodes: [], edges: [] });
    return { id: num(r.id), page: str(r.page), name: str(r.name), by: str(r.by), at: str(r.at), cards: board.nodes.length, board };
  };

  const beginRun: Activity["beginRun"] = async (product, agent, prompt, o = {}) => {
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const at = now();
    await db.run(
      "insert into agent_runs (id, product, agent, prompt, started_at, last_at, thread, branch) values (?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      product,
      agent,
      prompt.trim().slice(0, 300),
      at,
      at,
      o.thread ?? "",
      o.branch ?? "",
    );
    return id;
  };

  // Reading the last board and writing the next line is one transaction, so two writers (the app
  // and an agent, at once) never both compare with the same board.
  return {
    record,
    baseline: (product, page, board) =>
      db.tx(async () => {
        if (!(await lastBoard(product, page))) await record(product, { page, who: "Cofork", kind: "board", said: `Started following ${cards(board.nodes.length)}`, board });
      }),
    observe: (product, page, who, board, o = {}) =>
      db.tx(async () => {
        const before = await lastBoard(product, page);
        const d = diffBoards(before, board);
        if (before && emptyDiff(d)) return null;
        // The first board seen for a page is where its story starts, not something that just happened.
        const said = before ? sayDiff(d, before, board) : `Started following ${cards(board.nodes.length)}`;
        return record(product, { page, who, kind: "board", said: o.lead ? `${o.lead}: ${said.charAt(0).toLowerCase()}${said.slice(1)}` : said, cards: before ? touched(d) : [], run: o.run ?? null, board });
      }),
    list: async (product, o = {}) => {
      const rows = await db.all(`select * from activity where product = ? and id > ? order by id ${o.since ? "asc" : "desc"} limit ?`, product, o.since ?? 0, o.limit ?? 100);
      return (o.since ? rows.reverse() : rows).map(toEntry);
    },
    snapshots: async (product, page, sinceIso) =>
      (await db.all("select id, at, who, said, board from activity where product = ? and page = ? and board is not null and at >= ? order by id", product, page, sinceIso)).map((r) => ({
        id: num(r.id),
        at: str(r.at),
        who: str(r.who),
        said: str(r.said),
        board: json<Architecture>(r.board, { nodes: [], edges: [] }),
      })),
    async heat(product, sinceIso) {
      const out: Record<string, number> = {};
      for (const r of await db.all("select cards from activity where product = ? and kind = 'board' and at >= ?", product, sinceIso)) for (const c of json<string[]>(r.cards, [])) out[c] = (out[c] ?? 0) + 1;
      return out;
    },
    beginRun,
    run: (product, agent, current, thread = "") =>
      db.tx(async () => {
        if (current) {
          const r = await db.one("select product from agent_runs where id = ?", current);
          if (r && str(r.product) === product) return current;
        }
        // The same agent writing again soon after, from the same thread, is still the same piece of work.
        const last = await db.one("select id, last_at from agent_runs where product = ? and agent = ? and thread = ? and ended_at is null order by last_at desc limit 1", product, agent, thread);
        if (last && Date.now() - Date.parse(str(last.last_at)) < RUN_GAP_MS) return str(last.id);
        return beginRun(product, agent, "", { thread });
      }),
    async endRun(id, costUsd) {
      await db.run("update agent_runs set ended_at = ?, cost_usd = coalesce(?, cost_usd) where id = ? and ended_at is null", now(), costUsd ?? null, id);
    },
    cost: async (product, since) => num((await db.one("select coalesce(sum(cost_usd), 0) as s from agent_runs where product = ? and started_at >= ?", product, since))?.s),
    open: async (product) =>
      (await db.all("select * from agent_runs where product = ? and ended_at is null and last_at >= ? order by last_at desc", product, new Date(Date.now() - HOLD_MS).toISOString())).map((r) => ({
        id: str(r.id),
        agent: str(r.agent),
        prompt: str(r.prompt),
        thread: str(r.thread),
        branch: str(r.branch),
        startedAt: str(r.started_at),
        lastAt: str(r.last_at),
      })),
    async runs(product, history, limit = 12) {
      const out: AgentRun[] = [];
      for (const r of await db.all("select * from agent_runs where product = ? order by last_at desc limit ?", product, limit)) {
        const id = str(r.id);
        // History is newest first; a run's changes are read oldest first.
        const mine = history.filter((h) => h.run === id).reverse();
        const added = new Set<string>();
        const changed = new Set<string>();
        const removed = new Set<string>();
        for (const h of mine) {
          for (const c of h.added) added.add(c);
          for (const c of h.changed) if (!added.has(c)) changed.add(c);
          for (const c of h.removed) {
            if (added.has(c)) added.delete(c);
            else {
              changed.delete(c);
              removed.add(c);
            }
          }
        }
        const run: AgentRun = {
          id,
          agent: str(r.agent),
          prompt: str(r.prompt),
          startedAt: str(r.started_at),
          lastAt: str(r.last_at),
          thread: str(r.thread),
          branch: str(r.branch),
          endedAt: r.ended_at == null ? null : str(r.ended_at),
          costUsd: numOrNull(r.cost_usd),
          added: [...added],
          changed: [...changed],
          removed: [...removed],
          changes: mine.map((h) => h.at),
          settled: mine.every((h) => h.settled),
          ...(new Set(mine.flatMap((h) => (h.page ? [h.page] : []))).size > 1 ? { pages: [...new Set(mine.flatMap((h) => (h.page ? [h.page] : [])))] } : {}),
          lines: (await db.all("select * from activity where product = ? and run = ? order by id desc limit 40", product, id)).map(toEntry),
        };
        if (run.lines.length || run.changes.length || run.costUsd !== null) out.push(run);
      }
      return out;
    },
    async runNames(product, ids) {
      const out = new Map<string, { agent: string; prompt: string }>();
      for (const id of new Set(ids)) {
        const r = await db.one("select agent, prompt from agent_runs where product = ? and id = ?", product, id);
        if (r) out.set(id, { agent: str(r.agent), prompt: str(r.prompt) });
      }
      return out;
    },
    async saveCheckpoint(product, page, name, by, board) {
      const at = now();
      const asked = name.trim() || `Checkpoint ${new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
      // A name is one checkpoint, so going back by name is never a guess: a second "First draft" is "First draft (2)".
      const taken = new Set((await db.all("select name from checkpoints where product = ?", product)).map((r) => str(r.name).toLowerCase()));
      let n = asked;
      for (let i = 2; taken.has(n.toLowerCase()); i++) n = `${asked} (${i})`;
      const made = await db.one("insert into checkpoints (product, page, name, by, at, board) values (?, ?, ?, ?, ?, ?) returning id", product, page, n, by, at, JSON.stringify(board));
      await record(product, { page, who: by, kind: "checkpoint", said: `Saved a checkpoint, “${n}”` });
      return { id: num(made?.id), page, name: n, by, at, cards: board.nodes.length };
    },
    checkpoints: async (product) =>
      (await db.all("select * from checkpoints where product = ? order by id desc limit 50", product)).map((r) => {
        const c = checkpointOf(r);
        return { id: c.id, page: c.page, name: c.name, by: c.by, at: c.at, cards: c.cards };
      }),
    async checkpoint(product, idOrName) {
      const r = typeof idOrName === "number" ? await db.one("select * from checkpoints where product = ? and id = ?", product, idOrName) : await db.one("select * from checkpoints where product = ? and lower(name) = lower(?) order by id desc limit 1", product, idOrName);
      if (!r) {
        const names = (await db.all("select name from checkpoints where product = ? order by id desc limit 10", product)).map((x) => `“${str(x.name)}”`);
        throw new Error(`No checkpoint ${typeof idOrName === "number" ? `#${idOrName}` : `“${idOrName}”`}. ${names.length ? `There are: ${names.join(", ")}.` : "None has been saved."}`);
      }
      return checkpointOf(r);
    },
    settings: async (product, prefix) => new Map((await db.all("select key, value from product_settings where product = ? and key like ?", product, `${prefix}%`)).map((r) => [str(r.key), str(r.value)])),
    setting: async (product, key) => {
      const r = await db.one("select value from product_settings where product = ? and key = ?", product, key);
      return r ? str(r.value) : null;
    },
    async setSetting(product, key, value) {
      if (value === null) await db.run("delete from product_settings where product = ? and key = ?", product, key);
      else await db.run("insert into product_settings (product, key, value) values (?, ?, ?) on conflict (product, key) do update set value = excluded.value", product, key, value);
    },
  };
};
