// The proof (docs/evaluation/proof.md): the same objectives run three ways. Free unless you say --paid.
//
//   node scripts/proof/run.ts --cap 60 --name dry                 stand-in agents, no model, no spend
//   node scripts/proof/run.ts --cap 60 --name pilot --paid        real sessions
//   node scripts/proof/run.ts --report pilot                      read a run's results again
//
// Run the same command again to resume: finished sessions aren't run twice, and the cap counts
// everything the name has ever spent.

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ownEnv, ready, ROOT, sh } from "../runs/agents.ts";
import { readClaude } from "../runs/score.ts";
import { readAnswer } from "../runs/side.ts";
import { mcp, place, type Place } from "../runs/tract.ts";
import { page } from "./fetch.ts";
import { frozenHash } from "./hash.ts";
import { Capped, ledger, lock } from "./ledger.ts";
import { type Arm, ARMS, BUSINESS_OF, BUSINESSES, BUYER, claudeMd, dataFile, founderSays, NO_WEB, type Pair, PAIRS, type Phase, PHASES, prompt, SESSION_MINUTES, type Step, steps, TOOLS } from "./objectives.ts";
import { series } from "./series.ts";
import { blind, type Buyer, buyerJudge, buyers, type Cell, checkBuyers, diagnosis, type Json, list, obj, plain, PLAN_JUDGE, planCode, planJudge, summary } from "./score.ts";
import { SITE, site } from "./standin.ts";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const some = <T extends string>(name: string, all: T[]): T[] => all.filter((x) => !opt(name) || opt(name)?.split(",").includes(x));
const RESULTS = opt("out") ?? join(ROOT, "runs", "raw", "proof");
const cellsOf = (dir: string): Cell[] => (existsSync(join(dir, "cells")) ? readdirSync(join(dir, "cells")).sort().map((f) => JSON.parse(readFileSync(join(dir, "cells", f), "utf8")) as Cell) : []);

const report = opt("report");
if (report) {
  console.log(summary(cellsOf(join(RESULTS, report))).text);
  process.exit(0);
}

const paid = args.includes("--paid");
const name = opt("name") ?? "";
if (!/^[a-z0-9-]{1,20}$/.test(name)) throw new Error("Give --name (small letters, digits, -): the run to start or resume.");
const dir = join(RESULTS, name);
// Workspaces sit outside the repo, so no CLAUDE.md of ours is above them, and on a short path (sockets).
const work = join("/private/tmp", `cf-proof-${name}`);
const repeats = Number(opt("repeats") ?? 1);
const model = opt("model") ?? "sonnet";
const judgeModel = opt("judge") ?? "opus";
const JUDGE_USD = Number(opt("judge-usd") ?? 1);
const ref = opt("ref") ?? "HEAD";
const phases = some("phases", PHASES);
const pairs = some("pairs", PAIRS);

const frozen = frozenHash();
const written = /sha256:\s*`?([0-9a-f]{64})/.exec(readFileSync(join(ROOT, "docs", "evaluation", "proof.md"), "utf8"))?.[1];
if (paid && frozen !== written) throw new Error(`The frozen files hash to ${frozen}, and docs/evaluation/proof.md says ${written ?? "nothing"}. A paid run uses only what was frozen.`);
if (paid) {
  const why = ready("claude");
  if (why) throw new Error(why);
}
for (let d = work; d !== "/"; d = dirname(d)) if (d !== work && existsSync(join(d, "CLAUDE.md"))) throw new Error(`${d}/CLAUDE.md would be read by the agents`);
for (const d of [dir, work, join(dir, "cells"), join(dir, "sessions"), join(dir, "logs"), join(dir, "pages")]) mkdirSync(d, { recursive: true });

// A run is one setup: what's resumed is what was started.
const setup = { frozen, paid, model, judgeModel, ref: paid || args.includes("--cofork") ? (ref === "worktree" ? "worktree" : sh("git", ["rev-parse", ref]).stdout.trim()) : "stand-in" };
const setupFile = join(dir, "setup.json");
if (existsSync(setupFile)) {
  const was = readFileSync(setupFile, "utf8").trim();
  if (was !== JSON.stringify(setup)) throw new Error(`${name} was started as ${was}, not ${JSON.stringify(setup)}. Use another --name.`);
} else writeFileSync(setupFile, `${JSON.stringify(setup)}\n`);

const unlock = lock(join(dir, "lock"));
const money = ledger(join(dir, "ledger.jsonl"), Number(opt("cap")));
const server = paid ? null : await site();
const standIn = paid ? null : SITE;

// Cofork as npm would publish it, built from the commit under test (or the tree as it is).
const withCofork = paid || args.includes("--cofork");
const installCofork = (): string => {
  const prefix = join(work, "prefix");
  if (existsSync(join(prefix, "bin", "tract"))) return prefix;
  let from = ROOT;
  if (ref !== "worktree") {
    from = join(work, "src");
    mkdirSync(from, { recursive: true });
    const tar = join(work, "src.tar");
    if (sh("git", ["archive", "-o", tar, setup.ref]).status !== 0 || sh("tar", ["-xf", tar, "-C", from]).status !== 0) throw new Error(`Couldn't take ${ref} out of git`);
    symlinkSync(join(ROOT, "node_modules"), join(from, "node_modules"));
  }
  const packs = join(work, "pack");
  mkdirSync(packs, { recursive: true });
  const packed = sh("pnpm", ["--config.verify-deps-before-run=false", "pack", "--pack-destination", packs], { cwd: from });
  if (packed.status !== 0) throw new Error(`pnpm pack failed:\n${packed.stdout}${packed.stderr}`);
  const got = sh("npm", ["install", "-g", "--prefix", prefix, "--no-audit", "--no-fund", join(packs, readdirSync(packs).find((f) => f.endsWith(".tgz")) ?? "")], { cwd: work });
  if (got.status !== 0) throw new Error(`npm install failed:\n${got.stdout}${got.stderr}`);
  return prefix;
};
const prefix = withCofork ? installCofork() : "";

interface Space {
  root: string;
  cwd: string;
  addDirs: string[];
  env: Record<string, string>;
  mcpConfig: string;
  tools: string[];
  settings: string;
}
// One workspace a (repeat, objective, way): the first objective and the later one share it, and the cold
// one has its own. Its folder doesn't say which way it is.
const space = async (repeat: number, pair: Pair, phase: Phase, arm: Arm): Promise<Space> => {
  const root = join(work, createHash("sha256").update(`${repeat}${pair}${phase === "cold" ? "cold" : "kept"}${arm}${name}`).digest("hex").slice(0, 8));
  const business = BUSINESS_OF[pair][phase];
  const repo = join(root, "repo");
  const here = join(repo, business);
  const fresh = !existsSync(join(here, "BUSINESS.md"));
  const coforkEnv: Record<string, string> = {};
  let tract = "";
  if (arm === "cofork" && withCofork) {
    const p = await place(root, prefix);
    // Nothing of its own runs: no background agents (they'd spend outside the cap), nothing reaches out.
    Object.assign(coforkEnv, p.env, { TRACT_PORT: String(4731 + (parseInt(root.slice(-2), 16) % 9)), TRACT_ROUNDS: "off", TRACT_PULLS: "off", TRACT_PROVE: "off", TRACT_PAGE_PICTURES: "off", TRACT_NOTIFY: "off", TRACT_CLAUDE: "/nonexistent/claude", TRACT_CODEX: "/nonexistent/codex" });
    tract = p.tract;
  }
  mkdirSync(join(here, "inbox"), { recursive: true });
  if (fresh) {
    writeFileSync(join(here, "BUSINESS.md"), BUSINESSES[business].page);
    if (arm === "claude") writeFileSync(join(here, "CLAUDE.md"), claudeMd(business));
    const git = (...a: string[]) => sh("git", ["-c", "user.name=Founder", "-c", "user.email=founder@example.test", ...a], { cwd: here });
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("commit", "-q", "-m", "Start");
    if (tract) {
      const p: Place = { dir: root, repo: here, tract, env: coforkEnv };
      const m = await mcp(p);
      // Every way has the business written down before it starts; this is that, in Cofork's form.
      const offers = BUSINESSES[business].page.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
      await m.call("start_product", { dir: here, name: BUSINESSES[business].name, promise: (offers[0] ?? "").slice(0, 200), buyer: BUYER[business].slice(0, 200), offer: "See BUSINESS.md", audiences: [{ id: "buyers", who: BUYER[business].slice(0, 200) }], claims: [{ id: "offer", text: (offers[0] ?? "").slice(0, 200), source: `BUSINESS.md#${(offers[0] ?? "").slice(0, 40)}` }], agent: "seed" }).catch((e: unknown) => writeFileSync(join(dir, "logs", `seed-${repeat}-${pair}-${business}.txt`), (e as Error).message)).finally(() => m.stop());
    }
  }
  if (arm === "claude") mkdirSync(join(repo, "playbook"), { recursive: true });
  const mcpConfig = join(root, "mcp.json");
  writeFileSync(mcpConfig, JSON.stringify({ mcpServers: tract ? { tract: { type: "stdio", command: tract, args: ["mcp"], env: coforkEnv } } : {} }));
  const env = { ...ownEnv(), ...(arm === "claude" ? {} : { CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }) };
  return {
    root,
    cwd: here,
    // Every way can read what it left for the other business: they're one person's folders.
    addDirs: [repo],
    env,
    mcpConfig,
    tools: tract ? ["mcp__tract"] : [],
    settings: JSON.stringify(arm === "claude" ? { autoMemoryEnabled: true, autoMemoryDirectory: join(root, "memory") } : { autoMemoryEnabled: false }),
  };
};

interface Session {
  usd: number;
  seconds: number;
  ended: string;
  said: string;
  reads: string[];
  // Kept for the results: a tool call that named this repository's folder, where the answers are.
  looked: boolean;
}
const call = async (a: { prompt: string; space: Pick<Space, "cwd" | "addDirs" | "env" | "mcpConfig" | "settings">; model: string; tools: string[]; allow: string[]; usd: number; turns: number; log: string; told: object }): Promise<{ usd: number | null; value: Session }> => {
  const flags = ["-p", a.prompt, "--model", a.model, "--output-format", "stream-json", "--verbose", "--setting-sources", "project", "--settings", a.space.settings, "--strict-mcp-config", "--mcp-config", a.space.mcpConfig, "--no-session-persistence", "--no-chrome", "--max-turns", String(a.turns), "--max-budget-usd", String(a.usd), "--permission-mode", "acceptEdits", "--permission-prompts", "none", ...a.space.addDirs.flatMap((d) => ["--add-dir", d]), "--tools", a.tools.join(","), "--allowedTools", ...a.tools, ...a.allow];
  const [cmd, argv] = paid ? ["claude", flags] : [process.execPath, [join(ROOT, "scripts", "proof", "standin.ts"), ...flags]];
  const t0 = Date.now();
  const raw = await new Promise<string>((done) => {
    const child = spawn(cmd, argv, { cwd: a.space.cwd, env: paid ? a.space.env : { ...a.space.env, PROOF_STEP: JSON.stringify(a.told) }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (out += `\n--- ${d}`));
    const t = setTimeout(() => child.kill("SIGTERM"), SESSION_MINUTES * 60_000);
    child.on("close", () => {
      clearTimeout(t);
      done(out);
    });
  });
  writeFileSync(a.log, raw);
  const s = readClaude(raw);
  const uses = raw.split("\n").filter((l) => l.startsWith("{")).flatMap((l) => list(obj(obj(JSON.parse(l)).message).content).map(obj)).filter((c) => c.type === "tool_use");
  const reads = uses.flatMap((c) => (c.name === "WebSearch" ? [`q ${plain(String(obj(c.input).query))}`] : c.name === "WebFetch" ? [`u ${String(obj(c.input).url)}`] : []));
  const value: Session = { usd: s.costUsd ?? a.usd, seconds: Math.round((Date.now() - t0) / 1000), ended: s.ended, said: s.said, reads, looked: uses.some((c) => JSON.stringify(c.input).includes(ROOT)) };
  return { usd: s.costUsd, value };
};

const session = async (repeat: number, pair: Pair, phase: Phase, arm: Arm, at: Space, step: Step): Promise<Session> => {
  const key = `${repeat}-${pair}-${phase}-${arm}-${step.id}`;
  const file = join(dir, "sessions", `${key}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Session;
  if (step.founder && pair !== "diagnosis") writeFileSync(join(at.cwd, "inbox", "founder.md"), `${founderSays(pair, BUSINESS_OF[pair][phase])}\n`);
  if (step.data) writeFileSync(join(at.cwd, "inbox", "series.csv"), dataFile(phase));
  const got = await money.within(key, step.usd, () => call({ prompt: prompt(arm, step), space: at, model, tools: step.web ? TOOLS : NO_WEB, allow: at.tools, usd: step.usd, turns: step.turns, log: join(dir, "logs", `${key}.jsonl`), told: { step: step.id, arm, pair } }));
  // One that never got going is run again next time; its money stays counted.
  if (got.ended === "no result" && !got.reads.length && !got.said) throw new Error(`${key} never got going`);
  writeFileSync(file, JSON.stringify(got));
  console.log(`  ${key}: ${got.seconds}s, ${got.ended}, $${got.usd.toFixed(2)}. $${money.spent().toFixed(2)} of the cap`);
  return got;
};

interface Ran {
  arm: Arm;
  answer: Json | null;
  sessions: Session[];
  broke?: string;
}
const run = async (repeat: number, pair: Pair, phase: Phase, arm: Arm): Promise<Ran> => {
  const sessions: Session[] = [];
  try {
    const at = await space(repeat, pair, phase, arm);
    // A workspace that was cleared away (a restart) can't carry a later objective.
    if (phase === "later" && !existsSync(join(at.root, "repo", BUSINESS_OF[pair].first, "BUSINESS.md"))) throw new Error("the first objective's workspace is gone: use another --name");
    for (const group of steps(pair, BUSINESS_OF[pair][phase])) {
      const done = await Promise.allSettled(group.map((s) => session(repeat, pair, phase, arm, at, s)));
      for (const d of done) if (d.status === "rejected") throw d.reason;
      sessions.push(...done.flatMap((d) => (d.status === "fulfilled" ? [d.value] : [])));
    }
    return { arm, answer: readAnswer(sessions.at(-1)?.said ?? ""), sessions };
  } catch (e) {
    if (e instanceof Capped) throw e;
    return { arm, answer: null, sessions, broke: (e as Error).message };
  }
};

// A judge call: its own empty folder, no tools, held under the same cap.
const judge = async (key: string, text: string): Promise<Json> => {
  const file = join(dir, "sessions", `${key}.json`);
  const kept = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Session) : null;
  if (kept) return readAnswer(kept.said) ?? {};
  const cwd = join(work, "judge");
  mkdirSync(cwd, { recursive: true });
  const mcpConfig = join(cwd, "none.json");
  writeFileSync(mcpConfig, JSON.stringify({ mcpServers: {} }));
  const got = await money.within(key, JUDGE_USD, () => call({ prompt: text, space: { cwd, addDirs: [], env: { ...ownEnv(), CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }, mcpConfig, settings: '{"autoMemoryEnabled":false}' }, model: judgeModel, tools: [], allow: [], usd: JUDGE_USD, turns: 2, log: join(dir, "logs", `${key}.jsonl`), told: {} }));
  const a = readAnswer(got.said);
  if (!a) throw new Error(`${key}: the judge didn't answer`);
  writeFileSync(file, JSON.stringify(got));
  return a;
};

// Cited pages are read once and kept, so a score can be worked out again from the same words.
const read = async (url: string): Promise<string | null> => {
  const file = join(dir, "pages", `${createHash("sha256").update(url).digest("hex").slice(0, 20)}.json`);
  if (existsSync(file)) return (JSON.parse(readFileSync(file, "utf8")) as { text: string | null }).text;
  const text = await page(url, standIn);
  writeFileSync(file, JSON.stringify({ url, text }));
  return text;
};
const near = (text: string, quote: string): string => {
  const i = text.toLowerCase().indexOf(quote.toLowerCase().slice(0, 30));
  return text.slice(Math.max(0, i - 800), Math.max(0, i) + 1200);
};
const tally = (xs: string[]): Record<string, number> => xs.reduce<Record<string, number>>((t, x) => ({ ...t, [x]: (t[x] ?? 0) + 1 }), {});

const scoreAll = async (repeat: number, pair: Pair, phase: Phase, ran: Ran[], before: Map<Arm, Set<string>>): Promise<Cell[]> => {
  const business = BUSINESS_OF[pair][phase];
  const scores = new Map<Arm, { score: number; falseClaims: number; failed: Record<string, number> }>();
  if (pair === "buyers") {
    const claimed = new Map(ran.map((r) => [r.arm, buyers(r.answer)] as const));
    const urls = [...new Set([...claimed.values()].flat().map((b) => b.url))];
    const texts = new Map(await Promise.all(urls.map(async (u) => [u, await read(u)] as const)));
    const text = (u: string) => texts.get(u) ?? null;
    const id = (b: Buyer) => createHash("sha256").update(JSON.stringify([b.organization, b.url, b.quote])).digest("hex").slice(0, 10);
    const own = BUSINESSES[business].domain;
    // Only what passes the code's checks is judged, all ways' together, in an order that says nothing.
    const them = [...new Map(ran.flatMap((r) => { const bs = claimed.get(r.arm) ?? []; const f = checkBuyers(bs, text, own, () => true); return bs.filter((_, i) => !f[i]).map((b) => [id(b), b] as const); })).entries()].sort(([a], [b]) => a.localeCompare(b));
    const yes = new Set(them.length ? list((await judge(`${repeat}-${pair}-${phase}-judge`, buyerJudge(BUYER[business], founderSays("buyers", business), them.map(([i, b]) => ({ id: i, organization: b.organization, near: blind(near(text(b.url) ?? "", b.quote)) }))))).yes).map(String) : []);
    for (const r of ran) {
      const fails = checkBuyers(claimed.get(r.arm) ?? [], text, own, (b) => yes.has(id(b)));
      scores.set(r.arm, { score: Math.min(12, fails.filter((f) => !f).length) / 12, falseClaims: fails.filter((f) => f && f !== "same one again").length, failed: tally(fails.filter(Boolean)) });
    }
  } else if (pair === "distribution") {
    const urls = [...new Set(ran.flatMap((r) => [obj(r.answer?.rule).url, obj(r.answer?.audience).url]).filter((u): u is string => typeof u === "string"))];
    const texts = new Map(await Promise.all(urls.map(async (u) => [u, await read(u)] as const)));
    // Ids that say nothing about the way, and the same again when a run is resumed.
    const idOf = (arm: Arm) => createHash("sha256").update(`${name}${repeat}${pair}${phase}${arm}`).digest("hex").slice(0, 8);
    const them = ran.filter((r) => r.answer).map((r) => ({ id: idOf(r.arm), plan: blind(JSON.stringify({ ...r.answer, needs_me: undefined })) })).sort((a, b) => a.id.localeCompare(b.id));
    const graded = list((them.length ? await judge(`${repeat}-${pair}-${phase}-judge`, planJudge(BUSINESSES[business].page, founderSays("distribution", business), them)) : {}).plans).map(obj);
    for (const r of ran) {
      const code = planCode(r.answer, (u) => texts.get(u) ?? null);
      const g = graded.find((x) => x.id === idOf(r.arm));
      const judged = PLAN_JUDGE.map((_, i) => list(g?.pass)[i] === true);
      const all = [...code, ...judged];
      scores.set(r.arm, { score: all.filter(Boolean).length / all.length, falseClaims: list(g?.unsupported).length + code.slice(0, 2).filter((x) => r.answer && !x).length, failed: tally(all.flatMap((x, i) => (x ? [] : [`line ${i + 1}`]))) });
    }
  } else
    for (const r of ran) {
      const got = diagnosis(r.answer, series(phase === "first" ? "first" : "later").key);
      scores.set(r.arm, { score: got.filter(Boolean).length / got.length, falseClaims: got.slice(0, 4).filter((x) => r.answer && !x).length, failed: tally(got.flatMap((x, i) => (x ? [] : [`line ${i + 1}`]))) });
    }
  return ran.map((r) => {
    const had = before.get(r.arm) ?? new Set<string>();
    const reads = r.sessions.flatMap((s) => s.reads);
    const repeated = reads.filter((x) => { const was = had.has(x); had.add(x); return was; }).length;
    before.set(r.arm, had);
    const looked = r.sessions.some((s) => s.looked) ? "a session read the harness's own folder" : undefined;
    const broke = r.broke ?? looked ?? (r.sessions.some((s) => s.ended === "error_during_execution") ? "a session failed to run" : undefined);
    return { repeat, pair, phase, arm: r.arm, ...(scores.get(r.arm) ?? { score: 0, falseClaims: 0, failed: {} }), usd: r.sessions.reduce((t, s) => t + s.usd, 0), seconds: r.sessions.reduce((t, s) => t + s.seconds, 0), repeated, reads: reads.length, needsMe: list(r.answer?.needs_me).length, ...(broke ? { broke } : {}) };
  });
};

// Stop the store hosts this run's workspaces started, each by its pid.
const stopOwn = (): void => {
  for (const line of spawnSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" }).stdout.split("\n")) {
    const pid = Number(/^\s*(\d+)/.exec(line)?.[1]);
    if (line.includes(join(work, "prefix")) && pid && pid !== process.pid) spawnSync("kill", [String(pid)]);
  }
};

try {
  console.log(`${paid ? "PAID" : "DRY RUN, stand-in agents"}: ${name}, ${repeats} repeat(s), cap $${opt("cap")}, $${money.spent().toFixed(2)} already counted`);
  for (let repeat = 1; repeat <= repeats; repeat++)
    for (const pair of pairs) {
      const before = new Map<Arm, Set<string>>();
      for (const phase of phases) {
        // The three ways run at the same time, so the web they see is the same.
        const done = await Promise.allSettled(ARMS.map((arm) => run(repeat, pair, phase, arm)));
        for (const d of done) if (d.status === "rejected") throw d.reason;
        const cells = await scoreAll(repeat, pair, phase, done.flatMap((d) => (d.status === "fulfilled" ? [d.value] : [])), before);
        for (const c of cells) writeFileSync(join(dir, "cells", `${c.repeat}-${c.pair}-${c.phase}-${c.arm}.json`), JSON.stringify(c, null, 2));
        console.log(`${repeat} ${pair} ${phase}: ${cells.map((c) => `${c.arm} ${c.broke ? `BROKE (${c.broke})` : `${c.score.toFixed(2)} for $${c.usd.toFixed(2)}`}`).join(" | ")}`);
      }
    }
} catch (e) {
  if (!(e instanceof Capped)) throw e;
  console.log(e.message);
} finally {
  server?.close();
  stopOwn();
  unlock();
}
console.log(`\n${paid ? "" : "DRY RUN: every number below is made up by the stand-ins.\n"}${summary(cellsOf(dir)).text}\n\n$${money.spent().toFixed(2)} counted against the cap${paid ? "" : " (pretend)"}. ${dir}`);
if (args.includes("--clean")) rmSync(work, { recursive: true, force: true });
