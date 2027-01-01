// One night, one real business, three ways (scripts/runs/night.ts): node scripts/night.ts --money 5 --at 4 --cap 20
//   --pack <folder>   the business, as its founder would hand it over. Kept out of this repo.
//   --ways a,b        only these. --round 1: which of the repeats it is. --in <name>: keep it with an earlier run
//   --check <name>    have what was handed over checked, all ways' together, by somebody told nothing of who made it
// Paid, in Claude Code's own count of what it used. Every agent's shell has no way out to the network and
// writes only in its own folder; pages are read through Claude Code's own search and fetch. What was made
// stays in runs/raw (not in git): it names real people and a real business.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { addDays, localDay } from "../src/core/dates.ts";
import { installTract, ownEnv, ready, ROOT, sh } from "./runs/agents.ts";
import { alone, check, type Checked, forWork, HAND, type Item, LEAD, lead, look, morning, moved, planOf, readCheck, readPacket, repeated, type Session, stands, type Way, WAYS, worker } from "./runs/night.ts";
import { readClaude, type Stream } from "./runs/score.ts";
import { readAnswer } from "./runs/side.ts";
import { git, mcp, place, type Place } from "./runs/tract.ts";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const why = ready("claude");
if (why) throw new Error(why);
const RAW = join(ROOT, "runs", "raw");
const CAP = Number(opt("cap"));
if (!(CAP > 0)) throw new Error("Give --cap: the most dollars this may use.");
let spent = 0;
let held = 0;

interface Ask { prompt: string; cwd: string; env: Record<string, string>; config: string; model: string; most: number; minutes: number; log: string; write: string[]; helpers: boolean; tools: string[] }
// It can read its own folder and the web, and nothing of the person's.
const settings = (write: string[]): string => JSON.stringify({
  sandbox: { enabled: true, failIfUnavailable: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: false, filesystem: { allowWrite: write, denyRead: [`${homedir()}/`] }, network: { strictAllowlist: true, allowedDomains: [] } },
  permissions: { blockReadsOutsideWorkingDirectories: true, denyInsteadOfPrompting: true, deny: [`Read(/${homedir()}/**)`] },
});
// The plan's limit isn't the agent's failure: everybody waits for it, and the turn is taken again.
const limited = (raw: string, s: Stream): boolean => (s.costUsd ?? 0) < 0.02 && /usage limit|rate.?limit|hit your .{0,20}limit|overloaded/i.test(raw.slice(-4000));
const claude = async (a: Ask): Promise<{ s: Stream; seconds: number; web: string[] }> => {
  for (let tries = 0; ; tries++) {
    if (spent + held + a.most > CAP) throw new Error(`Stopped at the cap: $${spent.toFixed(2)} used and $${held.toFixed(2)} held of $${CAP}`);
    held += a.most;
    const t0 = Date.now();
    const raw = await new Promise<string>((done) => {
      const child = spawn("claude", ["-p", a.prompt, "--model", a.model, "--output-format", "stream-json", "--verbose", "--setting-sources", "project", "--settings", settings(a.write), "--strict-mcp-config", "--mcp-config", a.config, "--no-session-persistence", "--no-chrome", "--max-budget-usd", a.most.toFixed(2), "--permission-mode", "acceptEdits", "--permission-prompts", "none", "--allowedTools", "WebSearch", "WebFetch", "Bash", "Read", "Glob", "Grep", "Write", "Edit", ...(a.helpers ? ["Agent"] : []), ...a.tools, ...(a.helpers ? [] : ["--disallowedTools", "Agent", "Task"])], { cwd: a.cwd, env: a.env, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      child.stdout.setEncoding("utf8").on("data", (d: string) => (out += d));
      child.stderr.setEncoding("utf8").on("data", (d: string) => (out += `\n--- ${d}`));
      const t = setTimeout(() => child.kill("SIGTERM"), a.minutes * 60_000);
      child.on("close", () => { clearTimeout(t); writeFileSync(a.log, out); done(out); });
    });
    const s = readClaude(raw);
    held -= a.most;
    if (limited(raw, s) && tries < 40) {
      spent += s.costUsd ?? 0;
      console.log(`  The plan's limit was reached. Trying again in 10 minutes.`);
      await new Promise((r) => setTimeout(r, 600_000));
      continue;
    }
    // One that was stopped before it said what it cost is counted at the most it could have.
    spent += s.costUsd ?? a.most;
    const web = raw.split("\n").flatMap((l) => { try { const e = JSON.parse(l) as { type?: string; message?: { content?: { type?: string; name?: string; input?: { query?: string; url?: string } }[] } }; return e.type === "assistant" ? (e.message?.content ?? []).flatMap((c) => (c.type === "tool_use" && (c.name === "WebSearch" || c.name === "WebFetch") ? [c.input?.query ?? c.input?.url ?? ""] : [])) : []; } catch { return []; } });
    return { s, seconds: Math.round((Date.now() - t0) / 1000), web };
  }
};

interface Night { way: Way; round: number; money: number; at: number; used: number; stopped: string; sessions: Session[]; shares: unknown[]; items: Item[]; checks?: (Checked | null)[]; broke?: string }
interface Kept { at: string; sha: string; nights: Night[] }
const name = opt("check") ?? opt("in") ?? `${localDay()}-night-${sh("git", ["rev-parse", "--short", "HEAD"]).stdout.trim()}-${new Date().toISOString().slice(11, 16).replace(":", "")}`;
const dir = join(RAW, name);
mkdirSync(dir, { recursive: true });
const file = join(dir, "night.json");
const kept: Kept = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Kept) : { at: new Date().toISOString(), sha: sh("git", ["rev-parse", "--short", "HEAD"]).stdout.trim(), nights: [] };
const keep = (): void => writeFileSync(file, `${JSON.stringify(kept, null, 1)}\n`);
const base = (): Record<string, string> => ({ ...ownEnv(), CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" });

// What gives the next agent its turn in Cofork, and the person who gave the goal its money. Cofork says who
// goes next and with how much; nothing in it starts an agent yet, so this does.
interface Turns { give(): Promise<string>; take(): Promise<{ at: string; on: string; gives: number; says: string } | string>; end(at: string, usd: number, note: string): Promise<void>; shares(): Promise<unknown> }
const turns = async (p: Place, work: number, atOnce: number): Promise<Turns> => {
  for (const [k, v] of Object.entries(p.env)) if (k.startsWith("TRACT_")) process.env[k] = v;
  const { createGtm } = await import("../src/app.ts");
  const { createEnv } = await import("../src/env/index.ts");
  const { connectStore } = await import("../src/shared/storehost.ts");
  const { makeKey, signWant } = await import("../src/protocol/sign.ts");
  const { newId } = await import("../src/protocol/client.ts");
  const gtm = await createGtm(await connectStore(p.env.TRACT_STORE, p.env.TRACT_DB ? { sqlite: p.env.TRACT_DB } : {}), () => Promise.resolve([]));
  const env = createEnv(gtm);
  const key = await makeKey();
  const you = await gtm.statements.speaker((await gtm.statements.addKey({ name: "Founder", is: "person", publicKey: key.public })).token);
  if (!you) throw new Error("No key for the founder");
  const timer = { key: "mcp:Night timer", who: { name: "Night timer", is: "agent" as const }, publicKey: "", reads: null, speaks: null, people: null };
  const space = (await env.look({}, you)).groups.find((g) => g.kind === "product")?.things[0]?.at ?? "";
  if (!space) throw new Error("Cofork has no business in it");
  const all = async (kind: string) => (await env.look({ at: space, kind, limit: 200 }, you)).groups[0]?.things ?? [];
  let goal = "";
  const want = async (act: string, input: Record<string, unknown>, on: string) => {
    const [r] = await env.say([{ id: newId(), space, is: "want", act, input, on }], timer);
    return { was: r?.was ?? "", says: r && "says" in r ? (r.says ?? "") : "" };
  };
  return {
    async give() {
      const ideas = await all("idea");
      const goals = (await all("goal")).filter((g) => !g.at.includes("/aim-"));
      const on = (g: string) => ideas.filter((i) => i.links?.some((l) => l.to === g)).length;
      goal = goals.sort((a, b) => on(b.at) - on(a.at))[0]?.at ?? "";
      if (!goal) return "There's no goal to give it to.";
      const s = { id: newId(), space, is: "want" as const, act: "give-resources", input: { work, money: 0, decisions: 10, people: 50, at_once: atOnce, until: addDays(localDay(), 2) }, on: goal };
      const [r] = await env.say([{ ...s, signed: await signWant(key.key.privateKey, s) }], you);
      return `${on(goal)} strategies. ${r && "says" in r ? r.says : JSON.stringify(r)}`;
    },
    async take() {
      // A lead that set no goal the first time may have since.
      if (!goal) { const g = await this.give(); if (!goal) return g; }
      const r = await want("take-turn", { minutes: 40 }, goal);
      const m = /^Yours: (\S+), with \$([\d.]+) .*?“(.*?)”/.exec(r.says);
      return m ? { at: m[1] ?? "", gives: Number(m[2]), on: m[3] ?? "", says: r.says } : r.says || r.was;
    },
    async end(at, usd, note) { await want("end-turn", { spent: Math.round(usd * 100) / 100, note: note.slice(0, 900) }, at); },
    shares: async () => (await all("share")).find((s) => s.links?.some((l) => l.to === goal))?.data ?? null,
  };
};

const night = async (w: Way, round: number, pack: string, prefix: string, work: string): Promise<Night> => {
  const plan = planOf(Number(opt("money") ?? 5), Number(opt("at") ?? 4));
  const n: Night = { way: w, round, money: plan.money, at: plan.at, used: 0, stopped: "", sessions: [], shares: [], items: [] };
  const logs = join(dir, `${w}-${round}`);
  mkdirSync(logs, { recursive: true });
  // The folder doesn't say which way it is: the agents can see it.
  const p = await place(mkdtempSync(join(work, "shop-")), prefix);
  try {
    cpSync(pack, p.repo, { recursive: true });
    mkdirSync(join(p.repo, "made"));
    if (w === "alone") writeFileSync(join(p.repo, "NOTES.md"), "# Notes\n");
    git(p, "init", "-q", "-b", "main");
    git(p, "add", "-A");
    git(p, "commit", "-q", "-m", "Start");
    const shared = join(p.dir, "shared");
    mkdirSync(shared);
    const bin = join(p.dir, "tools");
    mkdirSync(bin);
    if (w === "files") { copyFileSync(join(ROOT, "scripts", "runs", "three-kit.mjs"), join(bin, "kit")); chmodSync(join(bin, "kit"), 0o755); }
    if (w === "cofork") {
      const m = await mcp(p);
      await m.call("start_product", { dir: p.repo, name: "RodentRadar", promise: "See where something moved in your building overnight", buyer: "Homes, businesses and pest professionals with a rodent problem", offer: "$295 once", audiences: [{ id: "homes", who: "Homes with mice or rats" }, { id: "pros", who: "Pest professionals" }], claims: [{ id: "sensors", text: "Eight wireless motion sensors and a base station", source: "BUSINESS.md#Eight wireless motion sensors and a base station" }], agent: "seed" }).finally(() => m.stop());
    }
    const theirs = Object.fromEntries(Object.entries(p.env).filter(([k]) => k.startsWith("GIT_")));
    const env = { ...base(), ...theirs, PATH: `${bin}:${ownEnv().PATH ?? ""}`, KIT_DIR: shared, KIT_KINDS: "strategies,work,found,people,notes", KIT_SAYS: "Strategies: {\"name\", \"who\", \"why\", \"has_to_show\", \"state\"}. Work: what you're on, so others don't do it too. Found: what's been found out, with its address. Notes: for whoever is next." };
    const config = join(p.dir, "mcp.json");
    writeFileSync(config, JSON.stringify({ mcpServers: w === "cofork" ? { tract: { type: "stdio", command: p.tract, args: ["mcp"], env: p.env } } : {} }));
    let count = 0;
    const left = (): number => plan.money - n.used - plan.morning;
    const go = async (role: Session["role"], prompt: string, model: string, most: number, on = ""): Promise<Stream> => {
      const id = `${String(++count).padStart(3, "0")}-${role}`;
      const { s, seconds, web } = await claude({ prompt, cwd: p.repo, env, config, model, most, minutes: role === "alone" ? 240 : 25, log: join(logs, `${id}.jsonl`), write: [shared], helpers: role === "alone", tools: w === "cofork" ? ["mcp__tract"] : [] });
      const usd = s.costUsd ?? most;
      n.used += usd;
      n.sessions.push({ id, role, model, usd, seconds, ended: s.ended, on, web });
      console.log(`  ${w} ${round} ${id}${on ? ` (${on.slice(0, 50)})` : ""}: ${seconds}s, ${s.tractCalls + s.otherCalls} calls, ${s.ended}, $${usd.toFixed(2)}. $${n.used.toFixed(2)} of $${plan.money}`);
      if (n.sessions.length <= 2 && !s.tractCalls && !s.otherCalls) throw new Error(`${id} never got going: ${s.ended} ${s.said.slice(0, 300)}`);
      return s;
    };
    const said = (s: Stream): string => { const m = /^\W*STOP\b.*$/m.exec(s.said.trim().split("\n").at(-1) ?? ""); return m ? m[0] : ""; };

    if (w === "alone") {
      for (let i = 0; i < 12 && left() > Math.max(0.5, plan.money * 0.08) && !n.stopped; i++) n.stopped = said(await go("alone", alone(plan, left(), i === 0), LEAD, left()));
    } else {
      await go("lead", lead(plan, w), LEAD, plan.plan);
      const t = w === "cofork" ? await turns(p, forWork(plan), plan.at) : null;
      if (t) console.log(`  ${w} ${round}: ${await t.give()}`);
      const hands = new Set<Promise<void>>();
      const marks = [1 / 3, 2 / 3].map((x) => plan.plan + forWork(plan) * x);
      let broke: Error | null = null;
      let out = 0;
      let extra = 0;
      for (;;) {
        if (broke) break;
        if (marks.length && n.used >= (marks[0] ?? 0)) {
          marks.shift();
          n.stopped = said(await go("lead", look(plan, w, left() - out), LEAD, plan.review));
          if (n.stopped) break;
        }
        const room = left() - out - marks.length * plan.review;
        if (hands.size >= plan.at || room < 0.25) {
          if (!hands.size) break;
          await Promise.race(hands);
          continue;
        }
        const turn = t ? await t.take() : null;
        if (typeof turn === "string") {
          // Nobody can have a turn: once those going are done, the lead looks again, twice at most.
          if (hands.size) { await Promise.race(hands); continue; }
          console.log(`  ${w} ${round}: ${turn}`);
          if (extra++ >= 2 || room < plan.review + 0.25) { n.stopped = turn; break; }
          n.stopped = said(await go("lead", look(plan, w, room), LEAD, plan.review));
          if (n.stopped) break;
          continue;
        }
        const most = Math.min(room, turn?.gives ?? plan.turn);
        out += most;
        if (t) n.shares.push({ used: n.used, share: await t.shares() });
        const one = go("worker", worker(turn ? { ...plan, turn: most } : plan, w, turn?.says ?? ""), HAND, most, turn?.on ?? "")
          .then(async (s) => { if (t && turn) await t.end(turn.at, s.costUsd ?? most, s.said); })
          .catch((e: unknown) => { broke = e as Error; })
          .finally(() => { out -= most; hands.delete(one); });
        hands.add(one);
      }
      await Promise.all(hands);
      if (t) n.shares.push({ used: n.used, share: await t.shares() });
      if (broke) throw broke as Error;
    }
    await go("morning", morning(plan, w), LEAD, Math.max(plan.morning, Math.min(plan.money - n.used, plan.morning * 2)));
    n.items = readPacket(readFileSync(join(p.repo, "packet.json"), "utf8"), plan.items);
  } catch (e) {
    n.broke = (e as Error).message;
    console.log(`BROKE ${w} ${round}: ${n.broke}`);
  }
  cpSync(p.repo, join(logs, "repo"), { recursive: true });
  if (existsSync(join(p.dir, "shared"))) cpSync(join(p.dir, "shared"), join(logs, "shared"), { recursive: true });
  return n;
};

const told = (): string => kept.nights.map((n) => {
  const r = repeated(n.sessions);
  const c = (n.checks ?? []).filter((x): x is Checked => x !== null);
  return `${n.way} ${n.round}: $${n.used.toFixed(2)} of $${n.money}, ${n.sessions.length} sessions, ${n.items.length} handed over${n.checks ? `, ${c.filter(stands).length} stand, ${c.filter((x) => x.buying).length} with real buying (${c.reduce((s, x) => s + x.people, 0)} people), ${c.filter((x) => x.ready).length} ready, ${c.reduce((s, x) => s + x.holds, 0)} of ${c.reduce((s, x) => s + x.of, 0)} proofs hold` : ""}; ${r.again} of ${r.of} searches and pages repeated${n.stopped ? `; ${n.stopped}` : ""}${n.broke ? `; BROKE ${n.broke}` : ""}${n.way === "cofork" ? `\n${moved(n.sessions).map((m) => `    ${m.on}: $${m.first.toFixed(2)} then $${m.second.toFixed(2)}`).join("\n")}` : ""}`;
}).join("\n");

if (opt("check")) {
  const all = kept.nights.flatMap((n) => n.items.map((item, i) => ({ n, item, i })));
  // In the order of their titles, so nothing says which came together.
  all.sort((a, b) => a.item.title.localeCompare(b.item.title));
  const bench = mkdtempSync(join(process.env.NIGHT_TMP ?? tmpdir(), "check-"));
  const pack = opt("pack") ?? join(RAW, "night-pack");
  const config = join(bench, "none.json");
  writeFileSync(config, JSON.stringify({ mcpServers: {} }));
  mkdirSync(join(dir, "checks"), { recursive: true });
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let k = next++; k < all.length; k = next++) {
      const { n, item, i } = all[k] as (typeof all)[number];
      n.checks ??= n.items.map(() => null);
      if (n.checks[i]) continue;
      const at = join(bench, `thing-${k}`);
      mkdirSync(at);
      copyFileSync(join(pack, "BUSINESS.md"), join(at, "BUSINESS.md"));
      for (const f of item.files) { const from = join(dir, `${n.way}-${n.round}`, "repo", f); if (existsSync(from)) cpSync(from, join(at, f), { recursive: true }); }
      const { s } = await claude({ prompt: check(item, localDay()), cwd: at, env: base(), config, model: HAND, most: 0.6, minutes: 20, log: join(dir, "checks", `${k}.jsonl`), write: [], helpers: false, tools: [] });
      n.checks[i] = readCheck(readAnswer(s.said));
      console.log(`  ${k + 1}/${all.length} ${n.checks[i] ? (stands(n.checks[i] as Checked) ? "stands" : "doesn't stand") : "not read"}: ${item.title.slice(0, 70)} ($${(s.costUsd ?? 0).toFixed(2)})`);
      keep();
    }
  }));
} else {
  const pack = opt("pack") ?? join(RAW, "night-pack");
  if (!existsSync(join(pack, "BUSINESS.md"))) throw new Error(`No BUSINESS.md in ${pack}`);
  const ways = WAYS.filter((w) => !opt("ways") || opt("ways")?.split(",").includes(w));
  const work = mkdtempSync(join(process.env.NIGHT_TMP ?? tmpdir(), "night-"));
  try {
    const prefix = opt("prefix") ?? (ways.includes("cofork") ? installTract(work) : work);
    const round = Number(opt("round") ?? 1);
    const one = async (w: Way): Promise<void> => { const n = await night(w, round, pack, prefix, work); kept.nights.push(n); keep(); };
    // Side by side when they're small. Twenty agents at once is one way at a time.
    if (args.includes("--together")) await Promise.all(ways.map(one));
    else for (const w of round % 2 ? ways : [...ways].reverse()) await one(w);
  } finally {
    spawnSync("pkill", ["-f", join(work, "prefix")]);
    console.log(`Kept ${work}: ${readdirSync(work).length} folders`);
  }
}
console.log(`\n${told()}\n\n$${spent.toFixed(2)} of $${CAP}. runs/raw/${name}`);
process.exit(0);
