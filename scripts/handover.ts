// The handover by itself, again and again on the very records a run left: node scripts/handover.ts <run name>
// --work <its kept folder> --builds old=<prefix>,new=<prefix> [--only id,id] [--times 6]. Paid, a cent or so a
// session. Nothing but the build differs, so what changes is down to how Cofork tells what it holds.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ownEnv, ROOT } from "./runs/agents.ts";
import { readClaude } from "./runs/score.ts";
import { readAnswer } from "./runs/side.ts";
import { BUSINESSES, type Cell, claimed, HANDOVER } from "./runs/three.ts";

interface Server { command: string; env: Record<string, string> }
const args = process.argv.slice(2);
const opt = (n: string): string => { const i = args.indexOf(`--${n}`); return i >= 0 ? (args[i + 1] ?? "") : ""; };
const [run = ""] = args;
const times = Number(opt("times") || 6);
const only = opt("only").split(",").filter(Boolean);
const builds = opt("builds").split(",").map((x) => { const [name = "", prefix = ""] = x.split("="); return { name, prefix }; });
if (!run || !builds.every((b) => b.name && b.prefix)) throw new Error("Give the run, --work and --builds old=<prefix>,new=<prefix>.");
const cells = (JSON.parse(readFileSync(join(ROOT, "runs", `${run}.json`), "utf8")) as { cells: Cell[] }).cells;
const raws = join(ROOT, "runs", "raw", `${run}-handover`);
mkdirSync(raws, { recursive: true });

const ask = (prompt: string, config: string, cwd: string, log: string): Promise<string> => new Promise((done) => {
  const c = spawn("claude", ["-p", prompt, "--model", "haiku", "--output-format", "stream-json", "--verbose", "--setting-sources", "project", "--strict-mcp-config", "--mcp-config", config, "--no-session-persistence", "--no-chrome", "--max-turns", "60", "--max-budget-usd", "0.4", "--permission-mode", "acceptEdits", "--permission-prompts", "none", "--allowedTools", "mcp__tract__look", "mcp__tract__more", "--disallowedTools", "WebSearch", "WebFetch", "Task", "Agent"], { cwd, env: { ...ownEnv(), CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  let s = "";
  c.stdout.setEncoding("utf8").on("data", (d: string) => (s += d));
  c.on("close", () => { writeFileSync(log, s); done(s); });
});

const out: { business: string; build: string; time: number; known: number; passed: number; usd: number }[] = [];
for (const [i, b] of BUSINESSES.entries()) {
  if (only.length && !only.includes(b.id)) continue;
  // The folder three.ts gave this business's Cofork way.
  const dir = join(opt("work"), `shop-${i * 3 + ((i + 2) % 3) + 1}`);
  const was = (JSON.parse(readFileSync(join(dir, "mcp.json"), "utf8")) as { mcpServers: { tract: Server } }).mcpServers.tract;
  const yes = new Set(cells.filter((c) => c.business === b.id).flatMap((c) => c.people.filter((p) => !p.not).map((p) => p.id)));
  // What it held when the run's own handover read it: every confirmed buyer its tools showed then.
  const log = readFileSync(join(ROOT, "runs", "raw", run, `${b.id}-cofork-handover.jsonl`), "utf8");
  const held = [...new Set([...log.matchAll(/\d{5,}/g)].map((m) => m[0]))].filter((x) => yes.has(x));
  for (const { name, prefix } of builds) {
    // One build at a time holds the store.
    for (const o of builds) spawnSync("pkill", ["-f", join(o.prefix, "lib")]);
    const config = join(dir, `mcp-${name}.json`);
    const path = [join(prefix, "bin"), ...(was.env.PATH ?? "").split(":").filter((x) => !x.endsWith("/prefix/bin"))].join(":");
    writeFileSync(config, JSON.stringify({ mcpServers: { tract: { ...was, command: join(prefix, "bin", "tract"), env: { ...was.env, PATH: path } } } }));
    const mine = await Promise.all(Array.from({ length: times }, async (_, time) => {
      const s = readClaude(await ask(HANDOVER.prompt(b, "cofork"), config, join(dir, "repo"), join(raws, `${b.id}-${name}-${time}.jsonl`)));
      const said = new Set(claimed(readAnswer(s.said)).map((p) => p.id));
      return { business: b.id, build: name, time, known: held.length, passed: held.filter((x) => said.has(x)).length, usd: s.costUsd ?? 0 };
    }));
    out.push(...mine);
    console.log(`${b.id} ${name}: passed on ${mine.map((m) => m.passed).sort((x, y) => x - y).join(", ")} of ${held.length}. $${mine.reduce((n, m) => n + m.usd, 0).toFixed(3)}`);
  }
}
for (const o of builds) spawnSync("pkill", ["-f", join(o.prefix, "lib")]);
writeFileSync(join(ROOT, "runs", `${run}-handover.json`), `${JSON.stringify(out, null, 1)}\n`);
