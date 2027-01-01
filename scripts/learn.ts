// A hundred investigations of one business, for real: node scripts/learn.ts --cap 15 [--seed 1] [--ways notes,cofork]
// [--to 10] [--resume <run name>]. Paid. Each way goes through the same questions in the same order, one fresh
// agent at a time, with only what the ones before it kept. Ways run beside each other.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { localDay } from "../src/core/dates.ts";
import { installTract, ownEnv, ready, ROOT, sh } from "./runs/agents.ts";
import { type Ask, BUSINESS, type Did, life, type Life, mark, NEWS, PHASES, prompt, sample, standing, TOTAL, WAYS, type Way, world } from "./runs/learn.ts";
import { LINE, PRICE, STEEP } from "./runs/price.ts";
import { readClaude } from "./runs/score.ts";
import { readAnswer } from "./runs/side.ts";
import { git, mcp, place, type Place, writeRepo } from "./runs/tract.ts";

interface Row { n: number; way: Way; phase: string; sort: Ask["sort"]; fields: number; right: string[]; wrong: string[]; blank: string[]; regret: number | null; usd: number; plainUsd: number; held: number; tokens: number; turns: number; seconds: number; searches: number; ended: string; did: Did; life: Life; stale: string[] }
interface Kept { at: string; sha: string; seed: number; model: string; work: string; prefix: string; places: Partial<Record<Way, Place>>; rows: Row[]; broke: string[] }

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
type Obj = Record<string, unknown>;

// What one session did with sources and what it held, from its log. A number counts as kept when it's in something the
// agent saved, and as returned when a tool that isn't `sources` showed it.
export const readLog = (raw: string, ids: Set<string>): { did: Did; held: number; tokens: number; plain: number; extra: number; turns: number; searches: number } => {
  const [read, kept, returned] = [new Set<string>(), new Set<string>(), new Set<string>()];
  const put = (to: Set<string>, t: string) => { for (const m of t.matchAll(/\d{5}/g)) if (ids.has(m[0])) to.add(m[0]); };
  const calls = new Map<string, { look: boolean; save: string }>();
  const turns = new Map<string, Record<string, number>>();
  let searches = 0;
  for (const line of raw.split("\n")) {
    let j: Obj;
    try { j = JSON.parse(line) as Obj; } catch { continue; }
    const m = j.message as { id?: string; usage?: Record<string, number>; content?: unknown } | undefined;
    if (!m || !Array.isArray(m.content)) continue;
    if (j.type === "assistant" && m.id && m.usage) turns.set(m.id, m.usage);
    for (const c of m.content as Obj[]) {
      if (c.type === "tool_use") {
        const input = c.input as Obj;
        const cmd = c.name === "Bash" ? String(input.command ?? "") : "";
        const look = /\bsources["']?\s+(search|read)\b/.test(cmd);
        searches += [...cmd.matchAll(/\bsources["']?\s+search\b/g)].length;
        const saves = c.name === "Write" || c.name === "Edit" || /\bkit["']?\s+(add|change)\b|>>?\s*\S*NOTES|\btee\b/.test(cmd) || (String(c.name).startsWith("mcp__") && !String(c.name).endsWith("__look"));
        calls.set(String(c.id), { look, save: saves ? JSON.stringify(input) : "" });
      } else if (c.type === "tool_result") {
        const call = calls.get(String(c.tool_use_id));
        const s = typeof c.content === "string" ? c.content : JSON.stringify(c.content ?? "");
        // Only what `sources` itself showed was read there: what's kept can say "Source 12345." too.
        if (call?.look) for (const x of s.matchAll(/Source (\d{5})\. /g)) { if (x[1]) read.add(x[1]); }
        else put(returned, s);
        if (call?.save && c.is_error !== true && !/^\W*(?:\[\{"type":"text","text":")?Refused/.test(s)) put(kept, call.save);
      }
    }
  }
  const [pNew, pFresh, pCached] = PRICE;
  let [held, tokens, plain, extra] = [0, 0, 0, 0];
  for (const u of turns.values()) {
    const [a, b, c] = [u.input_tokens ?? 0, u.cache_creation_input_tokens ?? 0, u.cache_read_input_tokens ?? 0];
    const usd = a * pNew + b * pFresh + c * pCached;
    held = Math.max(held, a + b + c);
    tokens += a + b + c;
    plain += usd;
    if (a + b + c > LINE) extra += (STEEP - 1) * usd;
  }
  return { did: { read: [...read], kept: [...kept], returned: [...returned] }, held, tokens, plain, extra, turns: turns.size, searches };
};

const sum = <T>(xs: T[], f: (x: T) => number): number => xs.reduce((n, x) => n + f(x), 0);
const pct = (a: number, b: number): string => (b ? `${Math.round((100 * a) / b)}%` : "-");
export const told = (rows: Row[]): string => {
  const ways = WAYS.filter((w) => rows.some((r) => r.way === w));
  // Only questions every way that answers all of them got to, so nobody is compared on other ones.
  const full = ways.filter((w) => w !== "none");
  const both = new Set(rows.map((r) => r.n).filter((n) => full.every((w) => rows.some((r) => r.way === w && r.n === n))));
  const line = (label: string, pick: (r: Row) => boolean) => ways.map((w) => {
    const rs = rows.filter((r) => r.way === w && both.has(r.n) && pick(r));
    if (!rs.length) return "";
    const l = (f: (x: Life) => number) => sum(rs, (r) => f(r.life));
    const regret = rs.filter((r) => r.regret !== null);
    return `${label.padEnd(22)}${w.padEnd(8)}${String(rs.length).padStart(4)}  right ${pct(sum(rs, (r) => r.right.length), sum(rs, (r) => r.fields)).padStart(4)}  cents each ${(100 * sum(rs, (r) => r.usd) / rs.length).toFixed(2)} (${(100 * sum(rs, (r) => r.plainUsd) / rs.length).toFixed(2)} plain)  held ${String(Math.round(sum(rs, (r) => r.held) / rs.length / 1000)).padStart(3)}k  known ${l((x) => x.known)} kept ${pct(l((x) => x.kept), l((x) => x.known))} back ${pct(l((x) => x.returned), l((x) => x.known))} not again ${pct(l((x) => x.notAgain), l((x) => x.known))} used ${pct(l((x) => x.used), l((x) => x.known))}  pages read again ${l((x) => x.readAgain)} of ${l((x) => x.read)}  out of date ${sum(rs, (r) => r.stale.length)}${regret.length ? `  money kept ${pct(regret.length - sum(regret, (r) => r.regret ?? 0), regret.length)}` : ""}`;
  }).filter(Boolean).join("\n");
  return [`${both.size} questions all of them answered`, line("all", () => true), ...PHASES.map((p) => line(p, (r) => r.phase === p)), "The same form of question, all through:", ...PHASES.flatMap((p) => (["new", "known"] as const).map((s) => line(`${p.slice(0, 13)}, ${s}`, (r) => r.phase === p && r.sort === s)))].filter(Boolean).join("\n");
};

const main = async (): Promise<void> => {
  const named = opt("told");
  if (named) { console.log(told((JSON.parse(readFileSync(join(ROOT, "runs", `${named}.json`), "utf8")) as Kept).rows)); return; }
  // What each session did, read from its log again: for when the reading changes and the agents don't.
  const again = opt("recount");
  if (again) {
    const at = join(ROOT, "runs", `${again}.json`);
    const was = JSON.parse(readFileSync(at, "utf8")) as Kept;
    const w = world(was.seed);
    const ids = new Set(w.sources.map((s) => s.id));
    for (const way of WAYS) {
      const before: Did[] = [];
      for (const r of was.rows.filter((x) => x.way === way).sort((a, b) => a.n - b.n)) {
        const { did } = readLog(readFileSync(join(ROOT, "runs", "raw", again, `${way}-${String(r.n).padStart(3, "0")}.jsonl`), "utf8"), ids);
        const a = w.asks[r.n - 1];
        if (!a) throw new Error(`no question ${r.n}`);
        Object.assign(r, { did, life: life(w, a, r.right, before, did) });
        before.push(did);
      }
    }
    writeFileSync(at, `${JSON.stringify(was, null, 1)}\n`);
    console.log(told(was.rows));
    return;
  }
  const CAP = Number(opt("cap"));
  if (!(CAP > 0)) throw new Error("Give --cap: the most dollars this may cost, counting what it's picked up from.");
  const why = ready("claude");
  if (why) throw new Error(why);
  const EACH = 0.4;
  const resume = opt("resume");
  const was = resume ? (JSON.parse(readFileSync(join(ROOT, "runs", `${resume}.json`), "utf8")) as Kept) : null;
  const seed = was?.seed ?? Number(opt("seed") ?? 1);
  const model = was?.model ?? opt("model") ?? "haiku";
  const sha = sh("git", ["rev-parse", "--short", "HEAD"]).stdout.trim();
  const name = resume ?? `${localDay()}-learn-${sha}-market${seed}-${new Date().toISOString().slice(11, 16).replace(":", "")}`;
  const raws = join(ROOT, "runs", "raw", name);
  mkdirSync(raws, { recursive: true });
  const work = was?.work ?? mkdtempSync(join(process.env.THREE_TMP ?? tmpdir(), "learn-"));
  const ways = WAYS.filter((w) => !opt("ways") || opt("ways")?.split(",").includes(w));
  const run: Kept = was ?? { at: new Date().toISOString(), sha, seed, model, work, prefix: ways.includes("cofork") ? installTract(work) : "", places: {}, rows: [], broke: [] };
  const keep = () => writeFileSync(join(ROOT, "runs", `${name}.json`), `${JSON.stringify(run, null, 1)}\n`);
  const w = world(seed);
  const ids = new Set(w.sources.map((s) => s.id));
  const to = Number(opt("to") ?? TOTAL);
  // What can be looked up before and after the news, outside every repo and named for nothing.
  for (const [f, upto] of [["a", NEWS], ["b", TOTAL]] as const) writeFileSync(join(work, `${f}.json`), JSON.stringify(w.sources.filter((s) => s.from <= upto).map(({ id, title, day, kind, text }) => ({ id, title, day, kind, text }))));
  let held = 0;
  let stop = "";
  const spent = () => sum(run.rows, (r) => r.usd);

  const setUp = async (way: Way, i: number): Promise<Place> => {
    const p = await place(join(work, `shop-${i + 1}`), run.prefix);
    const bin = join(p.dir, "tools");
    mkdirSync(bin);
    for (const [cmd, file] of [["sources", "learn-sources.mjs"], ...(way === "shared" ? [["kit", "three-kit.mjs"]] : [])] as [string, string][]) { copyFileSync(join(ROOT, "scripts", "runs", file), join(bin, cmd)); chmodSync(join(bin, cmd), 0o755); }
    writeRepo(p, { "README.md": `# ${BUSINESS.name}\n\n${BUSINESS.promise}.\n\nFor ${BUSINESS.buyer.toLowerCase()}.\n`, ...(way === "notes" ? { "NOTES.md": `# ${BUSINESS.name}\n` } : {}) });
    git(p, "init", "-q", "-b", "main");
    git(p, "add", "-A");
    git(p, "commit", "-q", "-m", "Start");
    if (way === "cofork") {
      const m = await mcp(p);
      await m.call("start_product", { dir: p.repo, name: BUSINESS.name, promise: BUSINESS.promise, buyer: BUSINESS.buyer, offer: BUSINESS.price, audiences: [{ id: "buyers", who: BUSINESS.buyer }], claims: [{ id: "text", text: "Staff swap shifts by text", source: "README.md#Staff swap shifts by text" }], agent: "seed" }).finally(() => m.stop());
    }
    return p;
  };
  const ask = async (way: Way, p: Place, a: Ask): Promise<void> => {
    if (spent() + held + EACH > CAP) { stop = `Stopped at the cap: $${spent().toFixed(2)} of $${CAP}`; return; }
    held += EACH;
    const bin = join(p.dir, "tools");
    const own = ownEnv();
    const theirs = Object.fromEntries(Object.entries(p.env).filter(([k]) => (way === "cofork" ? k !== "HOME" && k !== "PATH" : k.startsWith("GIT_"))));
    const env = { ...own, ...theirs, PATH: `${bin}:${way === "cofork" ? `${p.env.PATH ?? ""}:` : ""}${own.PATH ?? ""}`, HOME: own.HOME ?? homedir(), CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", SOURCES: join(work, a.n > NEWS ? "b.json" : "a.json"), SOURCES_LOG: join(p.dir, "searches.jsonl"), KIT_DIR: join(p.dir, "shared") };
    const config = join(p.dir, "mcp.json");
    writeFileSync(config, JSON.stringify({ mcpServers: way === "cofork" ? { tract: { type: "stdio", command: p.tract, args: ["mcp"], env: p.env } } : {} }));
    const mine = ["sources", ...(way === "shared" ? ["kit"] : [])];
    const tools = [...["ls", "cat", "head", "tail", "grep", "wc", "echo", ...mine, ...mine.map((c) => join(bin, c))].map((c) => `Bash(${c}:*)`), ...(way === "cofork" ? ["mcp__tract"] : [])];
    const t0 = Date.now();
    const raw = await new Promise<string>((done) => {
      const child = spawn("claude", ["-p", prompt(a, way), "--model", model, "--output-format", "stream-json", "--verbose", "--setting-sources", "project", "--strict-mcp-config", "--mcp-config", config, "--no-session-persistence", "--no-chrome", "--max-turns", "60", "--max-budget-usd", String(EACH), "--permission-mode", "acceptEdits", "--permission-prompts", "none", "--allowedTools", ...tools, "--disallowedTools", "WebSearch", "WebFetch", "Task", "Agent"], { cwd: p.repo, env, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      child.stdout.setEncoding("utf8").on("data", (d: string) => (out += d));
      child.stderr.setEncoding("utf8").on("data", (d: string) => (out += `\n--- ${d}`));
      const t = setTimeout(() => child.kill("SIGTERM"), 8 * 60_000);
      child.on("close", () => { clearTimeout(t); writeFileSync(join(raws, `${way}-${String(a.n).padStart(3, "0")}.jsonl`), out); done(out); });
    });
    held -= EACH;
    const s = readClaude(raw);
    const log = readLog(raw, ids);
    // Never started (signed out, a limit): nothing was measured, so it's asked again when this is picked up.
    if (!log.turns || (s.costUsd ?? 0) === 0) { stop = `${way} ${a.n} never got going: ${s.ended} ${raw.slice(-300)}`; run.broke.push(stop); keep(); return; }
    const answer = readAnswer(s.said);
    const m = mark(a, answer);
    const before = run.rows.filter((r) => r.way === way).map((r) => r.did);
    // Said what was true before the news, after it.
    const got = (answer?.answers ?? {}) as Obj;
    const stale = a.n > NEWS ? m.wrong.filter((f) => { const [one] = a.fields[f]?.on ?? []; return a.fields[f]?.on.length === 1 && one && !f.endsWith("_changed") && String(got[f]) === String(standing(w, NEWS, one)?.value); }) : [];
    const usd = s.costUsd ?? EACH;
    // The surcharge for holding a lot at once is on what's written in those turns too: what's over what it held is taken in the same share.
    const plainUsd = log.extra ? usd * ((log.plain + (usd - log.plain - log.extra) / STEEP) / usd) : usd;
    run.rows.push({ n: a.n, way, phase: a.phase, sort: a.sort, fields: Object.keys(a.fields).length, right: m.right, wrong: m.wrong, blank: m.blank, regret: m.regret, usd, plainUsd: Math.min(usd, plainUsd), held: log.held, tokens: log.tokens, turns: log.turns, seconds: Math.round((Date.now() - t0) / 1000), searches: log.searches, ended: s.ended, did: log.did, life: life(w, a, m.right, before, log.did), stale });
    keep();
    console.log(`${way} ${a.n} ${a.sort}: ${m.right.length} of ${Object.keys(a.fields).length}, $${usd.toFixed(3)}, ${log.did.read.length} pages. $${spent().toFixed(2)}`);
  };

  try {
    await Promise.all(ways.map(async (way, i) => {
      const at = (run.places[way] ??= await setUp(way, i));
      keep();
      for (const a of (way === "none" ? sample(w.asks) : w.asks).filter((x) => x.n <= to && !run.rows.some((r) => r.way === way && r.n === x.n))) { if (stop) return; await ask(way, at, a); }
    }));
  } finally {
    if (run.prefix && existsSync(run.prefix)) spawnSync("pkill", ["-f", run.prefix]);
    run.rows.sort((a, b) => a.n - b.n || WAYS.indexOf(a.way) - WAYS.indexOf(b.way));
    keep();
  }
  console.log(`\n${told(run.rows)}\n\n${stop ? `${stop}\n` : ""}$${spent().toFixed(2)} of $${CAP}. runs/${name}.json. To carry on: --resume ${name}`);
};
if (process.argv[1]?.endsWith("learn.ts")) await main();
