// The local agent adapter: when a person files a request, Tract starts the Claude
// Code CLI headless to answer it. The agent gets Tract's MCP tools, read-only access
// to the product repo, and the read-only tools of the connectors the person turned
// on for this product. Nothing else: no shell, no edits, no web, and the person's
// own Claude settings don't apply (restricted mode, anything unnamed is denied).
// It can propose a branch, record finds and numbers, and resolve the request; it
// can never merge, approve or send. Without the CLI, requests wait for any agent
// connected over MCP.

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { AgentRequest } from "../core/types.ts";
import type { Connectors, Discovered } from "../signal/connectors.ts";
import type { AgentRequests } from "./requests.ts";
import { startSteps } from "../mcp/prompts.ts";

const CLI = fileURLToPath(new URL("../cli.ts", import.meta.url));
const LIMIT_MS = 6 * 60 * 1000;

// The read and propose tools an agent needs for the map. Nothing that sends.
const TOOLS = ["get_architecture", "get_offer", "get_signals", "get_coherence_alerts", "propose_architecture", "link_evidence", "add_signal", "record_reading", "write_brief", "get_assets", "suggest_asset", "propose_fact_change", "resolve_agent_request"];

// Tool calls, said plainly, for the agent bar.
const SAYS: Record<string, string> = {
  get_architecture: "Reading the board",
  get_offer: "Reading the offer and claims",
  get_signals: "Looking at finds",
  get_coherence_alerts: "Checking alerts",
  ToolSearch: "Getting ready",
  propose_architecture: "Writing suggestions",
  link_evidence: "Linking proof",
  add_signal: "Saving a find",
  record_reading: "Putting a number on the map",
  write_brief: "Saving the next step",
  get_assets: "Reading your copy",
  suggest_asset: "Suggesting new words",
  propose_fact_change: "Suggesting a fix to the fact",
  resolve_agent_request: "Wrapping up",
  Read: "Reading the code",
  Grep: "Searching the code",
  Glob: "Looking through the repo",
};

// The conversation so far, oldest first, so a follow-up means what the person meant.
const historyOf = (earlier: AgentRequest[]): string[] =>
  earlier.length ? ["This continues a conversation. Earlier, oldest first:", ...earlier.map((e) => `- They asked: ${e.instruction}\n  You answered: ${e.response || e.status}`)] : [];

const toolsNote = (open: Discovered[]): string[] =>
  open.length
    ? [
        `You can read these connected tools: ${open.map((c) => c.label).join(", ")}. Only their read tools are allowed. Use them when the request needs real numbers or what people said.`,
        'For a number that measures a node on the map (visits to a page, signups from a listing), call record_reading with the node id, a short label like "Visits", the value, the period like "last 7 days", and the tool\'s name as source.',
        "For something notable, call add_signal with the tool's name as source_name. Quote at most one line of anyone's message, and never record an email address of someone who didn't write to the product.",
      ]
    : [];

const promptFor = (r: AgentRequest, earlier: AgentRequest[], open: Discovered[]): string =>
  [
    `You are answering a request filed from the Tract app for product "${r.product}" (request id ${r.id}).`,
    ...historyOf(earlier),
    `Request: ${r.instruction}`,
    r.selection.length ? `The person selected these node ids on the map: ${r.selection.join(", ")}.` : "The person had nothing selected: the whole map is in scope.",
    `Start from branch "${r.branch}". Call get_architecture for it, and get_offer and get_signals if they help.`,
    "The current directory is the product's repo. Read code only to ground what the product really does. A fact proven only by a README or doc is a promise, not proof: before advising outreach, a launch or a payment, check the code really does it, and if it doesn't, say so and advise building or testing that first.",
    ...toolsNote(open),
    "Answer by calling propose_architecture once with the whole changed architecture, a short new branch name (lowercase-with-dashes) and a one-sentence description in plain words.",
    `Pass request_id ${r.id} and agent "claude". Keep every node you didn't mean to change exactly as it was, including its "at". Leave "at" out on new nodes. Mark anything that doesn't exist yet as status "idea".`,
    "If they asked a question, or only to pull data, answer it with resolve_agent_request and don't write a branch.",
    'If they asked why something matters or to explain the strategy, also save your read with write_brief (the node id, or "" for the whole product): at most three plain sentences on why it matters now and what is weakest.',
    'Only when they asked what to do (next, first, or whether to do something), also call write_brief with `next`: one sentence starting with a verb, on the card they asked about and on "" for the whole product. The app shows it as their next step, so it must agree with your answer. Never set `next` when they asked you to write or draft something.',
    "Public copy (homepage hero, pricing, a page, a launch post, an onboarding email, the changelog) goes in with suggest_asset: call get_assets first and suggest on the existing asset when there is one, with the card it belongs to. A reply to someone goes in the same way: suggest_asset with kind post or email, replies set to the signal ids it answers, and for an email their address as to. Never put copy into a card's description or perception.",
    "In anything the person reads, say board (not map), card (not node or block), and suggestion (not branch). Never show branch names or ids: name a card by its label, in quotes.",
    "Put each card in the column it belongs to: who (audience, or competitor for who they'd pick instead), what they want (intent), where they find you (surface, or partner for who could send them), why you (value), how they sign up (conversion, or loop for what brings the next one). A task you'd do, like calls or emails, is not a card: say it in your answer.",
    "Every reply the person reads (a branch description or an answer) is plain words, at most three short sentences. Lead with the answer.",
    `When a fact's proof changed or is gone from the code, find where the code says it now and call propose_fact_change with the fact's id, the new proof as path#phrase (words that appear in that file exactly), new wording if the code now says something different, or drop: true if the product no longer does it. Pass request_id ${r.id} and agent "claude". The person accepts it in the app. Pick a phrase that names what the code does and survives small edits: a function, constant or route name, a string the user sees, or a comment. Never a slice of a regular expression or punctuation.`,
    "If you link proof, use link_evidence with real signal ids from get_signals. Never invent facts, numbers or customers.",
    `If no map change fits the request, call resolve_agent_request with request_id ${r.id} and one plain sentence saying why.`,
  ].join("\n");

// Starting a product from the app: Claude reads a repo and drafts its .tract file and the first board.
export interface StartRun {
  dir: string;
  status: "running" | "done" | "failed";
  step: string;
  error: string;
}

// The step a Gmail run records once Gmail itself confirmed the draft.
export const SAVED_IN_GMAIL = "Draft saved in Gmail";

export interface AgentRunner {
  name: string;
  run(request: AgentRequest, repo: string): void;
  stop(id: number): void;
  start(dir: string): StartRun;
  starting(dir: string): StartRun | null;
  // Puts an approved email in Gmail Drafts: the run may use Gmail's create-draft tool and nothing else.
  mail(request: AgentRequest, repo: string): void;
}

// The only tools a start needs: read the repo, write the draft, propose the board.
const START_TOOLS = ["list_products", "get_portfolio", "start_product", "get_architecture", "propose_architecture"];

export const createAgentRunner = (requests: AgentRequests, connectors: Connectors, dbPath: string, bin = "claude"): AgentRunner | null => {
  if (spawnSync(bin, ["--version"], { stdio: "ignore" }).status !== 0) return null;
  const running = new Map<number, ChildProcess>();
  const starts = new Map<string, StartRun>();
  const stopped = new Set<number>();
  const mcp = JSON.stringify({
    mcpServers: {
      tract: {
        command: process.execPath,
        args: [CLI, "mcp"],
        env: { TRACT_DB: dbPath },
      },
    },
  });

  const spawnFor = (request: AgentRequest, repo: string, open: Discovered[]): ChildProcess => {
    const earlier = requests
      .list(request.product)
      .filter((e) => e.id < request.id && (e.status === "done" || e.status === "failed"))
      .slice(0, 6)
      .reverse();
    return spawn(
      bin,
      [
        "-p",
        promptFor(request, earlier, open),
        "--output-format",
        "stream-json",
        "--verbose",
        // Restricted: the person's own settings and allow rules don't apply. dontAsk:
        // any tool not named below is denied. Built-ins are only the three readers.
        "--restricted",
        "--permission-mode",
        "dontAsk",
        "--tools",
        "Read,Grep,Glob",
        ...(open.length ? [] : ["--strict-mcp-config"]),
        "--mcp-config",
        mcp,
        "--allowedTools",
        ...TOOLS.map((t) => `mcp__tract__${t}`),
        ...open.flatMap((c) => c.reads),
        "Read",
        "Grep",
        "Glob",
        "--no-session-persistence",
      ],
      {
        cwd: repo,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, TRACT_DB: dbPath },
      },
    );
  };

  const labelOf = (tool: string, open: Discovered[]): string => {
    const said = SAYS[tool.replace("mcp__tract__", "")];
    if (said) return said;
    const c = open.find((x) => x.reads.includes(tool));
    return c ? `Reading ${c.label}` : "Working";
  };

  return {
    name: "claude",
    run(request, repo) {
      requests.start(request.id, "claude");
      stopped.delete(request.id);
      void connectors
        .granted(request.product, repo)
        .then((open) => {
          if (stopped.has(request.id)) return;
          if (open.length) requests.progress(request.id, `Opening ${open.map((c) => c.label).join(", ")}`);
          watch(request, spawnFor(request, repo, open), open);
        })
        .catch((e: unknown) => requests.fail(request.id, e instanceof Error ? e.message : String(e)));
    },
    mail(request, repo) {
      requests.start(request.id, "claude");
      stopped.delete(request.id);
      void connectors
        .mailDraft(repo)
        .then((tool) => {
          if (stopped.has(request.id)) return;
          if (!tool) return requests.fail(request.id, "Gmail isn't connected to Claude. Connect it at claude.ai/settings/connectors, then try again.");
          requests.progress(request.id, "Opening Gmail");
          const child = spawn(
            bin,
            [
              "-p",
              `${request.instruction}\nCall ${tool} exactly once with these values, then call mcp__tract__resolve_agent_request with request_id ${request.id} and one line saying the draft is in Gmail Drafts. Never send anything.`,
              "--output-format",
              "stream-json",
              "--verbose",
              "--restricted",
              "--permission-mode",
              "dontAsk",
              "--tools",
              "",
              "--mcp-config",
              mcp,
              "--allowedTools",
              tool,
              "mcp__tract__resolve_agent_request",
              "--no-session-persistence",
            ],
            { cwd: repo, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, TRACT_DB: dbPath } },
          );
          watch(request, child, [], tool);
        })
        .catch((e: unknown) => requests.fail(request.id, e instanceof Error ? e.message : String(e)));
    },
    stop(id) {
      stopped.add(id);
      running.get(id)?.kill("SIGTERM");
    },
    start(dir) {
      const was = starts.get(dir);
      if (was?.status === "running") return was;
      const s: StartRun = { dir, status: "running", step: "Reading the repo", error: "" };
      starts.set(dir, s);
      const child = spawn(
        bin,
        [
          "-p",
          `${startSteps(dir)}\nWhen the board is proposed, stop: the person is already looking at the app, so skip open_board and answer in one line.`,
          "--output-format",
          "stream-json",
          "--verbose",
          "--restricted",
          "--permission-mode",
          "dontAsk",
          "--tools",
          "Read,Grep,Glob",
          "--strict-mcp-config",
          "--mcp-config",
          mcp,
          "--allowedTools",
          ...START_TOOLS.map((t) => `mcp__tract__${t}`),
          "Read",
          "Grep",
          "Glob",
          "--no-session-persistence",
        ],
        { cwd: dir, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, TRACT_DB: dbPath } },
      );
      const timer = setTimeout(() => child.kill("SIGTERM"), LIMIT_MS);
      let buffer = "";
      let errors = "";
      let result = "";
      child.stdout?.on("data", (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          let ev: { type?: string; result?: string; is_error?: boolean; message?: { content?: { type: string; name?: string }[] } };
          try {
            ev = JSON.parse(line) as typeof ev;
          } catch {
            continue; // not a JSON event line
          }
          if (ev.type === "result" && typeof ev.result === "string") result = ev.result;
          for (const c of ev.message?.content ?? []) {
            if (c.type !== "tool_use" || !c.name) continue;
            s.step = c.name.endsWith("start_product") ? "Writing the .tract file" : c.name.endsWith("propose_architecture") ? "Drafting the board" : c.name.startsWith("mcp__") ? "Reading the board" : "Reading the repo";
          }
        }
      });
      child.stderr?.on("data", (chunk: Buffer) => {
        errors = (errors + chunk.toString()).slice(-2000);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0) {
          s.status = "done";
          s.step = result.trim().slice(0, 300) || "Ready";
        } else {
          s.status = "failed";
          s.error = why(errors, result, code);
        }
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        s.status = "failed";
        s.error = e.message;
      });
      return s;
    },
    starting: (dir) => starts.get(dir) ?? null,
  };

  // `confirm`: a tool whose successful result is recorded as the step SAVED_IN_GMAIL, so "done"
  // can't be claimed without the tool having actually worked.
  function watch(request: AgentRequest, child: ChildProcess, open: Discovered[], confirm?: string): void {
    let callId: string | null = null;
    running.set(request.id, child);
    const timer = setTimeout(() => child.kill("SIGTERM"), LIMIT_MS);
    let buffer = "";
    let result = "";
    let errors = "";
    // The CLI's own error: a result event marked as one, or a plain line it printed.
    let said = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        let ev: {
          type?: string;
          result?: string;
          is_error?: boolean;
          subtype?: string;
          message?: { content?: { type: string; name?: string; id?: string; tool_use_id?: string; is_error?: boolean }[] };
        };
        try {
          ev = JSON.parse(line) as typeof ev;
        } catch {
          if (line.trim()) said = line.trim().slice(0, 300);
          continue; // not a JSON event line (the CLI can print plain notices)
        }
        if (ev.type === "result" && typeof ev.result === "string") result = ev.result;
        if (ev.type === "result" && ev.is_error) said = (ev.result || ev.subtype || "").trim().slice(0, 300);
        for (const c of ev.message?.content ?? []) {
          if (c.type === "tool_use" && c.name) requests.progress(request.id, labelOf(c.name, open));
          if (confirm && c.type === "tool_use" && c.name === confirm && c.id) callId = c.id;
          if (confirm && c.type === "tool_result" && callId && c.tool_use_id === callId && !c.is_error) requests.progress(request.id, SAVED_IN_GMAIL);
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
      // Stopped by the person: the request may already be gone, and there's nothing to record.
      if (stopped.has(request.id)) return;
      const now = requests.get(request.id);
      if (now.status !== "running") return; // it resolved itself through MCP
      if (signal === "SIGTERM" && !result) requests.fail(request.id, "The agent took too long and was stopped.");
      else if (code === 0 && result) requests.resolve(request.id, result.trim().slice(0, 1000));
      else requests.fail(request.id, why(errors, said || result, code ?? signal));
    });
    child.on("error", (e) => {
      if (!stopped.has(request.id)) requests.fail(request.id, e.message);
    });
  }
};

// Why an agent run failed, in a line a person can act on: what it said last, else what usually
// causes that exit, never just a number.
export const why = (stderr: string, said: string, code: number | string | null): string => {
  const last = stderr.trim().split("\n").filter((l) => l.trim()).pop()?.trim() ?? "";
  const line = last || said.trim();
  if (/api key|unauthori[sz]ed|401|log ?in|authenticat/i.test(line)) return `Claude Code isn't signed in: ${line.slice(0, 200)} Run \`claude\` in a terminal to sign in, then try again.`;
  if (/credit|quota|rate.?limit|429|overloaded|529/i.test(line)) return `Claude is out of usage or busy: ${line.slice(0, 200)}`;
  if (/ENOENT|not found|command not found/i.test(line)) return `Claude Code wasn't found: ${line.slice(0, 200)} Run \`tract doctor\`.`;
  if (line) return line.slice(0, 300);
  return `The agent stopped (exit ${code}) without saying why. Run \`tract doctor\` to check Claude Code and the MCP.`;
};
