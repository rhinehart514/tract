// What a person asks Claude. There is no model inside Tract: a person files a request
// about a selection (cards, copy, or the whole product). Either Tract starts a local
// agent for it (runner.ts) or any agent connected over MCP picks it up. Asking the
// same thing twice while the first is still on its way returns the first, and a
// request left running when Tract stopped goes back to waiting with its steps, so any agent can carry on.

import type { AgentRequest, Made, Presence, Step, StepKind } from "../core/types.ts";
import { redact } from "../core/workask.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, numOrNull, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";

export interface AgentRequests {
  file(product: string, selection: string[], instruction: string, asked?: string): Promise<AgentRequest>;
  // After a restart: anything still marked running has no agent any more. It waits for the next one, with
  // the steps it got to; how many do.
  recover(): Promise<number>;
  get(id: number): Promise<AgentRequest>;
  list(product?: string, status?: AgentRequest["status"]): Promise<AgentRequest[]>;
  start(id: number, agent: string): Promise<AgentRequest>;
  // The step it's on, in plain words, kept with what's known about it. Says which row it was (0: none).
  progress(id: number, text: string, detail?: StepDetail): Promise<number>;
  // A step that isn't what it's doing now: what the person told it, what an outside agent reports.
  addStep(id: number, says: string, detail: StepDetail): Promise<number>;
  endStep(id: number, n: number, end: { output?: string; ms?: number; blocked?: boolean; outside?: boolean }): Promise<void>;
  steps(id: number): Promise<Step[]>;
  // show_working: what an agent is doing on a request and the cards it's on now, open or running.
  working(id: number, on: string[], doing: string): Promise<AgentRequest>;
  // show_working without a request: a short-lived line per product and agent, and the fresh ones.
  present(product: string, who: string, on: string[], doing: string): Promise<void>;
  presence(product: string, freshMs?: number): Promise<Presence[]>;
  resolve(id: number, response: string, agent?: string): Promise<AgentRequest>;
  // A proposal or board change made for a request. While Tract's own run is on it, the change is a
  // step of that run and the run's end closes it; an open request (an agent over MCP) is answered by it.
  attach(id: number, note: string, agent?: string): Promise<AgentRequest>;
  // resolve_agent_request: answers an open request. During Tract's own run it's kept as the answer
  // the run falls back on, and the run's end closes it.
  answer(id: number, response: string, agent?: string): Promise<AgentRequest>;
  fail(id: number, reason: string): Promise<AgentRequest>;
  cancel(id: number): Promise<void>;
  exists(id: number): Promise<boolean>;
  // What a run cost, how long it took and on which model, added to what it had. Kept whatever its status.
  spent(id: number, run: { costUsd: number | null; durationMs: number | null; model: string; tokens?: number | null }): Promise<void>;

  // ---- steering (src/env/runs.ts)
  // Stops an open or running one where it is, keeping its place.
  pause(id: number, by: string): Promise<AgentRequest>;
  // A paused, answered or failed one goes on: open again, or still its outside agent's.
  reopen(id: number): Promise<AgentRequest>;
  // New words from the person, added to what it was asked.
  tell(id: number, words: string): Promise<AgentRequest>;
  // A second run from the same point, with its own words. The first carries on.
  branch(id: number, words: string): Promise<AgentRequest>;
  // Gives it to a named agent or "anyone". A session is only good for the agent that had it.
  give(id: number, to: string): Promise<AgentRequest>;
  keep(id: number, what: Partial<Pick<AgentRequest, "session" | "fork" | "sessionCost" | "allowFrom" | "holder">>): Promise<void>;
  // An outside agent takes it: null when somebody else has it.
  take(id: number, key: string, agent: string): Promise<AgentRequest | null>;
  // Its holder was heard from: it keeps it for another hour.
  heard(id: number): Promise<void>;
  made(id: number, made: Made[]): Promise<void>;
  // What it has drawn so far, for whoever is watching. Only while it runs.
  sketch(id: number, text: string): Promise<void>;
  // The running one an outside agent holds, when it holds exactly one here.
  heldBy(key: string, product: string): Promise<AgentRequest | null>;
  queue(id: number, repo: string): Promise<void>;
  // Those waiting their turn, first asked first.
  queued(): Promise<AgentRequest[]>;
  unqueue(id: number): Promise<void>;
  // Open work, in the order it was last offered.
  offered(product: string): Promise<(AgentRequest & { offer: number })[]>;
  // Whether this is the process that serves the app: it called recover, so it starts what's queued.
  serving(): boolean;
}
export interface StepDetail {
  kind: StepKind;
  tool?: string | undefined;
  input?: string | undefined;
  output?: string | undefined;
  outside?: boolean | undefined;
}

// An outside agent that says nothing for this long has let go.
export const HELD_MS = 3_600_000;
export const quiet = (r: Pick<AgentRequest, "holder" | "heardAt" | "status">, now = Date.now()): boolean => r.status === "running" && Boolean(r.holder) && Date.parse(`${(r.heardAt ?? "").replace(" ", "T")}Z`) + HELD_MS < now;

const toRequest = (r: Row): AgentRequest => ({
  id: num(r.id),
  product: str(r.product),
  branch: str(r.branch),
  selection: json<string[]>(r.selection, []),
  instruction: str(r.instruction),
  asked: str(r.asked) || str(r.instruction),
  status: str(r.status) as AgentRequest["status"],
  progress: str(r.progress),
  steps: json<string[]>(r.steps, []),
  on: json<string[]>(r.working_on, []),
  agent: str(r.agent),
  response: str(r.response),
  createdAt: str(r.created_at),
  doneAt: strOrNull(r.done_at),
  costUsd: numOrNull(r.cost_usd),
  durationMs: numOrNull(r.duration_ms),
  model: str(r.model),
  tokens: numOrNull(r.tokens),
  parent: numOrNull(r.parent),
  session: str(r.session),
  fork: num(r.fork) === 1,
  sessionCost: num(r.session_cost),
  allowFrom: num(r.allow_from),
  words: str(r.words),
  assignee: str(r.assignee),
  holder: str(r.holder),
  heardAt: strOrNull(r.heard_at),
  pausedBy: str(r.paused_by),
  made: json<Made[]>(r.made, []),
  queued: str(r.queued_repo),
  sketch: str(r.sketch),
});
const toStep = (r: Row): Step => ({ n: num(r.n), at: str(r.at), kind: str(r.kind) as StepKind, says: str(r.says), tool: str(r.tool), input: str(r.input), output: str(r.output), ms: numOrNull(r.ms), outside: num(r.outside) === 1 });

// How long a line from show_working (without a request) stays on the board after the agent last said it.
export const PRESENCE_MS = 2 * 60_000;
// What a Gmail draft is asked for as (src/app.ts, the app's copy panel).
export const GMAIL_ASKED = "Put it in Gmail drafts";
const live = (r: AgentRequest) => r.status === "open" || r.status === "running";
// Everything a step keeps is clipped and has its secrets taken out before it's stored.
const MOST_INPUT = 600;
const MOST_OUTPUT = 1500;
const MOST_ROWS = 500;
const kept = (s: string | undefined, most: number) => ((t) => (t.length > most ? `${t.slice(0, most - 1)}…` : t))(redact(s ?? ""));
// A run's step log: every step in order, a repeat of the last one isn't logged twice.
const MAX_STEPS = 200;
const withStep = (steps: string[], step: string) => (steps.at(-1) === step ? steps : [...steps, step].slice(-MAX_STEPS));

export const createAgentRequests = (db: Sql): AgentRequests => {
  let serving = false;
  const row = async (id: number, says: string, d: StepDetail): Promise<number> => {
    const last = await db.one("select n, kind, says, tool, input from agent_steps where request = ? order by n desc limit 1", id);
    const step = { kind: d.kind, says: says.slice(0, 200), tool: (d.tool ?? "").slice(0, 100), input: kept(d.input, MOST_INPUT) };
    // Said twice in a row, it's kept once.
    if (last && str(last.kind) === step.kind && str(last.says) === step.says && str(last.tool) === step.tool && str(last.input) === step.input && !d.output) return num(last.n);
    const n = num(last?.n ?? 0) + 1;
    if (n > MOST_ROWS) return 0;
    await db.run("insert into agent_steps (request, n, kind, says, tool, input, output, outside) values (?, ?, ?, ?, ?, ?, ?, ?)", id, n, step.kind, step.says, step.tool, step.input, kept(d.output, MOST_OUTPUT), d.outside ? 1 : 0);
    return n;
  };
  const get = async (id: number): Promise<AgentRequest> => {
    const r = await db.one("select * from agent_requests where id = ?", id);
    if (!r) throw new GtmError(`No request ${id}.`, 404, "unknown_request");
    return toRequest(r);
  };
  // Each read-then-write is one transaction: two at once (two clicks, the app and an agent) can't
  // both pass the check, as they couldn't when every call ran to the end before the next.
  const close = async (id: number, response: string, agent?: string) => {
    await db.run("update agent_requests set status = 'done', done_at = tract_now(), response = ?, progress = '', agent = coalesce(nullif(?, ''), agent) where id = ?", response, agent ?? "", id);
    return get(id);
  };
  return {
    get,
    file: (product, selection, instruction, asked = "") =>
      db.tx(async () => {
        const sel = JSON.stringify(selection);
        const same = await db.one("select id from agent_requests where product = ? and selection = ? and instruction = ? and status in ('open', 'running', 'paused') order by id desc limit 1", product, sel, instruction.trim());
        if (same) return get(num(same.id));
        const made = await db.one("insert into agent_requests (product, branch, selection, instruction, asked) values (?, 'production', ?, ?, ?) returning id", product, sel, instruction.trim(), asked.trim());
        return get(num(made?.id));
      }),
    recover: () =>
      db.tx(async () => {
        serving = true;
        // A Gmail draft may already be there, and a code change keeps its own state: done twice they'd be two.
        await db.run("update agent_requests set status = 'failed', done_at = tract_now(), progress = '', working_on = '[]', response = 'Tract stopped while this was being worked on. Ask again.' where status = 'running' and (asked = ? or id in (select request from code_changes where request is not null))", GMAIL_ASKED);
        // An outside agent's process didn't stop with Tract's, so what it holds stays its own.
        return (await db.run("update agent_requests set status = 'open', progress = '', working_on = '[]' where status = 'running' and holder = ''")).changes;
      }),
    async list(product, status) {
      // Narrowed before the limit, so a busy product's requests never push another's off the list.
      return (await db.all("select * from agent_requests where (? = '' or product = ?) and (? = '' or status = ?) order by id desc limit 200", product ?? "", product ?? "", status ?? "", status ?? "")).map(toRequest);
    },
    start: (id, agent) =>
      db.tx(async () => {
        if ((await get(id)).status !== "open") throw new GtmError("Someone is already on it.", 409, "taken");
        await db.run("update agent_requests set status = 'running', agent = ?, progress = 'Starting', holder = '', queued_repo = '' where id = ?", agent, id);
        return get(id);
      }),
    // The current step, and the step log (a repeat of the last step isn't logged twice).
    progress: (id, text, detail) =>
      db.tx(async () => {
        const r = await get(id);
        if (r.status !== "running") return 0;
        const step = text.slice(0, 200);
        await db.run("update agent_requests set progress = ?, steps = ? where id = ?", step, JSON.stringify(withStep(r.steps, step)), id);
        return row(id, step, detail ?? { kind: step === "Thinking" ? "thinking" : step.startsWith("Blocked") ? "blocked" : "tool" });
      }),
    addStep: (id, says, detail) =>
      db.tx(async () => {
        await get(id);
        return row(id, says, detail);
      }),
    async endStep(id, n, end) {
      await db.run("update agent_steps set output = coalesce(?, output), ms = coalesce(?, ms), kind = coalesce(?, kind), outside = greatest(outside, ?) where request = ? and n = ?", end.output === undefined ? null : kept(end.output, MOST_OUTPUT), end.ms === undefined ? null : Math.round(end.ms), end.blocked ? "blocked" : null, end.outside ? 1 : 0, id, n);
    },
    steps: async (id) => (await db.all("select * from agent_steps where request = ? order by n", id)).map(toStep),
    // Open or running: an agent over MCP answers an open request without starting it, and its cursor
    // still says where it is. The step goes in the log as progress's does.
    working: (id, on, doing) =>
      db.tx(async () => {
        const r = await get(id);
        if (!live(r)) throw new GtmError("That request is already answered.", 409, "answered");
        const step = doing.slice(0, 200);
        await db.run("update agent_requests set progress = ?, steps = ?, working_on = ? where id = ?", step, JSON.stringify(withStep(r.steps, step)), JSON.stringify(on), id);
        return get(id);
      }),
    async present(product, who, on, doing) {
      await db.run(
        "insert into agent_presence (product, who, cards, doing, at) values (?, ?, ?, ?, ?) on conflict (product, who) do update set cards = excluded.cards, doing = excluded.doing, at = excluded.at",
        product,
        who,
        JSON.stringify(on),
        doing.slice(0, 200),
        new Date().toISOString(),
      );
    },
    async presence(product, freshMs = PRESENCE_MS) {
      const since = new Date(Date.now() - freshMs).toISOString();
      return (await db.all("select * from agent_presence where product = ? and at >= ? order by at desc", product, since)).map((r) => ({ who: str(r.who), on: json<string[]>(r.cards, []), doing: str(r.doing), at: str(r.at) }));
    },
    resolve: (id, response, agent) =>
      db.tx(async () => {
        if (!live(await get(id))) throw new GtmError("Already answered.", 409, "answered");
        return close(id, response, agent);
      }),
    attach: (id, note, agent) =>
      db.tx(async () => {
        const r = await get(id);
        if (r.status === "open") return close(id, note, agent);
        // A later change by an agent that already answered stays on the board; the answer stands.
        if (r.status !== "running") return r;
        await db.run("update agent_requests set steps = ? where id = ?", JSON.stringify(withStep(r.steps, note.slice(0, 200))), id);
        return get(id);
      }),
    answer: (id, response, agent) =>
      db.tx(async () => {
        const r = await get(id);
        if (r.status === "open") return close(id, response, agent);
        if (r.status !== "running") throw new GtmError("Already answered.", 409, "answered");
        await db.run("update agent_requests set response = ? where id = ?", response, id);
        return get(id);
      }),
    fail: (id, reason) =>
      db.tx(async () => {
        if (!live(await get(id))) return get(id);
        await db.run("update agent_requests set status = 'failed', done_at = tract_now(), response = ?, progress = '' where id = ?", reason.slice(0, 1000), id);
        return get(id);
      }),
    exists: async (id) => Boolean(await db.one("select 1 from agent_requests where id = ?", id)),
    async spent(id, run) {
      // Null stays null only while nothing has ever been known.
      const ms = run.durationMs === null ? null : Math.round(run.durationMs);
      const tokens = run.tokens ?? null;
      await db.run("update agent_requests set cost_usd = case when ?::double precision is null then cost_usd else coalesce(cost_usd, 0) + ? end, duration_ms = case when ?::bigint is null then duration_ms else coalesce(duration_ms, 0) + ? end, tokens = case when ?::bigint is null then tokens else coalesce(tokens, 0) + ? end, model = ? where id = ?", run.costUsd, run.costUsd, ms, ms, tokens, tokens, run.model, id);
    },
    async cancel(id) {
      await get(id);
      await db.tx(async () => {
        if ((await db.run("delete from agent_requests where id = ? and status in ('open', 'running', 'paused', 'failed')", id)).changes) await db.run("delete from agent_steps where request = ?", id);
      });
    },
    pause: (id, by) =>
      db.tx(async () => {
        const r = await get(id);
        if (!live(r)) throw new GtmError(r.status === "paused" ? "It's already paused." : "It has finished, so there's nothing to pause.", 409, "answered");
        // Paused before it ever started, nobody but a person can set it going: that would be starting it.
        await db.run("update agent_requests set status = 'paused', progress = '', working_on = '[]', queued_repo = '', paused_by = ? where id = ?", r.status === "running" ? by : "", id);
        return get(id);
      }),
    reopen: (id) =>
      db.tx(async () => {
        const r = await get(id);
        if (r.status === "running" || r.status === "open") return r;
        await db.run("update agent_requests set status = ?, response = '', done_at = null, paused_by = '', heard_at = case when holder = '' then heard_at else tract_now() end where id = ?", r.holder ? "running" : "open", id);
        return get(id);
      }),
    tell: (id, words) =>
      db.tx(async () => {
        const r = await get(id);
        await db.run("update agent_requests set words = ? where id = ?", [r.words, words].filter(Boolean).join("\n").slice(-4000), id);
        await row(id, "You said something new", { kind: "told", output: words });
        return get(id);
      }),
    branch: (id, words) =>
      db.tx(async () => {
        const r = await get(id);
        const made = await db.one(
          "insert into agent_requests (product, branch, selection, instruction, asked, steps, parent, session, fork, session_cost, words) values (?, 'production', ?, ?, ?, ?, ?, ?, ?, ?, ?) returning id",
          r.product, JSON.stringify(r.selection), r.instruction, words.slice(0, 300), JSON.stringify(r.steps), id, r.session ?? "", r.session ? 1 : 0, r.sessionCost ?? 0, [r.words, words].filter(Boolean).join("\n").slice(-4000),
        );
        const n = num(made?.id);
        await db.run("insert into agent_steps (request, n, at, kind, says, tool, input, output, ms, outside) select ?, n, at, kind, says, tool, input, output, ms, outside from agent_steps where request = ?", n, id);
        await row(n, `Forked from work ${id}`, { kind: "told", output: words });
        return get(n);
      }),
    give: (id, to) =>
      db.tx(async () => {
        const r = await get(id);
        const same = r.agent.toLowerCase() === to.toLowerCase();
        await db.run("update agent_requests set assignee = ?, holder = '', queued_repo = '', session = ?, fork = ?, offer = nextval('agent_offers') where id = ?", to, same ? (r.session ?? "") : "", same && r.fork ? 1 : 0, id);
        await row(id, to === "anyone" ? "Given to whoever connects next" : `Given to ${to}`, { kind: "told" });
        return get(id);
      }),
    async keep(id, what) {
      await db.run("update agent_requests set session = coalesce(?, session), fork = coalesce(?, fork), session_cost = coalesce(?, session_cost), allow_from = coalesce(?, allow_from), holder = coalesce(?, holder) where id = ?", what.session ?? null, what.fork === undefined ? null : what.fork ? 1 : 0, what.sessionCost ?? null, what.allowFrom ?? null, what.holder ?? null, id);
    },
    take: (id, key, agent) =>
      db.tx(async () => {
        const r = await get(id);
        if (!(r.status === "open" || (r.status === "running" && (r.holder === key || quiet(r))))) return null;
        await db.run("update agent_requests set status = 'running', holder = ?, agent = ?, heard_at = tract_now(), progress = 'Taken', queued_repo = '' where id = ?", key, agent, id);
        return get(id);
      }),
    async heard(id) {
      await db.run("update agent_requests set heard_at = tract_now() where id = ?", id);
    },
    made: (id, made) =>
      db.tx(async () => {
        const r = await get(id);
        const all = [...(r.made ?? []), ...made.filter((m) => !r.made?.some((x) => x.at === m.at))].slice(-200);
        await db.run("update agent_requests set made = ? where id = ?", JSON.stringify(all), id);
      }),
    async sketch(id, text) {
      await db.run("update agent_requests set sketch = ? where id = ? and status = 'running'", text, id);
    },
    async heldBy(key, product) {
      const rs = await db.all("select * from agent_requests where holder = ? and product = ? and status = 'running' limit 2", key, product);
      return rs.length === 1 && rs[0] ? toRequest(rs[0]) : null;
    },
    async queue(id, repo) {
      await db.run("update agent_requests set queued_repo = ?, queued_n = nextval('agent_offers') where id = ? and status = 'open'", repo, id);
    },
    queued: async () => (await db.all("select * from agent_requests where status = 'open' and queued_repo <> '' order by queued_n")).map(toRequest),
    async unqueue(id) {
      await db.run("update agent_requests set queued_repo = '' where id = ?", id);
    },
    offered: async (product) => (await db.all("select * from agent_requests where product = ? and (status = 'open' or (status = 'running' and holder <> '')) order by offer", product)).map((r) => ({ ...toRequest(r), offer: num(r.offer) })),
    serving: () => serving,
  };
};
