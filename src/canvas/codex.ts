// Tract's own work on Codex: the same requests Claude answers (runner.ts), through the Codex CLI the
// person already has and is signed in to. It gets Tract's tools, the same ones a Claude board run gets,
// and web search, and nothing else: no shell, no files, none of the person's Codex settings or apps.
// Codex reports no cost, so each run is charged its whole cap against the day's budget and its own cost
// is kept as unknown. What it can't do (change code, Gmail, pull results, prove facts, start a product)
// is left out of `only`, and whoever asks for that is told it needs Claude Code.

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GtmError } from "../shared/errors.ts";
import type { Budget } from "./budget.ts";
import { ANSWER_SCHEMA, BOARD_SAYS, BUDGETS_USD, CLI, closed, IDEAS_LIMIT_MS, IDEAS_TOOLS, promptFor, TOOLS, verbsEnv, verbsFor, type AgentRunner } from "./runner.ts";
import type { AgentRequest } from "../core/types.ts";
import type { AgentRequests, StepDetail } from "./requests.ts";

const LIMIT_MS = 10 * 60 * 1000;
// What Codex brings of its own that a run has no use for, or that reaches this computer.
const OFF = ["shell_tool", "unified_exec", "view_image", "image_generation", "browser_use", "in_app_browser", "computer_use", "multi_agent", "plugins", "remote_plugin", "apps", "hooks", "memories", "goals", "chronicle"];
const toml = (s: string): string => JSON.stringify(s);

export const codexArgs = (o: { cwd: string; schema: string; model?: string | undefined; env: Record<string, string>; tools?: string[]; bare?: boolean }): string[] => [
  "exec",
  "--json",
  "--ephemeral",
  "--ignore-user-config",
  "--ignore-rules",
  "--skip-git-repo-check",
  "--cd",
  o.cwd,
  "--sandbox",
  "read-only",
  "--web-search",
  o.bare ? "disabled" : "live",
  "--output-schema",
  o.schema,
  ...(o.model ? ["--model", o.model] : []),
  ...OFF.flatMap((f) => ["--disable", f]),
  "-c",
  `approval_policy="never"`,
  "-c",
  `mcp_servers.tract.command=${toml(process.execPath)}`,
  "-c",
  `mcp_servers.tract.args=[${toml(CLI)},"mcp"]`,
  "-c",
  `mcp_servers.tract.env={${Object.entries(o.env).map(([k, v]) => `${k}=${toml(v)}`).join(",")}}`,
  "-c",
  `mcp_servers.tract.enabled_tools=[${(o.tools ?? TOOLS).map(toml).join(",")}]`,
  // exec never asks, so a tool that needs a yes would be refused. None of these approves or sends.
  "-c",
  `mcp_servers.tract.default_tools_approval_mode="approve"`,
  "-c",
  "mcp_servers.tract.startup_timeout_sec=60",
  "-",
];

const NOTE = "You have Tract's tools and web search here, and nothing else: you can't open the product's code, and the find_people, read_post and Reddit tools named above aren't here. Find people with web search instead, and say in your answer that the code wasn't read when that matters.";
const BARE = "You have Tract's two tools here and nothing else: no web, no files, no connected tools.";
const NEEDS = (what: string) => new GtmError(`${what} needs Claude Code on this computer. Codex can't do it from Tract yet.`, 409, "no_runner");

export interface CodexOptions {
  bin?: string;
  model?: string | undefined;
  budget?: Budget;
  budgetUsd?: number;
  limitMs?: number;
}
export const createCodexRunner = (requests: AgentRequests, store: { dir: string; sqlite: string }, opts: CodexOptions = {}): AgentRunner | null => {
  const bin = opts.bin ?? "codex";
  if (spawnSync(bin, ["--version"], { stdio: "ignore" }).status !== 0) return null;
  const running = new Map<number, ChildProcess>();
  // As in runner.ts: which start of a request is the live one. Codex can't resume here (its runs are kept
  // nowhere on this computer), so one that's gone on with starts again with its steps so far.
  const turns = new Map<number, number>();
  const ends = new Map<number, Promise<void>>();
  const next = (id: number): number => ((n) => (turns.set(id, n), n))((turns.get(id) ?? 0) + 1);

  // One run to its end: each tool it calls as it goes, then what it said last, or why it couldn't.
  const drive = ({ id, product, instruction }: AgentRequest, prompt: string, step: (s: string, detail?: StepDetail) => void): Promise<{ answer: string; error: string; ms: number; tokens: number | null }> =>
    new Promise((done) => {
      const began = Date.now();
      // A folder of its own: the product's repo is never in reach.
      const dir = mkdtempSync(join(tmpdir(), "tract-codex-"));
      const schema = join(dir, "answer.json");
      writeFileSync(schema, JSON.stringify(ANSWER_SCHEMA));
      const verbs = verbsFor(instruction);
      const child = spawn(bin, codexArgs({ cwd: dir, schema, model: opts.model, env: { TRACT_STORE: store.dir, TRACT_DB: store.sqlite, TRACT_PRODUCT: product, TRACT_TOOLS: "all", ...verbsEnv({ ...(verbs ?? { says: BOARD_SAYS }), request: id }) }, ...(verbs ? { tools: IDEAS_TOOLS } : {}), bare: closed(verbs) }), { cwd: dir, stdio: ["pipe", "pipe", "pipe"] });
      running.set(id, child);
      let buffer = "";
      let err = "";
      let said = "";
      let failed = "";
      let late = false;
      let tokens: number | null = null;
      const timer = setTimeout(() => {
        late = true;
        child.kill("SIGTERM");
      }, opts.limitMs ?? (verbs ? IDEAS_LIMIT_MS : LIMIT_MS));
      const line = (l: string) => {
        let e: { type?: string; message?: string; error?: { message?: string }; usage?: { input_tokens?: number; output_tokens?: number }; item?: { type?: string; text?: string; server?: string; tool?: string; arguments?: unknown; result?: unknown; query?: string } };
        try {
          e = JSON.parse(l) as typeof e;
        } catch {
          return;
        }
        if (e.type === "error" || e.type === "turn.failed") failed = e.error?.message ?? e.message ?? "Codex stopped.";
        if (e.type === "item.started" && e.item?.type === "mcp_tool_call") step((e.item.tool ?? "Working").replaceAll("_", " "), { kind: "tool", tool: e.item.tool, input: JSON.stringify(e.item.arguments ?? {}) });
        if (e.type === "item.started" && e.item?.type === "web_search") step("Searching the web", { kind: "tool", tool: "web_search", input: e.item.query });
        if (e.type === "item.completed" && e.item?.type === "mcp_tool_call" && e.item.result) step(`Heard back from ${(e.item.tool ?? "a tool").replaceAll("_", " ")}`, { kind: "result", tool: e.item.tool, output: JSON.stringify(e.item.result), outside: true });
        if (e.type === "item.completed" && e.item?.type === "agent_message") said = e.item.text ?? said;
        if (e.type === "turn.completed") {
          failed = "";
          if (e.usage) tokens = (tokens ?? 0) + (e.usage.input_tokens ?? 0) + (e.usage.output_tokens ?? 0);
        }
      };
      child.stdout.setEncoding("utf8").on("data", (d: string) => {
        const lines = (buffer + d).split("\n");
        buffer = lines.pop() ?? "";
        lines.forEach(line);
      });
      child.stderr.setEncoding("utf8").on("data", (d: string) => (err = (err + d).slice(-4000)));
      const end = (code: number | null, why = "") => {
        clearTimeout(timer);
        running.delete(id);
        rmSync(dir, { recursive: true, force: true });
        if (buffer) line(buffer);
        let answer: string;
        try {
          const a = JSON.parse(said) as { answer?: unknown };
          answer = typeof a.answer === "string" ? a.answer.trim() : "";
        } catch {
          answer = said.trim();
        }
        const error = late ? "The agent took too long and was stopped." : why || failed || (code ? `Codex stopped: ${err.trim().split("\n").at(-1)?.slice(0, 200) || `exit ${code}`}` : answer ? "" : "The agent finished without an answer.");
        done({ answer, error, ms: Date.now() - began, tokens });
      };
      let ended = false;
      const once = (code: number | null, why?: string) => {
        if (ended) return;
        ended = true;
        end(code, why);
      };
      child.on("error", (e) => once(1, `Codex couldn't start: ${e.message}`));
      child.on("close", (code) => once(code));
      child.stdin.on("error", () => undefined);
      child.stdin.end(prompt);
    });

  return {
    name: "codex",
    only: ["board"],
    async run(request, _repo, given) {
      try {
        await requests.start(request.id, "codex");
      } catch (e) {
        await given?.done(null);
        throw e;
      }
      const n = next(request.id);
      const live = () => turns.get(request.id) === n;
      const work = async () => {
        const grant = given ?? (opts.budget ? await opts.budget.take(request.product, "board", opts.budgetUsd ?? BUDGETS_USD.board) : null);
        if (grant && grant.cap <= 0) {
          await grant.done(null);
          await requests.fail(request.id, opts.budget?.spentWords(await opts.budget.daily()) ?? "Today's budget is spent.");
          return;
        }
        let steps: Promise<unknown> = Promise.resolve();
        try {
          if (!live()) return;
          const earlier = (await requests.list(request.product)).filter((e) => e.id < request.id && (e.status === "done" || e.status === "failed")).slice(0, 6).reverse();
          const prompt = `${promptFor(request, earlier, []).replaceAll('agent "claude"', 'agent "codex"')}\n\n${closed(verbsFor(request.instruction)) ? BARE : NOTE}`;
          const o = await drive(request, prompt, (s, detail) => {
            // A tool's answer is a row of its own, not what it's doing now.
            steps = steps.then(() => (detail?.kind === "result" ? requests.addStep(request.id, s, detail) : requests.progress(request.id, s, detail))).catch(() => undefined);
          });
          await steps;
          if (!(await requests.exists(request.id))) return;
          await requests.spent(request.id, { costUsd: null, durationMs: o.ms, model: opts.model ?? "codex", tokens: o.tokens });
          if (!live()) return;
          const r = await requests.get(request.id);
          if (r.status !== "running") return;
          const answer = o.error ? "" : o.answer || r.response;
          if (answer) await requests.resolve(request.id, answer.slice(0, 1000));
          else await requests.fail(request.id, o.error || "The agent finished without an answer.");
        } finally {
          await grant?.done(grant.cap);
        }
      };
      ends.set(request.id, work().catch((e: unknown) => requests.fail(request.id, e instanceof Error ? e.message : String(e)).then(() => undefined, () => undefined)));
    },
    stop(id) {
      next(id);
      running.get(id)?.kill("SIGTERM");
    },
    halted: (id) => ends.get(id) ?? Promise.resolve(),
    start: () => {
      throw NEEDS("Starting a product from the app");
    },
    starting: () => null,
    mail: () => Promise.reject(NEEDS("Putting an email in Gmail")),
    change: () => Promise.reject(NEEDS("Changing the product")),
    prove: () => Promise.reject(NEEDS("Proving facts")),
    collect: () => Promise.reject(NEEDS("Pulling results")),
  };
};
