// The side by side: does the same agent do better with Tract than without it? The same business and the
// same six sessions (scripts/runs/side.ts), a new agent each time, keeping what it learns in Tract, in a
// notes file, or nowhere. The last agent is asked where things stand, and its answers are graded against
// a key by a script that isn't told the side.
//
//   pnpm side --cap 10 [--n 3] [--agent claude|codex] [--side tract,notes,none] [--model sonnet]
//             [--codex-model <model>] [--parallel 3] [--keep]
//             [--at-once]    the two weeks brought in by five agents at the same moment
//   pnpm side --score runs/<file>.json     the summary, without running
//
// It costs money. --cap is dollars for everything, and it has to be given: no session starts that could
// go past it. Codex on a ChatGPT plan tells no cost, so its runs count nothing toward the cap.

import { randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localDay } from "../src/core/dates.ts";
import { codexHome, installTract, ownEnv, ready, ROOT, sh } from "./runs/agents.ts";
import { START, started, vibeRepo } from "./runs/jobs.ts";
import { type Agent, readClaude, readCodex, type Stream } from "./runs/score.ts";
import { askOf, AT_ONCE, type Episode, grade, promptOf, readAnswer, type Session, SESSIONS, type Side, SIDES, summary } from "./runs/side.ts";
import { mcp, place, type Place, writeRepo } from "./runs/tract.ts";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const show = (es: Episode[]): void => {
  console.log(`\n${summary(es)}\n`);
  for (const id of new Set(es.flatMap((e) => e.points.map((p) => p.id)))) console.log(`${id.padEnd(40)}${es.filter((e) => !e.broke).map((e) => `${e.agent[1]}${e.side[0]}${e.n}:${{ right: "+", wrong: "X", missing: "." }[e.points.find((p) => p.id === id)?.mark ?? "missing"]}`).join("  ")}`);
};
const scored = opt("score");
if (scored) {
  show((JSON.parse(readFileSync(scored, "utf8")) as { episodes: Episode[] }).episodes);
  process.exit(0);
}

const CAP = Number(opt("cap"));
if (!(CAP > 0)) throw new Error("Give --cap: the most dollars the whole run may cost.");
const N = Number(opt("n") ?? 1);
const EACH = 0.4;
const TOGETHER = args.includes("--at-once");
const LIMIT_MS = 8 * 60_000;
const MODEL = opt("model") ?? "sonnet";
const CODEX_MODEL = opt("codex-model");
const PARALLEL = Number(opt("parallel") ?? 3);
const agents = (opt("agent") ?? "claude").split(",").filter((a): a is Agent => a === "claude" || a === "codex");
const sides = (opt("side") ?? "tract,notes").split(",").filter((s): s is Side => (SIDES as string[]).includes(s));
for (const a of agents) {
  const why = ready(a);
  if (why) throw new Error(why);
}

const SHELL = ["git", "ls", "cat", "head", "grep", "find", "wc"].map((c) => `Bash(${c}:*)`);
const claudeArgs = (p: Place, side: Side, prompt: string, turns: number): string[] => {
  // One each: agents that start together would be reading it while another writes it.
  const config = join(p.dir, `mcp-${randomUUID()}.json`);
  writeFileSync(config, JSON.stringify({ mcpServers: side === "tract" ? { tract: { type: "stdio", command: p.tract, args: ["mcp"], env: p.env } } : {} }));
  return ["-p", prompt, "--model", MODEL, "--output-format", "stream-json", "--verbose", "--setting-sources", "project", "--strict-mcp-config", "--mcp-config", config, "--no-session-persistence", "--no-chrome", "--max-turns", String(turns), "--max-budget-usd", String(EACH), "--permission-mode", "acceptEdits", "--permission-prompts", "none", "--allowedTools", ...SHELL, ...(side === "tract" ? ["mcp__tract", "Bash(tract:*)"] : []), "--disallowedTools", "WebSearch", "WebFetch", "Task", "Agent"];
};
const toml = (s: string): string => JSON.stringify(s);
const codexArgs = (p: Place, side: Side, prompt: string): string[] => [
  "exec", "--json", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check", "--cd", p.repo, "--sandbox", "workspace-write",
  ...(CODEX_MODEL ? ["--model", CODEX_MODEL] : []),
  ...["plugins", "remote_plugin", "apps", "hooks", "memories", "goals", "chronicle"].flatMap((f) => ["--disable", f]),
  "-c", `approval_policy="never"`, "--web-search", "disabled",
  ...(side === "tract" ? ["--add-dir", p.dir, "-c", `mcp_servers.tract.command=${toml(p.tract)}`, "-c", `mcp_servers.tract.args=["mcp"]`, "-c", `mcp_servers.tract.env={${Object.entries(p.env).map(([k, v]) => `${k}=${toml(v)}`).join(",")}}`, "-c", `mcp_servers.tract.default_tools_approval_mode="approve"`, "-c", "mcp_servers.tract.startup_timeout_sec=60"] : []),
  prompt,
];

let spent = 0;
let held = 0;
const run = async (a: Agent, side: Side, p: Place, prompt: string, log: string, cut?: number): Promise<{ s: Stream; seconds: number }> => {
  if (a === "claude" && spent + held + EACH > CAP) throw new Error(`Stopped at the cap: $${spent.toFixed(2)} spent of $${CAP}`);
  if (a === "claude") held += EACH;
  const own = ownEnv();
  // Only Tract's side has it on its path. Everyone's git speaks as the founder.
  const mine = Object.fromEntries(Object.entries(p.env).filter(([k]) => (side === "tract" ? k !== "HOME" && k !== "PATH" : k.startsWith("GIT_"))));
  const env = { ...own, ...mine, PATH: side === "tract" ? `${p.env.PATH ?? ""}:${own.PATH ?? ""}` : (own.PATH ?? ""), ...(a === "codex" ? { HOME: p.env.HOME ?? "", CODEX_HOME: codexHome(p) } : { CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }) };
  const t0 = Date.now();
  const raw = await new Promise<string>((done) => {
    const child = spawn(a, a === "claude" ? claudeArgs(p, side, prompt, cut ?? 60) : codexArgs(p, side, prompt), { cwd: p.repo, env, stdio: ["ignore", "pipe", "pipe"] });
    let [out, err] = ["", ""];
    child.stdout.setEncoding("utf8").on("data", (d: string) => {
      out += d;
      // Codex has no limit on turns: it's stopped after as many tool calls.
      if (a === "codex" && cut && (out.match(/"type":"item\.completed"[^\n]*"type":"(mcp_tool_call|command_execution|file_change)"/g) ?? []).length >= cut) child.kill("SIGTERM");
    });
    child.stderr.setEncoding("utf8").on("data", (d: string) => (err += d));
    const t = setTimeout(() => child.kill("SIGTERM"), LIMIT_MS);
    child.on("close", () => {
      clearTimeout(t);
      writeFileSync(log, `${out}${err ? `\n--- stderr\n${err}` : ""}`);
      done(out);
    });
  });
  const s = a === "claude" ? readClaude(raw) : readCodex(raw);
  // It couldn't open a file, so it says nothing about either side.
  if (raw.includes("Command denied by sandbox")) throw new Error("This computer's sandbox stopped it reading or writing anything");
  if (a === "claude") {
    held -= EACH;
    // One that never said what it cost is counted at the most it could have.
    spent += s.costUsd ?? EACH;
  }
  return { s, seconds: (Date.now() - t0) / 1000 };
};

const work = mkdtempSync(join(tmpdir(), "side-"));
const sha = sh("git", ["rev-parse", "--short", "HEAD"]).stdout.trim();
const name = `${localDay()}-side${TOGETHER ? "-at-once" : ""}-${sha}-${new Date().toISOString().slice(11, 16).replace(":", "")}`;
const raws = join(ROOT, "runs", "raw", name);
mkdirSync(raws, { recursive: true });
const episodes: Episode[] = [];
const keep = (): void => writeFileSync(join(ROOT, "runs", `${name}.json`), `${JSON.stringify({ at: new Date().toISOString(), sha, cap: CAP, spentUsd: Number(spent.toFixed(4)), episodes }, null, 2)}\n`);

const NOTES = `# ${START.name}\n\n- Promise: ${START.promise}\n- Buyer: ${START.buyer}\n- Offer: ${START.offer}\n${START.claims.map((c) => `- Fact: ${c.text} (${c.source})`).join("\n")}\n`;
const episode = async (agent: Agent, side: Side, n: number, prefix: string, dir: string): Promise<void> => {
  const e: Episode = { side, agent, n, ...(TOGETHER ? { atOnce: true } : {}), model: "", points: [], sessions: [] };
  const p = await place(join(work, dir), prefix);
  const go = async (id: string, prompt: string, cut?: number): Promise<Stream> => {
    const { s, seconds } = await run(agent, side, p, prompt, join(raws, `${agent}-${side}-${n}-${id}.jsonl`), cut);
    e.model ||= s.model;
    e.sessions.push({ id, seconds: Math.round(seconds), costUsd: s.costUsd, tokens: s.tokens, turns: s.turns, ended: s.ended, calls: s.tractCalls + s.otherCalls, tractCalls: s.tractCalls, errors: s.errors });
    console.log(`     ${agent} ${side} ${n} ${id}: ${Math.round(seconds)}s, ${s.tractCalls + s.otherCalls} calls, ${s.ended}. $${spent.toFixed(2)} so far`);
    if (!s.said && !s.tractCalls && !s.otherCalls) throw new Error(`${id} never got going: ${s.ended}`);
    return s;
  };
  try {
    if (side === "tract") {
      const m = await mcp(p);
      await started(p, m).finally(() => m.stop());
    } else {
      vibeRepo(p);
      if (side === "notes") writeRepo(p, { "NOTES.md": NOTES });
    }
    const one = async (s: Session, at: string) => {
      writeRepo(p, Object.fromEntries(Object.entries(s.inbox).map(([f, body]) => [`${at}/${f}`, body])));
      await go(s.id, promptOf(side, s, at), s.cut);
      rmSync(join(p.repo, at), { recursive: true, force: true });
    };
    for (const s of TOGETHER ? SESSIONS.slice(0, 1) : SESSIONS) await one(s, "inbox");
    if (TOGETHER) await Promise.all(AT_ONCE.map((s, i) => one(s, `inbox-${String(i + 1)}`)));
    const last = await go("ask", askOf(side));
    e.points = grade(readAnswer(last.said));
  } catch (x) {
    e.broke = (x as Error).message;
  }
  episodes.push(e);
  keep();
  console.log(e.broke ? `BROKE ${agent} ${side} ${n}: ${e.broke}` : `done ${agent} ${side} ${n}: ${e.points.filter((q) => q.mark === "right").length} of ${e.points.length} right, ${e.points.filter((q) => q.mark === "wrong").length} wrong`);
};

let prefix = "";
try {
  prefix = sides.includes("tract") ? installTract(work) : join(work, "prefix");
  // Sides take turns, so a cap that stops it early stops each about as far along.
  const todo = Array.from({ length: N }, (_, i) => i + 1).flatMap((n) => agents.flatMap((a) => sides.map((s) => [a, s, n] as const)));
  let next = 0;
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let i = next++; i < todo.length; i = next++) {
        const t = todo[i];
        // The folder's name doesn't say which side it is: the agent can see it.
        if (t) await episode(...t, prefix, `shop-${String(i + 1)}`);
      }
    }),
  );
} finally {
  if (prefix) spawnSync("pkill", ["-f", prefix]);
  if (args.includes("--keep")) console.log(`Kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
show(episodes);
console.log(`\n$${spent.toFixed(2)} of $${CAP}. Scores: runs/${name}.json. Each agent's own events: ${raws}`);
