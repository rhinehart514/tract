// What a person asks Claude. There is no model inside Tract: a person files a request
// about a selection (cards, copy, or the whole product). Either Tract starts a local
// agent for it (runner.ts) or any agent connected over MCP picks it up. Asking the
// same thing twice while the first is still on its way returns the first, and a
// request left running when Tract stopped goes back to waiting with its steps, so any agent can carry on.

import type { AgentRequest, Presence } from "../core/types.ts";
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
  progress(id: number, text: string): Promise<void>;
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
  // What a run Tract started cost, how long it took and on which model. Kept whatever its status.
  spent(id: number, run: { costUsd: number | null; durationMs: number | null; model: string }): Promise<void>;
}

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
});

// How long a line from show_working (without a request) stays on the board after the agent last said it.
export const PRESENCE_MS = 2 * 60_000;
// What a Gmail draft is asked for as (src/app.ts, the app's copy panel).
export const GMAIL_ASKED = "Put it in Gmail drafts";
const live = (r: AgentRequest) => r.status === "open" || r.status === "running";
// A run's step log: every step in order, a repeat of the last one isn't logged twice.
const MAX_STEPS = 200;
const withStep = (steps: string[], step: string) => (steps.at(-1) === step ? steps : [...steps, step].slice(-MAX_STEPS));

export const createAgentRequests = (db: Sql): AgentRequests => {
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
        const same = await db.one("select id from agent_requests where product = ? and selection = ? and instruction = ? and status in ('open', 'running') order by id desc limit 1", product, sel, instruction.trim());
        if (same) return get(num(same.id));
        const made = await db.one("insert into agent_requests (product, branch, selection, instruction, asked) values (?, 'production', ?, ?, ?) returning id", product, sel, instruction.trim(), asked.trim());
        return get(num(made?.id));
      }),
    recover: () =>
      db.tx(async () => {
        // A Gmail draft may already be there, and a code change keeps its own state: done twice they'd be two.
        await db.run("update agent_requests set status = 'failed', done_at = tract_now(), progress = '', working_on = '[]', response = 'Tract stopped while this was being worked on. Ask again.' where status = 'running' and (asked = ? or id in (select request from code_changes where request is not null))", GMAIL_ASKED);
        return (await db.run("update agent_requests set status = 'open', progress = '', working_on = '[]' where status = 'running'")).changes;
      }),
    async list(product, status) {
      // Narrowed before the limit, so a busy product's requests never push another's off the list.
      return (await db.all("select * from agent_requests where (? = '' or product = ?) and (? = '' or status = ?) order by id desc limit 200", product ?? "", product ?? "", status ?? "", status ?? "")).map(toRequest);
    },
    start: (id, agent) =>
      db.tx(async () => {
        if ((await get(id)).status !== "open") throw new GtmError("Someone is already on it.", 409, "taken");
        await db.run("update agent_requests set status = 'running', agent = ?, progress = 'Starting' where id = ?", agent, id);
        return get(id);
      }),
    // The current step, and the step log (a repeat of the last step isn't logged twice).
    progress: (id, text) =>
      db.tx(async () => {
        const r = await get(id);
        if (r.status !== "running") return;
        const step = text.slice(0, 200);
        await db.run("update agent_requests set progress = ?, steps = ? where id = ?", step, JSON.stringify(withStep(r.steps, step)), id);
      }),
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
      await db.run("update agent_requests set cost_usd = ?, duration_ms = ?, model = ? where id = ?", run.costUsd, run.durationMs, run.model, id);
    },
    async cancel(id) {
      await get(id);
      await db.run("delete from agent_requests where id = ? and status in ('open', 'running', 'failed')", id);
    },
  };
};
