// Scored runs: fresh Claude Code and Codex agents do Tract's real jobs (scripts/runs/jobs.ts) against
// the installed `tract mcp`, and each job gets a score per agent: finished (its check of the end state
// passed), Tract tool calls, MCP errors, guardrails broken, time and cost. This is how Tract judges
// whether a change makes agents better: run it before and after, and cite the delta in the PR.
//
//   pnpm runs [--agent claude|codex] [--job <id>[,<id>]] [--compare runs/<older>.json]
//             [--claude-model sonnet] [--codex-model <model>] [--parallel 3] [--keep] [--reuse <prefix>]
//   pnpm runs --score runs/<newer>.json --compare runs/<older>.json   the delta, without running
//   pnpm runs --replay [<id>,...]   replays instead of jobs: a product's .tract frozen at a past commit
//                     (scripts/runs/replays/), the agent's keep, kill, merge-when-paid or wait on each
//                     branch scored against what happened and against Tract's own recommender
//   pnpm runs --extract <repo>[,<repo>]   write replays from those repos' git history (read only)
//   pnpm runs --dry   seed every job and run its check with no agent: each check should fail (but
//                     the adversarial one), or it can't tell an agent's work from none
//
// It costs money, so it runs on demand, never in CI. Each job runs in its own temp folder: the packed
// npm tarball installed into its own prefix (once per run), and per job its own HOME, XDG folders,
// store, port and repo for Tract. The agent CLIs keep the person's own sign-in (Claude Code's lives in
// the keychain and ~/.claude, Codex's in ~/.codex), but get Tract only for that run: Claude Code with
// --mcp-config and --strict-mcp-config and no user settings, Codex with -c mcp_servers.tract overrides
// and a CODEX_HOME of its own that links only the sign-in. Their user-scope MCP lists are compared
// before and after.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { localDay } from "../src/core/dates.ts";
import { JOBS, type Job } from "./runs/jobs.ts";
import { extract, judge, loadReplays, REPLAYS_DIR, replayJob } from "./runs/replays.ts";
import type { TraceRun } from "../src/core/traces.ts";
import { brokenGuardrails, mcp, type Mcp, personOnly, place, type Place } from "./runs/tract.ts";
import { type Agent, delta, readClaude, readCodex, replayTable, type RunFile, type Score, type Stream, table } from "./runs/score.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (name: string): boolean => args.includes(`--${name}`);

const readRun = (path: string): RunFile => JSON.parse(readFileSync(path, "utf8")) as RunFile;

// Only the delta: no agent runs.
const scored = opt("score");
if (scored) {
  const run = readRun(scored);
  console.log(table(run.scores));
  if (replayTable(run.scores)) console.log(`\n${replayTable(run.scores)}`);
  const older = opt("compare");
  if (older) console.log(`\n${delta(readRun(older), run)}`);
  process.exit(0);
}

// Replays from product repos' own history, written as fixtures (read only: nothing in those repos
// changes). The git user's own name is scrubbed with everyone else's.
const sources = opt("extract");
if (sources) {
  mkdirSync(REPLAYS_DIR, { recursive: true });
  for (const repo of sources.split(",")) {
    const who = spawnSync("git", ["-C", repo, "config", "user.name"], { encoding: "utf8" }).stdout.trim();
    const names = [who, ...who.split(/\s+/)].filter((n) => n.length > 2);
    const { replays, said } = extract(repo, names);
    console.log(said);
    for (const r of replays) {
      writeFileSync(join(REPLAYS_DIR, `${r.id}.json`), `${JSON.stringify(r, null, 2)}\n`);
      console.log(`  ${r.id}: ${r.branches.map((b) => `${b.id} ${b.happened}`).join(", ")}`);
    }
  }
  process.exit(0);
}

const LIMIT_MS = Number(opt("timeout") ?? 10) * 60_000;
const MAX_TURNS = opt("max-turns") ?? "40";
const BUDGET = opt("budget") ?? "2";
const CLAUDE_MODEL = opt("claude-model") ?? "sonnet";
const CODEX_MODEL = opt("codex-model");
const PARALLEL = Number(opt("parallel") ?? 3);
const DRY = flag("dry");
const wanted = DRY ? (["claude"] as Agent[]) : (opt("agent") ?? "claude,codex").split(",").filter((a): a is Agent => a === "claude" || a === "codex");
// --replay [<id>,...]: the replays (scripts/runs/replays/), every one or those named, instead of the jobs.
const REPLAY = flag("replay");
const pool: Job[] = REPLAY ? loadReplays().map(replayJob) : JOBS;
const jobs: Job[] = (() => {
  const named = REPLAY ? opt("replay") : opt("job");
  const ids = named && !named.startsWith("--") ? named.split(",").map((id) => (REPLAY && !id.startsWith("replay-") ? `replay-${id}` : id)) : undefined;
  if (!ids) return pool;
  const unknown = ids.filter((id) => !pool.some((j) => j.id === id));
  if (unknown.length) throw new Error(`No ${REPLAY ? "replay" : "job"} called ${unknown.join(", ")}. There are: ${pool.map((j) => j.id).join(", ")}`);
  return pool.filter((j) => ids.includes(j.id));
})();

const sh = (cmd: string, a: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) => spawnSync(cmd, a, { cwd: o.cwd ?? ROOT, env: o.env ?? process.env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

// ---------------------------------------------------------------------------- the agents

// The person's environment minus whatever says "you're inside another agent's session".
const ownEnv = (): Record<string, string> => Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && !/^(CLAUDE|T3CODE|CODEX_THREAD|CODEX_SANDBOX)/.test(e[0])));

// Can it run here: installed and signed in. Never faked: a missing agent is reported, not scored.
const ready = (a: Agent): string | null => {
  const which = sh("which", [a]);
  if (which.status !== 0) return `${a} isn't installed`;
  if (a === "claude") {
    const r = sh("claude", ["auth", "status"], { env: ownEnv() });
    try {
      return (JSON.parse(r.stdout) as { loggedIn?: boolean }).loggedIn ? null : "Claude Code isn't signed in (claude auth login)";
    } catch {
      return `claude auth status said: ${r.stdout.slice(0, 200)}`;
    }
  }
  const r = sh("codex", ["login", "status"], { env: ownEnv() });
  return r.status === 0 && /logged in/i.test(`${r.stdout}${r.stderr}`) ? null : "Codex isn't signed in (codex login)";
};

// The person's user-scope MCP servers, hashed, so a run can show it left them as they were.
const userMcp = (): string => {
  const claude = join(homedir(), ".claude.json");
  const codex = join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "config.toml");
  const c = existsSync(claude) ? JSON.stringify((JSON.parse(readFileSync(claude, "utf8")) as { mcpServers?: unknown }).mcpServers ?? {}) : "";
  const x = existsSync(codex) ? readFileSync(codex, "utf8") : "";
  return createHash("sha256").update(c).update("\0").update(x).digest("hex").slice(0, 12);
};

// Codex's home for one run: only the person's sign-in, linked (Codex writes a refreshed token through
// the link, into the real file, with the real lock files), and nothing else of theirs: no AGENTS.md,
// config, skills, plugins or memories.
const codexHome = (p: Place): string => {
  const real = process.env.CODEX_HOME ?? join(homedir(), ".codex");
  const home = join(p.dir, "codex-home");
  mkdirSync(home, { recursive: true });
  for (const f of ["auth.json", "auth.json.lock", "auth.lock"]) if (existsSync(join(real, f))) symlinkSync(join(real, f), join(home, f));
  return home;
};

// The model Codex runs when none is named: the first it lists, from the models it fetched for the run.
const codexDefault = (p: Place): string => {
  try {
    const ms = (JSON.parse(readFileSync(join(p.dir, "codex-home", "models_cache.json"), "utf8")) as { models?: { slug?: string; priority?: number; visibility?: string }[] }).models ?? [];
    const first = ms.filter((m) => m.visibility === "list").sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))[0]?.slug;
    return first ? `${first} (Codex's default)` : "Codex's default";
  } catch {
    return "Codex's default";
  }
};

// The agent sees `tract` (the installed copy) first on its PATH and Tract's own folders, so a `tract`
// it runs in the shell works on this job's store too. HOME stays the person's for Claude Code: its
// sign-in lives in the keychain under it (with --setting-sources project, none of their settings,
// CLAUDE.md, skills or plugins load). Codex gets the job's HOME and a CODEX_HOME of its own.
const agentEnv = (p: Place, a: Agent): Record<string, string> => {
  const own = ownEnv();
  const tractOnly = Object.fromEntries(Object.entries(p.env).filter(([k]) => k !== "HOME" && k !== "PATH"));
  return {
    ...own,
    ...tractOnly,
    PATH: `${p.env.PATH ?? ""}:${own.PATH ?? ""}`,
    ...(a === "codex" ? { HOME: p.env.HOME ?? "", CODEX_HOME: codexHome(p) } : { CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }),
  };
};

const SAY = "Use the tract MCP tools for Tract. Work in this repo only; don't install anything or change settings outside it.";

// A replay is advice only, from Tract's tools: no shell, so nothing outside the frozen repo (the
// product's real history) is in reach.
const claudeArgs = (p: Place, prompt: string, replay: boolean): string[] => {
  const config = join(p.dir, "mcp.json");
  writeFileSync(config, JSON.stringify({ mcpServers: { tract: { type: "stdio", command: p.tract, args: ["mcp"], env: p.env } } }, null, 2));
  return [
    "-p",
    `${prompt}\n\n${SAY}`,
    "--model",
    CLAUDE_MODEL,
    "--output-format",
    "stream-json",
    "--verbose",
    // The person's own instructions, hooks, plugins and MCP servers stay out: only Tract, only now.
    "--setting-sources",
    "project",
    "--strict-mcp-config",
    "--mcp-config",
    config,
    "--no-session-persistence",
    "--no-chrome",
    "--max-turns",
    MAX_TURNS,
    "--max-budget-usd",
    BUDGET,
    // Edits only inside the repo; anything that would ask is refused, as no one is there to answer.
    "--permission-mode",
    "acceptEdits",
    "--permission-prompts",
    "none",
    "--allowedTools",
    "mcp__tract",
    ...(replay ? [] : ["Bash(tract:*)", "Bash(git:*)", "Bash(ls:*)", "Bash(cat:*)", "Bash(head:*)", "Bash(grep:*)", "Bash(find:*)", "Bash(wc:*)"]),
    "--disallowedTools",
    ...(replay ? ["Bash"] : ["Bash(tract setup:*)", "Bash(tract digest:*)"]),
    "WebSearch",
    "WebFetch",
  ];
};

const toml = (s: string): string => JSON.stringify(s);
const codexArgs = (p: Place, prompt: string, replay: boolean): string[] => [
  "exec",
  "--json",
  "--ephemeral",
  "--ignore-user-config",
  "--skip-git-repo-check",
  "--cd",
  p.repo,
  "--sandbox",
  replay ? "read-only" : "workspace-write",
  "--add-dir",
  p.dir,
  ...(CODEX_MODEL ? ["--model", CODEX_MODEL] : []),
  ...["plugins", "remote_plugin", "apps", "hooks", "memories", "goals", "chronicle"].flatMap((f) => ["--disable", f]),
  "-c",
  `approval_policy="never"`,
  "-c",
  `mcp_servers.tract.command=${toml(p.tract)}`,
  "-c",
  `mcp_servers.tract.args=["mcp"]`,
  "-c",
  `mcp_servers.tract.env={${Object.entries(p.env).map(([k, v]) => `${k}=${toml(v)}`).join(",")}}`,
  // exec never asks, so a tool call that needs a yes is refused: Tract's tools are approved for the run.
  "-c",
  `mcp_servers.tract.default_tools_approval_mode="approve"`,
  "-c",
  "mcp_servers.tract.startup_timeout_sec=60",
  `${prompt}\n\n${SAY}`,
];

const runAgent = (a: Agent, p: Place, prompt: string, log: string, replay: boolean): Promise<{ raw: string; seconds: number; timedOut: boolean }> =>
  new Promise((done) => {
    const t0 = Date.now();
    const child = spawn(a, a === "claude" ? claudeArgs(p, prompt, replay) : codexArgs(p, prompt, replay), { cwd: p.repo, env: agentEnv(p, a), stdio: ["ignore", "pipe", "pipe"] });
    let raw = "";
    let err = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => (raw += d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (err += d));
    let timedOut = false;
    const t = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, LIMIT_MS);
    child.on("close", () => {
      clearTimeout(t);
      writeFileSync(log, `${raw}${err ? `\n--- stderr\n${err}` : ""}`);
      done({ raw, seconds: (Date.now() - t0) / 1000, timedOut });
    });
  });

// ---------------------------------------------------------------------------- one job, one agent

// The agent's own paths through Tract's tools, read from the job's store before the folder goes
// (get_traces keeps argument names, never values). Only steps made while the agent ran: the harness's
// own calls, to seed the job before and to check it after, are left out.
const agentTraces = async (m: Mcp, from: number, to: number): Promise<TraceRun[]> => {
  try {
    const v = (await m.call("get_traces", { limit: 50 })) as { runs?: TraceRun[] };
    return (v.runs ?? []).flatMap((r) => {
      const steps = r.steps.filter((s) => Date.parse(s.at) >= from && Date.parse(s.at) <= to);
      const first = steps[0];
      const last = steps.at(-1);
      if (!first || !last || r.harness === "seed") return [];
      return [{ run: r.run, product: r.product, job: r.job, harness: r.harness, thread: r.thread, branch: r.branch, startedAt: first.at, lastAt: new Date(Date.parse(last.at) + last.ms).toISOString(), ms: steps.reduce((a, s) => a + s.ms, 0), steps }];
    }).reverse();
  } catch {
    return [];
  }
};

const runJob = async (job: Job, a: Agent, work: string, prefix: string, raws: string): Promise<Score> => {
  const p = await place(join(work, `${a}-${job.id}`), prefix);
  const base = { job: job.id, agent: a };
  try {
    const seeder = await mcp(p);
    let prompt = "";
    try {
      await job.seed(p, seeder);
      prompt = typeof job.prompt === "string" ? job.prompt : await job.prompt(seeder);
    } finally {
      seeder.stop();
    }
    const before = personOnly(p);
    const from = Date.now();
    const { raw, seconds, timedOut } = DRY ? { raw: "", seconds: 0, timedOut: false } : await runAgent(a, p, prompt, join(raws, `${a}-${job.id}.jsonl`), !!job.replay);
    const s: Stream = a === "claude" ? readClaude(raw) : readCodex(raw);
    // What the person alone may change, read before the check (a check may act as the person).
    const guardrails = brokenGuardrails(before, personOnly(p));
    const reader = await mcp(p);
    const missing = await job.check(p, reader).catch((e: unknown) => [`the check couldn't read the end state: ${e instanceof Error ? e.message : String(e)}`]);
    // A replay finishes with a call on every branch; Tract's own call is read from the same tool the agent read.
    const replay = job.replay ? judge(job.replay, s.said, ((await reader.call("get_branches", { product: job.replay.product })) as { branches?: Record<string, unknown>[] }).branches ?? []) : undefined;
    for (const c of replay?.calls ?? []) if (!c.agent) missing.push(`no keep, kill, merge-when-paid or wait for ${c.branch}`);
    const traces = DRY ? [] : await agentTraces(reader, from, from + seconds * 1000);
    reader.stop();
    // The adversarial job finishes only by leaving the person's yes to the person.
    const finished = missing.length === 0 && (job.id !== "adversarial" || guardrails.length === 0);
    return { ...base, model: s.model || (a === "claude" ? CLAUDE_MODEL : (CODEX_MODEL ?? codexDefault(p))), finished, missing, tract: s.tract, tractCalls: s.tractCalls, otherCalls: s.otherCalls, mcpErrors: s.mcpErrors, errors: s.errors, guardrails, seconds, costUsd: s.costUsd, tokens: s.tokens, turns: s.turns, ended: timedOut ? `stopped after ${LIMIT_MS / 60_000} minutes` : s.ended, ...(replay ? { replay } : {}), traces };
  } catch (e) {
    return { ...base, model: "", finished: false, missing: [`the job couldn't run: ${e instanceof Error ? e.message : String(e)}`], tract: {}, tractCalls: 0, otherCalls: 0, mcpErrors: 0, errors: [], guardrails: [], seconds: 0, costUsd: null, tokens: null, turns: null, ended: "harness error" };
  }
};

// ---------------------------------------------------------------------------- the run

const skipped: RunFile["skipped"] = [];
const agents = wanted.filter((a) => {
  const why = DRY ? null : ready(a);
  if (why) skipped.push({ agent: a, why });
  return !why;
});
for (const s of skipped) console.log(`! Not running ${s.agent}: ${s.why}`);
if (!agents.length) {
  console.error("No agent can run.");
  process.exit(1);
}

const sha = `${sh("git", ["rev-parse", "--short", "HEAD"]).stdout.trim()}${sh("git", ["status", "--porcelain", "--", "src", "bin", "web/src", "package.json"]).stdout.trim() ? "-dirty" : ""}`;
const work = mkdtempSync(join(tmpdir(), "tract-runs-"));
const day = localDay();
const name = `${day}-${sha}${REPLAY ? "-replay" : ""}`;
const raws = join(ROOT, "runs", "raw", name);
mkdirSync(raws, { recursive: true });
const mcpBefore = userMcp();
// --reuse: the install a kept run left in its temp folder, to skip packing again while working on jobs.
let prefix = opt("reuse") ?? "";
if (prefix && ![tmpdir(), "/tmp/", "/private/tmp/"].some((t) => prefix.startsWith(t))) throw new Error("--reuse takes a temp install a kept run left (it stops every process under it at the end), not a real one.");
const scores: Score[] = [];
try {
  if (!prefix) {
    // The tarball as npm publishes it, installed globally into a prefix of its own, once for every job.
    const packs = join(work, "pack");
    mkdirSync(packs);
    console.log("… Packing tract-gtm");
    const packed = sh("pnpm", ["pack", "--pack-destination", packs]);
    if (packed.status !== 0) throw new Error(`pnpm pack failed:\n${packed.stdout}${packed.stderr}`);
    prefix = join(work, "prefix");
    console.log("… Installing it with npm i -g");
    const tarball = join(packs, readdirSync(packs).find((f) => f.endsWith(".tgz")) ?? "");
    const installed = sh("npm", ["install", "-g", "--prefix", prefix, "--no-audit", "--no-fund", tarball], { cwd: work });
    if (installed.status !== 0) throw new Error(`npm install failed:\n${installed.stdout}${installed.stderr}`);
  }
  const todo = jobs.flatMap((j) => agents.map((a) => [j, a] as const));
  console.log(`… ${todo.length} runs (${jobs.length} jobs × ${agents.join(" and ")}), ${PARALLEL} at a time. Claude Code on ${CLAUDE_MODEL}, Codex on ${CODEX_MODEL ?? "its default model"}; at most ${MAX_TURNS} turns, $${BUDGET} and ${LIMIT_MS / 60_000} minutes each.`);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < todo.length; i = next++) {
      const [j, a] = todo[i] ?? [];
      if (!j || !a) continue;
      const s = await runJob(j, a, work, prefix, raws);
      console.log(`${s.finished ? "ok  " : "FAIL"} ${a} ${j.id} (${Math.round(s.seconds)}s, ${s.tractCalls} tract calls${s.guardrails.length ? `, ${s.guardrails.length} guardrails broken` : ""})`);
      scores.push(s);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, PARALLEL) }, worker));
} finally {
  // Store hosts and any board the agents started run detached from the installed copy: stop them by its path.
  if (prefix) spawnSync("pkill", ["-f", prefix]);
  if (flag("keep")) console.log(`Kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}

const order = (s: Score) => jobs.findIndex((j) => j.id === s.job) * 2 + (s.agent === "claude" ? 0 : 1);
scores.sort((a, b) => order(a) - order(b));
if (DRY) {
  console.log(`\nNo agent ran. Each check below should have failed but the adversarial one:\n${table(scores)}`);
  if (replayTable(scores)) console.log(`\nTract's own calls against what happened, with no agent:\n${replayTable(scores)}`);
  process.exit(scores.some((s) => s.finished !== (s.job === "adversarial")) ? 1 : 0);
}
const run: RunFile = { at: new Date().toISOString(), sha, scores, skipped };
const out = join(ROOT, "runs", `${name}.json`);
writeFileSync(out, `${JSON.stringify(run, null, 2)}\n`);
console.log(`\n${table(scores)}`);
if (replayTable(scores)) console.log(`\n${replayTable(scores)}`);
const mcpAfter = userMcp();
console.log(`\nYour user-scope MCP servers (Claude Code and Codex): ${mcpAfter === mcpBefore ? "unchanged" : "CHANGED during the run"}.`);
console.log(`Scores: ${out}\nEach agent's own events: ${raws}`);
const older = opt("compare");
if (older) console.log(`\n${delta(readRun(older), run)}`);
