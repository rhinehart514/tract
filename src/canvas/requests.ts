// The agent bar. There is no model inside gtm: a person files a request against
// a selection on a branch, and any agent connected over MCP picks it up, answers
// on a branch, and resolves it. The person then compares and merges.

import type { AgentRequest } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, str, type Row, type Sql } from "../shared/sql.ts";

export interface AgentRequests {
  file(product: string, branch: string, selection: string[], instruction: string): AgentRequest;
  list(product?: string, status?: AgentRequest["status"]): AgentRequest[];
  resolve(id: number, response: string): AgentRequest;
  cancel(id: number): void;
}

const toRequest = (r: Row): AgentRequest => ({
  id: num(r.id),
  product: str(r.product),
  branch: str(r.branch),
  selection: json<string[]>(r.selection, []),
  instruction: str(r.instruction),
  status: str(r.status) as AgentRequest["status"],
  response: str(r.response),
  createdAt: str(r.created_at),
});

export const createAgentRequests = (db: Sql): AgentRequests => {
  const one = (id: number): AgentRequest => {
    const r = db.one("select * from agent_requests where id = ?", id);
    if (!r) throw new GtmError(`No request ${id}.`, 404, "unknown_request");
    return toRequest(r);
  };
  return {
    file(product, branch, selection, instruction) {
      const id = db.run("insert into agent_requests (product, branch, selection, instruction) values (?, ?, ?, ?)", product, branch, JSON.stringify(selection), instruction.trim()).id;
      return one(id);
    },
    list(product, status) {
      const rows = db.all("select * from agent_requests order by id desc limit 200").map(toRequest);
      return rows.filter((r) => (!product || r.product === product) && (!status || r.status === status));
    },
    resolve(id, response) {
      const r = one(id);
      if (r.status !== "open") throw new GtmError("Already answered.", 409, "answered");
      db.run("update agent_requests set status = 'done', response = ? where id = ?", response, id);
      return one(id);
    },
    cancel(id) {
      one(id);
      db.run("delete from agent_requests where id = ? and status = 'open'", id);
    },
  };
};
