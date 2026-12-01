// The local agent adapter: when a person files a request, gtm starts the Claude
// Code CLI headless to answer it. The agent gets gtm's MCP tools and read-only
// access to the product repo, nothing else: no shell, no edits, no web. It can
// propose a branch and resolve the request; it can never merge, approve or send.
// Without the CLI, requests wait for any agent connected over MCP.

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { AgentRequest } from "../core/types.ts";
import type { AgentRequests } from "./requests.ts";

const CLI = fileURLToPath(new URL("../cli.ts", import.meta.url));
const LIMIT_MS = 6 * 60 * 1000;

// The read and propose tools an agent needs for the map. Nothing that sends.
const TOOLS = ["get_architecture", "get_offer", "get_signals", "get_coherence_alerts", "propose_architecture", "link_evidence", "resolve_agent_request"];

// Tool calls, said plainly, for the agent bar.
const SAYS: Record<string, string> = {
  get_architecture: "Reading the map",
  get_offer: "Reading the offer and claims",
  get_signals: "Looking at finds",
  get_coherence_alerts: "Checking alerts",
  ToolSearch: "Getting ready",
  propose_architecture: "Writing a branch",
  link_evidence: "Linking proof",
  resolve_agent_request: "Wrapping up",
  Read: "Reading the code",
  Grep: "Searching the code",
  Glob: "Looking through the repo",
};

// The conversation so far, oldest first, so a follow-up means what the person meant.
const historyOf = (earlier: AgentRequest[]): string[] =>
  earlier.length
    ? ["This continues a conversation. Earlier, oldest first:", ...earlier.map((e) => `- They asked: ${e.instruction}\n  You answered: ${e.response || e.status}`)]
    : [];

const promptFor = (r: AgentRequest, earlier: AgentRequest[]): string =>
  [
    `You are answering a request filed from the gtm app for product "${r.product}" (request id ${r.id}).`,
    ...historyOf(earlier),
    `Request: ${r.instruction}`,
    r.selection.length ? `The person selected these node ids on the map: ${r.selection.join(", ")}.` : "The person had nothing selected: the whole map is in scope.",
    `Start from branch "${r.branch}". Call get_architecture for it, and get_offer and get_signals if they help.`,
    "The current directory is the product's repo. Read code only to ground what the product really does.",
    "Answer by calling propose_architecture once with the whole changed architecture, a short new branch name (lowercase-with-dashes) and a one-sentence description in plain words.",
    `Pass request_id ${r.id} and agent "claude". Keep every node you didn't mean to change exactly as it was, including its "at". Leave "at" out on new nodes. Mark anything that doesn't exist yet as status "idea".`,
    "If they asked a question rather than for a change, answer it with resolve_agent_request and don't write a branch.",
    "Every reply the person reads (a branch description or an answer) is plain words, at most three short sentences. Lead with the answer.",
    "If you link proof, use link_evidence with real signal ids from get_signals. Never invent facts, numbers or customers.",
    `If no map change fits the request, call resolve_agent_request with request_id ${r.id} and one plain sentence saying why.`,
  ].join("\n");

export interface AgentRunner {
  name: string;
  run(request: AgentRequest, repo: string): void;
  stop(id: number): void;
}

export const createAgentRunner = (requests: AgentRequests, dbPath: string, bin = "claude"): AgentRunner | null => {
  if (spawnSync(bin, ["--version"], { stdio: "ignore" }).status !== 0) return null;
  const running = new Map<number, ChildProcess>();
  const mcp = JSON.stringify({ mcpServers: { gtm: { command: process.execPath, args: [CLI, "mcp"], env: { GTM_DB: dbPath } } } });

  return {
    name: "claude",
    run(request, repo) {
      requests.start(request.id, "claude");
      const child = spawn(
        bin,
        [
          "-p",
          promptFor(
            request,
            requests
              .list(request.product)
              .filter((e) => e.id < request.id && (e.status === "done" || e.status === "failed"))
              .slice(0, 6)
              .reverse(),
          ),
          "--output-format",
          "stream-json",
          "--verbose",
          "--strict-mcp-config",
          "--mcp-config",
          mcp,
          "--allowedTools",
          ...TOOLS.map((t) => `mcp__gtm__${t}`),
          "Read",
          "Grep",
          "Glob",
          "--disallowedTools",
          "Bash",
          "Edit",
          "Write",
          "NotebookEdit",
          "WebFetch",
          "WebSearch",
          "Agent",
          "--no-session-persistence",
        ],
        { cwd: repo, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GTM_DB: dbPath } },
      );
      running.set(request.id, child);
      const timer = setTimeout(() => child.kill("SIGTERM"), LIMIT_MS);
      let buffer = "";
      let result = "";
      let errors = "";
      child.stdout?.on("data", (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          let ev: { type?: string; result?: string; message?: { content?: { type: string; name?: string }[] } };
          try {
            ev = JSON.parse(line) as typeof ev;
          } catch {
            continue; // not a JSON event line (the CLI can print plain notices)
          }
          if (ev.type === "result" && typeof ev.result === "string") result = ev.result;
          for (const c of ev.message?.content ?? []) {
            if (c.type === "tool_use" && c.name) requests.progress(request.id, SAYS[c.name.replace("mcp__gtm__", "")] ?? "Working");
            if (c.type === "text") requests.progress(request.id, "Thinking");
          }
        }
      });
      child.stderr?.on("data", (chunk: Buffer) => {
        errors = (errors + chunk.toString()).slice(-2000);
      });
      child.on("close", (code, signal) => {
        clearTimeout(timer);
        running.delete(request.id);
        const now = requests.get(request.id);
        if (now.status !== "running") return; // it resolved itself through MCP
        if (signal === "SIGTERM" && !result) requests.fail(request.id, "The agent took too long and was stopped.");
        else if (code === 0 && result) requests.resolve(request.id, result.trim().slice(0, 1000));
        else requests.fail(request.id, errors.trim().split("\n").pop() || `The agent stopped (exit ${code ?? signal}).`);
      });
      child.on("error", (e) => requests.fail(request.id, e.message));
    },
    stop(id) {
      running.get(id)?.kill("SIGTERM");
    },
  };
};
