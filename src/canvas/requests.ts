// What a person asks Claude. There is no model inside Tract: a person files a request
// about a selection (cards, copy, or the whole product). Either Tract starts a local
// agent for it (runner.ts) or any agent connected over MCP picks it up. Asking the
// same thing twice while the first is still on its way returns the first, and a
// request left running when Tract stopped is marked failed so it can be asked again.

import type { AgentRequest } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, numOrNull, str, type Row, type Sql } from "../shared/sql.ts";

export interface AgentRequests {
  file(product: string, selection: string[], instruction: string, asked?: string): AgentRequest;
  // After a restart: anything still marked running has no agent any more.
  recover(): number;
  get(id: number): AgentRequest;
  list(product?: string, status?: AgentRequest["status"]): AgentRequest[];
  start(id: number, agent: string): AgentRequest;
  progress(id: number, text: string): void;
  resolve(id: number, response: string, agent?: string): AgentRequest;
  fail(id: number, reason: string): AgentRequest;
  cancel(id: number): void;
  exists(id: number): boolean;
  // What a run Tract started cost, how long it took and on which model. Kept whatever its status.
  spent(id: number, run: { costUsd: number | null; durationMs: number | null; model: string }): void;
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
  agent: str(r.agent),
  response: str(r.response),
  createdAt: str(r.created_at),
  costUsd: numOrNull(r.cost_usd),
  durationMs: numOrNull(r.duration_ms),
  model: str(r.model),
});

const live = (r: AgentRequest) => r.status === "open" || r.status === "running";

export const createAgentRequests = (db: Sql): AgentRequests => {
  const get = (id: number): AgentRequest => {
    const r = db.one("select * from agent_requests where id = ?", id);
    if (!r) throw new GtmError(`No request ${id}.`, 404, "unknown_request");
    return toRequest(r);
  };
  return {
    get,
    file(product, selection, instruction, asked = "") {
      const sel = JSON.stringify(selection);
      const same = db.one("select id from agent_requests where product = ? and selection = ? and instruction = ? and status in ('open', 'running') order by id desc limit 1", product, sel, instruction.trim());
      if (same) return get(num(same.id));
      const id = db.run("insert into agent_requests (product, branch, selection, instruction, asked) values (?, 'production', ?, ?, ?)", product, sel, instruction.trim(), asked.trim()).id;
      return get(id);
    },
    recover: () => db.run("update agent_requests set status = 'failed', progress = '', response = 'Tract stopped while Claude was working on this. Ask again.' where status = 'running'").changes,
    list(product, status) {
      const rows = db.all("select * from agent_requests order by id desc limit 200").map(toRequest);
      return rows.filter((r) => (!product || r.product === product) && (!status || r.status === status));
    },
    start(id, agent) {
      if (get(id).status !== "open") throw new GtmError("Someone is already on it.", 409, "taken");
      db.run("update agent_requests set status = 'running', agent = ?, progress = 'Starting' where id = ?", agent, id);
      return get(id);
    },
    // The current step, and the step log (a repeat of the last step isn't logged twice).
    progress(id, text) {
      const r = get(id);
      if (r.status !== "running") return;
      const step = text.slice(0, 200);
      const steps = r.steps.at(-1) === step ? r.steps : [...r.steps, step].slice(-40);
      db.run("update agent_requests set progress = ?, steps = ? where id = ?", step, JSON.stringify(steps), id);
    },
    resolve(id, response, agent) {
      const r = get(id);
      if (!live(r)) throw new GtmError("Already answered.", 409, "answered");
      db.run("update agent_requests set status = 'done', response = ?, progress = '', agent = coalesce(nullif(?, ''), agent) where id = ?", response, agent ?? "", id);
      return get(id);
    },
    fail(id, reason) {
      if (!live(get(id))) return get(id);
      db.run("update agent_requests set status = 'failed', response = ?, progress = '' where id = ?", reason.slice(0, 1000), id);
      return get(id);
    },
    exists: (id) => Boolean(db.one("select 1 from agent_requests where id = ?", id)),
    spent(id, run) {
      db.run("update agent_requests set cost_usd = ?, duration_ms = ?, model = ? where id = ?", run.costUsd, run.durationMs, run.model, id);
    },
    cancel(id) {
      get(id);
      db.run("delete from agent_requests where id = ? and status in ('open', 'running', 'failed')", id);
    },
  };
};
