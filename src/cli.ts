// tract: one command, run from any product repo.
//   tract setup                   once per computer: tract on your PATH, the app built, Tract in Applications, the MCP in Claude Code
//   tract init [slug] [Name]      write a blank .tract file here (or /mcp__tract__start in Claude Code drafts it from the code)
//   tract                         open the board
//   tract status                  every product: its bet, its test, its number, what's due
//   tract check [--strict] [--web]   fail when a fact's proof changed or is gone (CI and the commit hook); --web reads pages too
//   tract hooks                   run tract check before every commit in this repo
//   tract facts                   each fact and whether its code still proves it
//   tract facts confirm <id|--all>   confirm facts whose proof you checked
//   tract facts --history <id>    every version a fact (or belief, number, decision) has had, and who made each
//   tract mcp                     serve the agent interface over stdio
//   tract connect                 how to add the tract MCP to Codex, Cursor, T3 Code or any other agent
//   tract watch [product]         every write to a product as it happens, in plain words
//   tract ci [product]            the GTM's checks (bet, copy, facts, links, numbers, frames); exits 1 on a red
//   tract channels [id|query] [--json]   how each channel works: limits, delivery links, rules, APIs, with sources
//   tract outcomes [product] [--json]     what came back by ref: totals per piece of copy, and the bet's count
//   tract outcomes add <ref> <kind> [value] [--currency USD] [--on YYYY-MM-DD] [--source you] [--source-ref id] [--product p]
//                                 log one result by hand (visit, signup, payment, reply, install, other)
//   tract results pull [product]  read the tools you granted for results by ref since the last pull (Haiku, $0.10 cap)
//   tract doctor                  check the setup

import { execFile, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, statSync, symlinkSync, unlinkSync, writeFileSync, type Stats } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createGtm, type Gtm } from "./app.ts";
import { createAgentRunner } from "./canvas/runner.ts";
import { quoted } from "./core/claimtext.ts";
import { channelRecord, INDEX_VERSION, resolveChannels, type ChannelRecord } from "./core/distribution.ts";
import type { Claim, GateItem, GtmChecks, PortfolioRow } from "./core/types.ts";
import { startMcp } from "./mcp/server.ts";
import { startServer } from "./server/http.ts";
import { appUrl, ensureApp } from "./server/launch.ts";
import { defaultDbPath, openDb } from "./shared/db.ts";
import { checkOffer, factState, FIX_IN_APP } from "./truth/check.ts";
import { outcomes, pageReader } from "./cli/results.ts";
import { startResultsSchedule } from "./canvas/results.ts";
import { shortDay, sinceLine } from "./core/dates.ts";
import { expandHome, installHook, startRepo } from "./truth/start.ts";

const [cmd = "open", ...args] = process.argv.slice(2);
const cwd = process.cwd();
const out = (s: string): void => void process.stdout.write(`${s}\n`);
const fail = (s: string): never => {
  process.stderr.write(`tract: ${s}\n`);
  process.exit(1);
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
// Run a step whose errors are meant for the person: print the reason and stop.
const attempt = <T>(f: () => T): T => {
  try {
    return f();
  } catch (e) {
    return fail(message(e));
  }
};
const pad = (s = "", n = 19) => s.padEnd(n);
const ran = (r: ReturnType<typeof spawnSync>) => !r.error && r.status === 0;
const gh = Boolean(process.env.GITHUB_ACTIONS);
// A finding as GitHub annotates it in CI, else as a line with its mark.
const finding = (level: "fail" | "warn", text: string) => (gh ? `::${level === "fail" ? "error" : "warning"} title=tract::${text}` : `${level === "fail" ? "✗" : "!"} ${text}`);

const BIN = fileURLToPath(new URL("../bin/tract.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WEB = fileURLToPath(new URL("../dist/web/index.html", import.meta.url));
const WEB_SRC = fileURLToPath(new URL("../web/src", import.meta.url));
const APP = join(homedir(), "Applications", "Tract.app");

// The app needs building when it never was, or its sources changed since.
const appStale = (): boolean => {
  if (!existsSync(WEB)) return true;
  const built = statSync(WEB).mtimeMs;
  const newer = (dir: string): boolean => readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory() ? newer(join(dir, e.name)) : statSync(join(dir, e.name)).mtimeMs > built));
  return newer(WEB_SRC);
};

// The node on PATH (a stable link), not this process's versioned install, so a
// Node upgrade doesn't break the MCP or the app.
const NODE = ((): string => {
  const w = spawnSync("which", ["node"], { encoding: "utf8" });
  return w.status === 0 && w.stdout.trim() ? w.stdout.trim() : process.execPath;
})();
const MCP_ADD = ["mcp", "add", "--scope", "user", "tract", "--", NODE, BIN, "mcp"];
// Codex (and T3 Code, which runs Codex and Claude Code with their own settings).
const CODEX_ADD = ["mcp", "add", "tract", "--", NODE, BIN, "mcp"];
const codexAdded = (): boolean | null => {
  const r = spawnSync("codex", ["mcp", "get", "tract"], { encoding: "utf8" });
  return r.error ? null : r.status === 0;
};
// Whether Claude Code has an MCP by that name running Tract: null without Claude Code,
// "stale" when the name runs another command.
const mcpAdded = (name = "tract"): boolean | "stale" | null => {
  const r = spawnSync("claude", ["mcp", "get", name], { encoding: "utf8" });
  if (r.error) return null;
  if (r.status !== 0) return false;
  return r.stdout.includes(`Command: ${NODE}`) && r.stdout.includes(`Args: ${BIN} mcp`) ? true : "stale";
};

const hasTract = (dir: string): boolean => existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".tract"));
// Tract, with this repo registered when it has a .tract file.
const gtm = (register = true): Gtm => {
  const g = createGtm(openDb());
  if (register && hasTract(cwd)) attempt(() => g.truth.register(cwd));
  return g;
};

const lstat = (path: string): Stats | null => {
  try {
    return lstatSync(path);
  } catch {
    return null; // nothing at that path
  }
};

// The double-clickable app: a tiny bundle that starts Tract and opens its window. A login
// shell, so Tract finds claude and your tools the way your terminal does.
const writeApp = (): void => {
  const macos = join(APP, "Contents", "MacOS");
  mkdirSync(macos, { recursive: true });
  const keys = { CFBundleName: "Tract", CFBundleDisplayName: "Tract", CFBundleIdentifier: "dev.tract.app", CFBundleExecutable: "tract", CFBundlePackageType: "APPL", CFBundleShortVersionString: "0.4.0" };
  const dict = Object.entries(keys).map(([k, v]) => `<key>${k}</key><string>${v}</string>`);
  writeFileSync(join(APP, "Contents", "Info.plist"), ['<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">', '<plist version="1.0"><dict>', ...dict, "</dict></plist>", ""].join("\n"));
  const launcher = join(macos, "tract");
  writeFileSync(launcher, `#!/bin/zsh -l\nexec "${NODE}" "${BIN}" window\n`);
  chmodSync(launcher, 0o755);
};

// Opens the board as its own window (Chrome's app mode when it's there), else in the browser.
const openWindow = (url: string): void => {
  if (process.platform !== "darwin") {
    out(url);
    return;
  }
  const chrome = ["/Applications/Google Chrome.app", join(homedir(), "Applications", "Google Chrome.app")].find((p) => existsSync(p));
  execFile("open", chrome ? ["-na", chrome, "--args", `--app=${url}`, "--new-window"] : [url]);
};

// 1. The command, on PATH. The gtm link from before the rename goes.
const linkBin = () => {
  const binDir = join(homedir(), ".local", "bin");
  const link = join(binDir, "tract");
  mkdirSync(binDir, { recursive: true });
  const there = lstat(link);
  const stale = there?.isSymbolicLink() && readlinkSync(link) !== BIN;
  if (stale) unlinkSync(link);
  if (!there || stale) symlinkSync(BIN, link);
  out(there && !there.isSymbolicLink() ? `! ${link} exists and isn't Tract's link. Left it alone; run ${BIN} directly or remove it.` : `✓ tract is on your PATH (${link})`);
  const old = join(binDir, "gtm");
  if (lstat(old)?.isSymbolicLink() && readlinkSync(old).endsWith("/bin/gtm.mjs")) unlinkSync(old);
  if (!(process.env.PATH ?? "").split(":").includes(binDir)) out(`! Add ${binDir} to your PATH to type \`tract\`.`);
};

// 4. Claude Code, with the tract MCP in every repo. The gtm entry from before the rename goes.
const addToClaude = () => {
  const had = mcpAdded();
  if (had === null) {
    out(`! Claude Code isn't installed. After installing it, run: claude ${MCP_ADD.join(" ")}`);
    return;
  }
  if (mcpAdded("gtm") !== false) spawnSync("claude", ["mcp", "remove", "--scope", "user", "gtm"], { stdio: "ignore" });
  if (had === "stale") spawnSync("claude", ["mcp", "remove", "--scope", "user", "tract"], { stdio: "ignore" });
  if (had !== true && !ran(spawnSync("claude", MCP_ADD, { stdio: "ignore" }))) fail(`Couldn't add the MCP. Run it yourself: claude ${MCP_ADD.join(" ")}`);
  out(had === true ? "✓ Claude Code has the tract MCP" : "✓ Added the tract MCP to Claude Code, for every repo");
};

const setup = () => {
  linkBin();
  // 2. The app, built.
  if (appStale()) {
    out("… Building the app");
    if (!ran(spawnSync("pnpm", ["build"], { cwd: ROOT, stdio: "inherit" }))) fail("The build failed. Run `pnpm install && pnpm build` in the Tract folder and try again.");
  }
  out("✓ The app is built");
  // 3. Tract in Applications: double-click it, or find it with Spotlight.
  if (process.platform === "darwin") {
    writeApp();
    out(`✓ Tract is in your Applications (${APP})`);
  }
  addToClaude();
  // 5. Codex, when it's installed.
  const codex = codexAdded();
  if (codex) out("✓ Codex has the tract MCP");
  if (codex === false) out(ran(spawnSync("codex", CODEX_ADD, { stdio: "ignore" })) ? "✓ Added the tract MCP to Codex (T3 Code picks it up too)" : `! Couldn't add the MCP to Codex. Run it yourself: codex ${CODEX_ADD.join(" ")}`);
  out("Other agents (Cursor and the rest): tract connect prints what to paste.");
  out("\nNext: open Tract from Applications, or in Claude Code inside a product's repo type /mcp__tract__start.");
};

const open = async () => {
  const g = gtm();
  // Only this server runs agents, so anything still marked running lost its agent when it last stopped.
  g.requests.recover();
  // TRACT_CLAUDE names the Claude Code binary (a path, or a name that does not exist to run without an agent).
  const runner = createAgentRunner(g.requests, g.connectors, defaultDbPath(), { bin: process.env.TRACT_CLAUDE ?? "claude" });
  const url = await startServer(g, Number(process.env.TRACT_PORT ?? process.env.GTM_PORT ?? 4317), runner);
  out(`Tract is running at ${url}  (data: ${defaultDbPath()})`);
  out(runner ? "Claude Code answers requests from the board." : "Claude Code not found: requests wait for an agent connected with `tract mcp`.");
  // While it runs, results come back once a day for products with a granted tool (TRACT_PULLS=off stops it).
  const said = (t: { product: string; result?: { ok: boolean; note: string; costUsd: number | null } }) => (t.result ? [`${t.result.ok ? "✓" : "!"} Results for ${t.product}: ${t.result.note}${t.result.costUsd === null ? "" : ` ($${t.result.costUsd.toFixed(3)})`}`] : []);
  if (runner && process.env.TRACT_PULLS !== "off") startResultsSchedule(g, runner, { onTick: (ticks) => ticks.flatMap(said).forEach((l) => out(l)) });
  if (!args.includes("--no-open")) openWindow(url);
};

// One product's lines in `tract status`.
const statusOf = (r: PortfolioRow, waiting: GateItem[]): string[] => {
  const b = r.bet;
  const left = r.daysLeft === null ? "" : ` (${Math.abs(r.daysLeft)}d ${r.daysLeft < 0 ? "over" : "left"})`;
  const number = (): string => {
    if (r.counted) return `${b?.primary ?? "Count"} ${r.counted.n} (${r.counted.says})`;
    if (!r.primary) return b?.primary ? `${b.primary}: not measured yet` : "no number";
    return `${r.primary.label} ${r.primary.value}${r.primary.before === null ? "" : ` (was ${r.primary.before})`}`;
  };
  const test = b?.test ? `${b.test.pass || "no pass line"} by ${b.test.by || "no date"}${left}` : "none";
  // What waits on you, exactly as the app lists it: how many, and the most pressing.
  const [first] = waiting;
  return [
    `${r.name.padEnd(18)} ${(b?.stage ?? "testing").padEnd(8)} ${number()}`,
    `${pad()}bet: ${b?.says || "not written"}`,
    `${pad()}test: ${test}`,
    ...(r.pace ? [`${pad()}chance: ${r.pace.says}`] : []),
    ...(r.checkpoint ? [`${pad()}check: ${r.checkpoint.says}`] : []),
    ...(first ? [`${pad()}now: ${first.title}${waiting.length > 1 ? ` (${waiting.length} waiting on you)` : ""}`] : []),
  ];
};

const status = () => {
  const g = gtm();
  const rows = g.portfolio();
  if (!rows.length) fail("No products yet. Run /mcp__tract__start in Claude Code, or `tract init` in a repo.");
  for (const r of rows) out(statusOf(r, g.waiting(r.product)).join("\n"));
};

// Facts on a page that weren't read: skipped (no --web), or kept at their last status (unreachable).
const pagesUnchecked = (unchecked: Claim[], web: boolean) => {
  const n = unchecked.length;
  if (!n) return;
  const one = n === 1;
  if (!web) { out(`Skipped ${n} fact${one ? "" : "s"} proven by a web page. Run tract check --web to read ${one ? "it" : "them"}.`); return; }
  out(`! ${n} fact${one ? "" : "s"} on a page couldn't be checked, so ${one ? "it keeps its" : "they keep their"} last status: ${unchecked.map((c) => `${quoted(c.text)} (${c.unchecked ?? ""})`).join("; ")}.`);
};

const check = async () => {
  // --staged (the pre-commit hook): judge what's being committed, not what's on disk.
  if (args.includes("--staged")) process.env.TRACT_STAGED = "1";
  // Read-only: a check never registers the repo or touches the database. Pages are only read when
  // asked: the commit hook stays fast and works offline.
  const g = gtm(false);
  const repo = resolve(expandHome(args.find((a) => !a.startsWith("--")) ?? cwd));
  const web = args.includes("--web") ? await pageReader(attempt(() => g.truth.inspect(repo))) : undefined;
  const o = attempt(() => g.truth.inspect(repo, web));
  const found = checkOffer(o);
  pagesUnchecked(o.claims.filter((c) => c.unchecked && c.anchor?.kind === "url"), Boolean(web));
  for (const f of found) out(finding(f.level, f.what));
  const failed = found.filter((f) => f.level === "fail" || args.includes("--strict")).length;
  if (!found.length) out(`✓ ${o.name}: every fact still holds.`);
  if (failed) fail(`${failed} problem${failed === 1 ? "" : "s"} in ${o.name}'s .tract file. ${found.some((f) => f.level === "fail") ? FIX_IN_APP : "Open Tract to settle them."}`);
};

const hooks = () => {
  if (!hasTract(cwd)) fail("Run this in a repo with a .tract file.");
  const r = installHook(cwd);
  if (r === "no-git") fail("This isn't the root of a git repo.");
  out(r === "already" ? "✓ tract check already runs before every commit here." : "✓ tract check now runs before every commit here.");
};

// Every version a claim has had, oldest first like the file: what it said, from when to when, who
// said it, and its proof.
const history = (g: Gtm, product: string) => {
  const id = (args[1] ?? "").toLowerCase();
  if (!id) fail("Name a fact id: tract facts --history <id>.");
  const versions = g.truth.claimHistory(product, id);
  if (!versions.length) fail(`No fact "${id}" in the .tract file, now or before.`);
  for (const v of versions) {
    const number = v.value === undefined ? "no proof" : `${v.value} ${v.unit ?? ""}`.trim();
    const proof = v.proof ?? (v.evidence?.length ? `evidence ${v.evidence.join(", ")}` : number);
    out(`${`${shortDay(v.since)} – ${v.until ? shortDay(v.until) : "now"}`.padEnd(26)} ${quoted(v.text)}${v.dropped ? "  (dropped)" : ""}`);
    out(`${pad("", 27)}by ${v.by} · ${proof}${v.confidence ? ` · ${v.confidence} confidence` : ""}`);
  }
};

const confirmFacts = (g: Gtm, product: string, claims: Claim[]) => {
  const ids = args[1] === "--all" ? claims.filter((c) => c.status !== "verified" && c.anchor).map((c) => c.id) : args.slice(1);
  if (!ids.length) fail("Name a fact id, or --all.");
  for (const id of ids) {
    try {
      g.confirmClaim(product, id);
      out(`confirmed ${id}`);
    } catch (e) {
      out(`  ${id}: ${message(e)}`);
    }
  }
};

const facts = () => {
  if (!hasTract(cwd)) fail("Run this in a repo with a .tract file.");
  const g = gtm(false);
  const product = attempt(() => g.truth.register(cwd).product);
  const claims = g.truth.offer(product).claims;
  if (args[0] === "confirm") { confirmFacts(g, product, claims); return; }
  if (args[0] === "--history" || args[0] === "history") { history(g, product); return; }
  // Each fact in the app's words, then its id (for `tract facts confirm <id>`), its proof, and since when.
  for (const c of claims) {
    out(`${factState(c).padEnd(26)} ${quoted(c.text)}`);
    out(`${pad("", 27)}${c.id} · ${c.anchor?.raw ?? "no proof"} · ${sinceLine(c)}${c.versions ? ` · ${c.versions + 1} versions` : ""}`);
    if (c.status === "stale") out(`${pad("", 27)}was: ${c.confirmedExcerpt ?? ""}\n${pad("", 27)}now: ${c.currentExcerpt ?? ""}`);
  }
};

const connect = () => {
  out(`The tract MCP is one command your agent runs: ${[NODE, BIN, "mcp"].join(" ")}`);
  out(`\nClaude Code (every repo):\n  claude ${MCP_ADD.join(" ")}`);
  out(`\nCodex, and T3 Code (it runs Codex and Claude Code with their settings):\n  codex ${CODEX_ADD.join(" ")}`);
  out("\nCursor (~/.cursor/mcp.json), Windsurf, Zed and anything else that reads mcpServers JSON:");
  out(JSON.stringify({ mcpServers: { tract: { command: NODE, args: [BIN, "mcp"] } } }, null, 2).replace(/^/gm, "  "));
  out("\nThen ask your agent to begin a run; every change it makes shows in Tract and in `tract watch`.");
};

// The product named on the command line, else the one this repo is.
const productHere = (g: Gtm): string => {
  const product = args.find((a) => !a.startsWith("--")) ?? g.truth.list().find((p) => p.dir === cwd)?.id;
  if (!product) return fail(`Run this in a product's repo, or name one: ${g.truth.list().map((p) => p.id).join(", ") || "none yet"}.`);
  attempt(() => g.truth.repoOf(product));
  return product;
};

const ci = async () => {
  const g = gtm();
  const P = productHere(g);
  const c = await g.checksNow(P);
  for (const x of c.checks) out(gh ? finding(x.level, `${x.title}. ${x.detail}`) : finding(x.level, `${x.title}${x.detail ? `. ${x.detail}` : ""}`));
  if (c.passed.length) out(`✓ ${c.passed.join(", ")}`);
  if (c.status === "fail") fail(`${c.checks.filter((x) => x.level === "fail").length} red in ${P}'s GTM.`);
};

// A line per write, as it lands. The last few first, so there's context.
const watch = () => {
  const g = gtm();
  const P = productHere(g);
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  const prompts = new Map<string, string>();
  const prompt = (run: string | null): string => {
    if (!run) return "";
    if (!prompts.has(run)) prompts.set(run, g.activity.runs(P, g.truth.history(P), 40).find((r) => r.id === run)?.prompt ?? "");
    const p = prompts.get(run);
    return p ? `  (${p})` : "";
  };
  const show = (lines: { id: number; at: string; who: string; said: string; run: string | null }[]) => {
    for (const l of lines) out(`${time(l.at).padEnd(12)} ${l.who.padEnd(12)} ${l.said}${prompt(l.run)}`);
    return lines.at(-1)?.id;
  };
  const said = (c: GtmChecks) => (c.status === "pass" ? "✓ all pass" : `${c.status === "fail" ? "✗" : "!"} ${c.checks[0]?.title ?? ""}`);
  let last = show(g.activity.list(P, { limit: 8 }).reverse()) ?? 0;
  let status = g.checks(P).status;
  out(`— watching ${P} (checks: ${status}). Ctrl-C stops.`);
  setInterval(() => {
    const fresh = show(g.activity.list(P, { since: last, limit: 100 }).reverse());
    if (fresh === undefined) return;
    last = fresh;
    const now = g.checks(P);
    if (now.status !== status) out(`${pad("", 12)} ${"checks".padEnd(12)} ${said(now)}`);
    status = now.status;
  }, 1000);
};

// A list is one line each; one channel (or a single match) shows everything.
const showChannel = (c: ChannelRecord) => {
  const section = (title: string, lines: string[]) => {
    if (lines.length) out(`\n${title}\n${lines.map((l) => `  ${l}`).join("\n")}`);
  };
  out(`${c.label} (${c.id}, version ${c.version}): ${c.summary}`);
  section("Limits", c.limits.map((l) => `${l.label}: ${l.max} ${l.unit === "graphemes" ? "chars" : l.unit}${l.where ? ` on ${l.where}` : ""}${l.hard ? ", blocks approval" : ""} (${l.basis}; ${l.source}, checked ${l.checkedAt})`));
  section("Delivered by hand", c.delivery.map((d) => `${d.label}${d.link ? `: ${d.link}` : ""}`));
  section("Rules", c.rules.map((r) => `${r.text} (${r.source}, checked ${r.checkedAt})`));
  section("APIs and tools", c.bindings.map((b) => `${b.name} [${b.kind}, ${b.does}]: ${b.rateLimit}; ${b.unitCost}. Scopes: ${b.scopes.join(", ")} (${b.source}, checked ${b.checkedAt})`));
};

const channels = () => {
  const ask = args.filter((a) => a !== "--json").join(" ");
  const one = ask ? channelRecord(ask) : null;
  const found = one ? [one] : resolveChannels(ask);
  if (!found.length) fail(`No channel matches "${ask}". Try: tract channels`);
  if (args.includes("--json")) out(JSON.stringify(one ? { version: INDEX_VERSION, channel: one } : { version: INDEX_VERSION, channels: found }, null, 2));
  else if (found.length === 1 && found[0]) showChannel(found[0]);
  else out(`${found.map((c) => `${c.id.padEnd(8)} ${c.summary}`).join("\n")}\n\nIndex ${INDEX_VERSION}. tract channels <id> for limits, rules and APIs.`);
};

const claudeMcp = (mcp: boolean | "stale" | null): string => {
  if (mcp === null) return "not installed";
  if (mcp === "stale") return "tract MCP points somewhere else (run tract setup)";
  return mcp ? "has the tract MCP (/mcp__tract__start, /mcp__tract__status, /mcp__tract__ship)" : "no tract MCP yet (run tract setup)";
};
const doctor = () => {
  const g = gtm(false);
  out(`Data: ${defaultDbPath()}`);
  for (const p of g.truth.list()) {
    try {
      const bad = g.truth.offer(p.id).claims.filter((c) => c.status !== "verified").length;
      out(`  ${p.id}  ${bad ? `${bad} fact${bad === 1 ? " needs" : "s need"} a look` : "facts ok"}  ${p.dir}`);
    } catch (e) {
      out(`  ${p.id}  ${message(e)}`);
    }
  }
  out(appStale() ? "App: needs building (run tract setup)" : "App: built");
  out(existsSync(APP) ? `Tract app: ${APP}` : "Tract app: not installed (run tract setup)");
  out(`Claude Code: ${claudeMcp(mcpAdded())}`);
  const codex = codexAdded();
  if (codex !== null) out(codex ? "Codex: has the tract MCP" : "Codex: no tract MCP yet (run tract setup)");
};

const COMMANDS: Record<string, () => void | Promise<void>> = {
  setup,
  init: () => {
    const { slug, file, hook } = attempt(() => startRepo(cwd, { slug: args[0], name: args[1] }));
    gtm(false).truth.register(cwd);
    out(`Wrote ${file} for "${slug}". Fill in the promise, the buyer and the bet, or open the board with \`tract\`.`);
    if (hook) out("Commits are now checked against the facts.");
    out("Or skip the writing: in Claude Code, type /mcp__tract__start and it drafts the file and the board from your code.");
  },
  open,
  app: open,
  // What the Tract app runs: make sure the board is up, then open it.
  window: async () => {
    await ensureApp();
    openWindow(appUrl());
  },
  status,
  check,
  hooks,
  facts,
  claims: facts,
  connect,
  watch,
  ci,
  mcp: () => startMcp(gtm()),
  register: () => out(`Registered ${attempt(() => gtm(false).truth.register(resolve(expandHome(args[0] ?? cwd)))).product}.`),
  channels,
  outcomes: () => outcomes(gtm(), { cmd, args, out, fail }),
  results: () => outcomes(gtm(), { cmd, args, out, fail }),
  doctor,
};

await (COMMANDS[cmd] ?? (() => fail(`Unknown command "${cmd}". Try: setup, init, open, status, check, ci, watch, hooks, facts, mcp, connect, register, channels, outcomes, results, doctor.`)))();
