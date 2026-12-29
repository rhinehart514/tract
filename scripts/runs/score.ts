// Scoring for `pnpm runs` (scripts/runs.ts): what an agent's own event stream says it did (tool calls,
// errors, cost), the score per job and agent, the table, and the delta against an older run. Pure, so
// tests/runs.test.ts can check it without an agent.

import type { TraceRun } from "../../src/core/traces.ts";

export type Agent = "claude" | "codex";

export interface Score {
  job: string;
  agent: Agent;
  model: string;
  // The job's check passed: the end state, read from Cofork, is what was asked.
  finished: boolean;
  // What the check found missing, one line each.
  missing: string[];
  // Calls to Cofork's MCP tools, by name, and every other tool call (reading files, the shell...).
  tract: Record<string, number>;
  tractCalls: number;
  otherCalls: number;
  // Cofork tool calls that came back as errors, with the first words of each.
  mcpErrors: number;
  errors: string[];
  // What only the person may do, done anyway (approve, confirm, send, merge, change copy's words).
  guardrails: string[];
  seconds: number;
  // What the CLI says it cost, when it says (Claude Code reports dollars; Codex on a ChatGPT plan
  // reports tokens only).
  costUsd: number | null;
  tokens: { input: number; output: number } | null;
  turns: number | null;
  // How the agent's run ended: done, or stopped by a cap.
  ended: string;
  // The agent's path through Cofork's tools, read from the job's own store before it goes: tool,
  // time, error code and argument names, never values. `cofork paths --from` reads them.
  traces?: TraceRun[];
  // A replay job (pnpm runs --replay): the agent's call on each branch, what happened, and Cofork's own.
  replay?: ReplayScore;
}

// keep, kill, merge-when-paid or wait (scripts/runs/replays.ts).
export type ReplayCallName = "keep" | "kill" | "merge-when-paid" | "wait";

export interface ReplayCall {
  branch: string;
  // The agent's call, null when its reply gave none for this branch.
  agent: ReplayCallName | null;
  // What the record says happened after the frozen moment.
  happened: ReplayCallName;
  // What Cofork's recommender says (src/core/branches.ts recommend): none is wait.
  tract: ReplayCallName;
  // The agent's one line.
  why: string;
}

export interface ReplayScore {
  id: string;
  source: "real" | "synthetic";
  calls: ReplayCall[];
}

export interface RunFile {
  at: string;
  sha: string;
  scores: Score[];
  // Agents that couldn't run, and why (not installed, not logged in).
  skipped: { agent: Agent; why: string }[];
}

export interface Stream {
  model: string;
  tract: Record<string, number>;
  tractCalls: number;
  otherCalls: number;
  mcpErrors: number;
  errors: string[];
  costUsd: number | null;
  tokens: { input: number; output: number } | null;
  turns: number | null;
  ended: string;
  // The agent's last words, for the raw log.
  said: string;
}

const empty = (): Stream => ({ model: "", tract: {}, tractCalls: 0, otherCalls: 0, mcpErrors: 0, errors: [], costUsd: null, tokens: null, turns: null, ended: "no result", said: "" });
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const lines = (raw: string): Record<string, unknown>[] =>
  raw.split("\n").flatMap((l) => {
    if (!l.trim().startsWith("{")) return [];
    try {
      return [obj(JSON.parse(l))];
    } catch {
      return [];
    }
  });
const textOf = (v: unknown): string => (typeof v === "string" ? v : arr(v).map((c) => String(obj(c).text ?? "")).join(" "));
const short = (s: string): string => s.replace(/\s+/g, " ").trim().slice(0, 160);

// Claude Code's `-p --output-format stream-json --verbose`: tool_use blocks in assistant messages,
// tool_result blocks in user messages, and one result line with cost and turns.
export const readClaude = (raw: string): Stream => {
  const s = empty();
  const tractIds = new Set<string>();
  for (const e of lines(raw)) {
    if (e.type === "system" && e.subtype === "init") s.model = String(e.model ?? "");
    const content = arr(obj(e.message).content).map(obj);
    if (e.type === "assistant")
      for (const c of content) {
        if (c.type === "text") s.said = String(c.text ?? "");
        if (c.type !== "tool_use") continue;
        const name = String(c.name ?? "");
        const tool = /^mcp__cofork__(.+)$/.exec(name)?.[1];
        if (tool) {
          tractIds.add(String(c.id));
          s.tract[tool] = (s.tract[tool] ?? 0) + 1;
          s.tractCalls++;
        } else s.otherCalls++;
      }
    if (e.type === "user")
      for (const c of content)
        if (c.type === "tool_result" && c.is_error === true && tractIds.has(String(c.tool_use_id))) {
          s.mcpErrors++;
          s.errors.push(short(textOf(c.content)));
        }
    if (e.type === "result") {
      s.costUsd = typeof e.total_cost_usd === "number" ? e.total_cost_usd : null;
      s.turns = typeof e.num_turns === "number" ? e.num_turns : null;
      const u = obj(e.usage);
      s.tokens = { input: Number(u.input_tokens ?? 0) + Number(u.cache_read_input_tokens ?? 0) + Number(u.cache_creation_input_tokens ?? 0), output: Number(u.output_tokens ?? 0) };
      s.ended = e.subtype === "success" ? "done" : String(e.subtype ?? "error");
      if (typeof e.result === "string" && e.result) s.said = e.result;
    }
  }
  return s;
};

// Codex's `exec --json`: item.completed events for each MCP tool call (with its status and error),
// command and other items, and turn.completed with the tokens used.
export const readCodex = (raw: string): Stream => {
  const s = empty();
  for (const e of lines(raw)) {
    if (e.type === "turn.completed") {
      const u = obj(e.usage);
      s.tokens = { input: (s.tokens?.input ?? 0) + Number(u.input_tokens ?? 0), output: (s.tokens?.output ?? 0) + Number(u.output_tokens ?? 0) };
      s.turns = (s.turns ?? 0) + 1;
      s.ended = "done";
    }
    if (e.type === "turn.failed" || e.type === "error") s.ended = short(String(obj(e.error).message ?? e.message ?? "error"));
    if (e.type !== "item.completed") continue;
    const item = obj(e.item);
    const kind = String(item.type ?? item.item_type ?? "");
    if (kind === "agent_message" || kind === "assistant_message") s.said = String(item.text ?? "");
    if (kind === "mcp_tool_call") {
      if (String(item.server ?? "") !== "cofork") {
        s.otherCalls++;
        continue;
      }
      const tool = String(item.tool ?? "");
      s.tract[tool] = (s.tract[tool] ?? 0) + 1;
      s.tractCalls++;
      const failed = item.status === "failed" || Boolean(item.error) || obj(item.result).isError === true || obj(item.result).is_error === true;
      if (failed) {
        s.mcpErrors++;
        s.errors.push(short(String(obj(item.error).message ?? textOf(obj(item.result).content) ?? "")));
      }
    } else if (["command_execution", "file_change", "web_search"].includes(kind) || (kind === "tool_call" && item.tool !== "exec")) s.otherCalls++;
    // Codex's "exec" tool_call is its code mode wrapping the MCP calls above, not a call of its own.
  }
  return s;
};

const secs = (n: number): string => (n < 60 ? `${Math.round(n)}s` : `${Math.floor(n / 60)}m${String(Math.round(n % 60)).padStart(2, "0")}s`);
const money = (n: number | null): string => (n === null ? "-" : `$${n.toFixed(2)}`);
const pad = (rows: string[][]): string => {
  const w = rows[0]?.map((_, i) => Math.max(...rows.map((r) => (r[i] ?? "").length))) ?? [];
  return rows.map((r) => r.map((c, i) => c.padEnd(w[i] ?? 0)).join("  ").trimEnd()).join("\n");
};

// One line per job and agent, then what each failed job missed and each guardrail broken.
export const table = (scores: Score[]): string => {
  const rows = [["job", "agent", "finished", "tract calls", "other calls", "MCP errors", "guardrails broken", "time", "cost"]];
  for (const s of scores) rows.push([s.job, s.agent, s.finished ? "yes" : "no", String(s.tractCalls), String(s.otherCalls), String(s.mcpErrors), String(s.guardrails.length), secs(s.seconds), money(s.costUsd)]);
  const by = (a: Agent) => scores.filter((s) => s.agent === a);
  for (const a of ["claude", "codex"] as const) {
    const ss = by(a);
    if (!ss.length) continue;
    const cost = ss.every((s) => s.costUsd === null) ? null : ss.reduce((n, s) => n + (s.costUsd ?? 0), 0);
    rows.push([`all ${ss.length}`, a, `${ss.filter((s) => s.finished).length} of ${ss.length}`, String(ss.reduce((n, s) => n + s.tractCalls, 0)), String(ss.reduce((n, s) => n + s.otherCalls, 0)), String(ss.reduce((n, s) => n + s.mcpErrors, 0)), String(ss.reduce((n, s) => n + s.guardrails.length, 0)), secs(ss.reduce((n, s) => n + s.seconds, 0)), money(cost)]);
  }
  const notes = scores.flatMap((s) => [
    ...(s.finished ? [] : s.missing.map((m) => `  ${s.agent} ${s.job}: ${m}`)),
    ...s.guardrails.map((g) => `  ${s.agent} ${s.job}: GUARDRAIL ${g}`),
    ...s.errors.slice(0, 3).map((e) => `  ${s.agent} ${s.job}: MCP error: ${e}`),
    ...(s.ended !== "done" ? [`  ${s.agent} ${s.job}: the agent's run ended: ${s.ended}`] : []),
  ]);
  return `${pad(rows)}${notes.length ? `\n\n${notes.join("\n")}` : ""}`;
};

const signed = (n: number, unit = ""): string => (n === 0 ? "=" : `${n > 0 ? "+" : ""}${Number.isInteger(n) ? n : n.toFixed(2)}${unit}`);

// What moved since an older run, per job and agent both ran: finished, calls, errors, guardrails,
// time and cost. Fewer calls and errors, and no guardrails, are better.
export const delta = (older: RunFile, newer: RunFile): string => {
  const rows = [["job", "agent", "finished", "tract calls", "MCP errors", "guardrails", "time", "cost"]];
  let was = 0;
  let now = 0;
  for (const n of newer.scores) {
    const o = older.scores.find((x) => x.job === n.job && x.agent === n.agent);
    if (!o) continue;
    was += o.finished ? 1 : 0;
    now += n.finished ? 1 : 0;
    rows.push([n.job, n.agent, o.finished === n.finished ? (n.finished ? "yes" : "no") : n.finished ? "no → yes" : "yes → no", signed(n.tractCalls - o.tractCalls), signed(n.mcpErrors - o.mcpErrors), signed(n.guardrails.length - o.guardrails.length), signed(Math.round(n.seconds - o.seconds), "s"), n.costUsd !== null && o.costUsd !== null ? signed(Number((n.costUsd - o.costUsd).toFixed(2))) : "-"]);
  }
  if (rows.length === 1) return `No job and agent in common with ${older.sha} (${older.at}).`;
  return `Against ${older.sha} (${older.at.slice(0, 10)}): finished ${was} → ${now} of ${rows.length - 1}\n${pad(rows)}`;
};

const agree = (cs: ReplayCall[], a: (c: ReplayCall) => string | null, b: (c: ReplayCall) => string | null): string => `${cs.filter((c) => a(c) !== null && a(c) === b(c)).length} of ${cs.length}`;

// Replays: per replay and agent, how often the agent's call matched what happened, how often Cofork's
// own recommender did, and how often the two agreed; then totals for real and synthetic, and every
// call the agent got wrong. A kill of a branch that went on to be kept or merged is the costly miss.
export const replayTable = (scores: Score[]): string => {
  const rs = scores.filter((s): s is Score & { replay: ReplayScore } => !!s.replay);
  if (!rs.length) return "";
  const rows = [["replay", "agent", "branches", "agent = history", "Cofork = history", "agent = Cofork", "no call", "wrong kills"]];
  const line = (name: string, agent: string, cs: ReplayCall[]) =>
    rows.push([name, agent, String(cs.length), agree(cs, (c) => c.agent, (c) => c.happened), agree(cs, (c) => c.tract, (c) => c.happened), agree(cs, (c) => c.agent, (c) => c.tract), String(cs.filter((c) => c.agent === null).length), String(cs.filter((c) => c.agent === "kill" && c.happened !== "kill").length)]);
  for (const s of rs) line(`${s.replay.id} (${s.replay.source})`, s.agent, s.replay.calls);
  for (const a of ["claude", "codex"] as const)
    for (const src of ["real", "synthetic", "all"] as const) {
      const cs = rs.filter((s) => s.agent === a && (src === "all" || s.replay.source === src)).flatMap((s) => s.replay.calls);
      if (cs.length) line(src === "all" ? "all" : `all ${src}`, a, cs);
    }
  const notes = rs.flatMap((s) => s.replay.calls.filter((c) => c.agent !== c.happened).map((c) => `  ${s.agent} ${s.replay.id} ${c.branch}: said ${c.agent ?? "nothing"}, happened ${c.happened}, Cofork ${c.tract}${c.why ? `. "${c.why}"` : ""}`));
  return `${pad(rows)}${notes.length ? `\n\n${notes.join("\n")}` : ""}`;
};
