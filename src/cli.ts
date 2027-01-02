// tract: one command, run from any product repo. `tract --help` lists them; the list lives in src/core/help.ts.
// `tract start` says what it found and the one next step (src/start-output.ts).

import { execFile, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync, type Stats } from "node:fs";
import { homedir } from "node:os";
import { branchLine } from "./core/branches.ts";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { createGtm, type Gtm } from "./app.ts";
import type { Asset } from "./core/types.ts";
import { peopleGroups, peopleScope, setPeopleGroup } from "./mcp/scope.ts";
import { shootWithPlaywright, type Shoot } from "./signal/shots.ts";
import { doing } from "./canvas/runner.ts";
import { pickRunner } from "./canvas/runners.ts";
import { SMALLEST_RUN_USD } from "./canvas/budget.ts";
import { withoutPeople } from "./mcp/portfolio.ts";
import { startFront } from "./mcp/front.ts";
import { mcpToolNames, mcpToolShapes, startMcp } from "./mcp/server.ts";
import { announce } from "./shared/build.ts";
import { pathsView, tracesView } from "./mcp/traces.ts";
import { desirePaths, type PathRun, type PathsRead } from "./core/paths.ts";
import { compressPath, duration } from "./core/traces.ts";
import { startServer } from "./server/http.ts";
import { appUrl, askForPeople, boardLink, ensureApp, nodeLauncher, portFree, serverLog, tractAt, trimLog } from "./server/launch.ts";
import { alwaysOn, freshen, keepAwake, turnOff, turnOn, waitTurn } from "./always.ts";
import { watchLive } from "./env/live.ts";
import { digestAtStart, digestInstalled, digestLog, digestSummary, installDigest, jobsLine, lastDigest, logDigest, notify, PATHS_DAY, readSeen, uninstallDigest, weeklyPaths, writeSeen } from "./digest.ts";
import { morningCheck, seenOf, type BranchTally } from "./core/morning.ts";
import { createPGlite, defaultSqlitePath, defaultStorePath, memoryStore, stage0Dir } from "./shared/store.ts";
import { connectStore, hostInfo, importReportOf, sqliteChangedAfter } from "./shared/storehost.ts";
import { exportSqlite } from "./shared/import.ts";
import { eventBus } from "./shared/events.ts";
import { createProductTruth } from "./truth/index.ts";
import { quoted } from "./core/claimtext.ts";
import { ADD_FACT, checkOffer, factState, NO_FACTS } from "./truth/check.ts";
import { pack, unpack } from "./carry.ts";
import { GtmError } from "./shared/errors.ts";
import { youPath } from "./truth/portfolio.ts";
import { localDay, shortDay, sinceLine } from "./core/dates.ts";
import { BADGE_FILE, PAGE_FILE, proofBadge, proofLine, proofPage } from "./core/proof.ts";
import { checkStartable, expandHome, hookInstalled, installHook, MARKETING_NOTES, marketingNotes, startRepo } from "./truth/start.ts";
import { CODEX_PROJECT, configureDriver, driverMissing, MCP_FILE, teammateCommand, TEAMMATE_DRIVER, writeAttributes, writeProjectMcp } from "./truth/team.ts";
import { workText } from "./core/work.ts";
import { becomingText, productLine } from "./core/becoming.ts";
import { findTract, mergeTractTexts, peopleInFile, promoteDevCopy } from "./truth/files.ts";
import { peopleFindingLine } from "./core/peopledata.ts";
import { movedTo, phraseLine, type WebProof } from "./truth/anchors.ts";
import { pageExcerpt, readPageNow } from "./signal/previews.ts";
import { channelRecord, COMMUNITY_RULES, INDEX_VERSION, resolveChannels, type ChannelRecord } from "./core/distribution.ts";
import { FIRST_TOUCH_CAP, PAUSE_WORDS } from "./core/firsttouch.ts";
import { OUTCOME_KINDS, kindWords, moneyWords, totalsLine, type OutcomeKind } from "./core/outcomes.ts";
import { startFlows } from "./env/engine.ts";
import { pullNow, runJobsOnce, startCodeSchedule, startListSchedule, startResultsSchedule } from "./canvas/schedule.ts";
import { proveLine } from "./canvas/proving.ts";
import { likelySame } from "./core/subjects.ts";
import { countsOf, peopleLine, RELATIONSHIP_STAGES } from "./core/relationships.ts";
import { readSaid, SAID_KINDS, type SaidChoice, type SaidKind } from "./core/said.ts";
import { peopleCount } from "./core/ship.ts";
import { SUBJECT_KIND_WORDS, SUBJECT_KINDS } from "./core/types.ts";
import { sessionBrief } from "./core/think.ts";
import { startRounds } from "./env/handover.ts";
import { landDrawing } from "./env/land.ts";
import { createEnv } from "./env/index.ts";
import { recordAsAgent } from "./env/money.ts";
import type { Speaker } from "./env/said.ts";
import { terminal } from "./env/terminal.ts";
import { speakerOf, startTwo } from "./mcp/two.ts";
import { happenedBrief, happenedText, type Reading } from "./core/record.ts";
import { pathOf, siteOf } from "./core/overhear.ts";
import { heardBefore, heardFromHook } from "./record/past.ts";
import { DRAFT_ASKED, DRAFT_BOARD } from "./core/asks.ts";
import { harnessOf, personOnly, refusal } from "./core/guardrails.ts";
import { judgeStart, startInputOf, startLine, startLines, type StartVerdict } from "./core/started.ts";
import { startFiles } from "./truth/landing.ts";
import { startGoal } from "./mcp/prompts.ts";
import { guardLines, writeClaudeGuard } from "./guardrules.ts";
import { setYesSource } from "./shared/yes.ts";
import { COMMANDS, helpFor, helpText, unknownCommand } from "./core/help.ts";
import { changedLines, digestChange, errnoSentence, foundLines, nextStep, plainError, preflight, repoChanges, snapshotRepo } from "./start-output.ts";

const [cmd = "open", ...args] = process.argv.slice(2);
const cwd = process.cwd();
const out = (s: string) => process.stdout.write(`${s}\n`);
// What a start had changed in the repo when it failed, so a failure never hides a write.
let stopNote = (): string => "";
const fail = (s: string): never => {
  process.stderr.write(`tract: ${s}${stopNote()}\n`);
  process.exit(1);
};
// An error nobody planned for ends as a sentence and a fix, not a stack (TRACT_DEBUG=1 keeps the stack).
const stopWith = (e: unknown): never => {
  if (process.env.TRACT_DEBUG) console.error(e);
  return fail(plainError(e));
};
process.on("uncaughtException", stopWith);
process.on("unhandledRejection", stopWith);
// Run a step whose errors are meant for the person: print the reason and stop.
const attempt = async <T>(f: () => T | Promise<T>): Promise<T> => {
  try {
    return await f();
  } catch (e) {
    return fail(errnoSentence(e) ?? (e instanceof Error ? e.message : String(e)));
  }
};

// Asking what a command does never runs it.
if (args.includes("--help") || args.includes("-h")) {
  out(helpFor(cmd) ?? (COMMANDS.includes(cmd) ? helpText() : unknownCommand(cmd)));
  process.exit(0);
}

const BIN = fileURLToPath(new URL("../bin/tract.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WEB = fileURLToPath(new URL("../dist/web/index.html", import.meta.url));
const WEB_SRC = fileURLToPath(new URL("../web/src", import.meta.url));
const APP = join(homedir(), "Applications", "Tract.app");

// Installed from npm: the app ships built and there are no sources to rebuild it from.
const PACKAGED = !existsSync(WEB_SRC);
// The app needs building when it never was, or its sources changed since.
const appStale = (): boolean => {
  if (!existsSync(WEB)) return true;
  if (PACKAGED) return false;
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
  if (r.error) return null;
  return r.status === 0;
};
const claudeInstalled = (): boolean => spawnSync(process.env.TRACT_CLAUDE ?? "claude", ["--version"], { stdio: "ignore" }).status === 0;
// Whether Claude Code has an MCP by that name running Tract: null without Claude Code,
// "stale" when the name runs another command.
const mcpAdded = (name = "tract"): boolean | "stale" | null => {
  const r = spawnSync("claude", ["mcp", "get", name], { encoding: "utf8" });
  if (r.error) return null;
  if (r.status !== 0) return false;
  // The same Tract by any path to it (a symlinked folder, a version manager's node shim), not by spelling.
  const command = /Command: (.+)/.exec(r.stdout)?.[1]?.trim() ?? "";
  const bin = /Args: (.+) mcp\s*$/m.exec(r.stdout)?.[1]?.trim() ?? "";
  const real = (path: string): string => {
    try {
      return realpathSync(path);
    } catch {
      return path;
    }
  };
  return /(^|\/)node$/.test(command) && real(bin) === real(BIN) ? true : "stale";
};

// People data lives in Postgres, owned by one background host every Tract process shares
// (src/shared/storehost.ts). The first command that needs it starts it.
// The app's own server also takes pictures of pages (Playwright's Chromium, when it's installed).
const gtm = async (o: { shoot?: Shoot | null } = {}): Promise<Gtm> => createGtm(await attempt(() => connectStore()), undefined, o);
const hasTract = (dir: string): boolean => existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".tract"));

const lstat = (path: string): Stats | null => {
  try {
    return lstatSync(path);
  } catch {
    return null; // nothing at that path
  }
};

// The double-clickable app: a tiny bundle that starts Tract and opens its window.
const writeApp = (): void => {
  const macos = join(APP, "Contents", "MacOS");
  mkdirSync(macos, { recursive: true });
  writeFileSync(
    join(APP, "Contents", "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Tract</string>
<key>CFBundleDisplayName</key><string>Tract</string>
<key>CFBundleIdentifier</key><string>dev.tract.app</string>
<key>CFBundleExecutable</key><string>tract</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.4.0</string>
</dict></plist>
`,
  );
  // A login shell, so Tract finds claude and your tools the way your terminal does, and node is
  // found when the app opens (not the path setup saw), so a Node upgrade doesn't break it.
  const launcher = join(macos, "tract");
  writeFileSync(launcher, nodeLauncher(BIN, ["window"], NODE));
  chmodSync(launcher, 0o755);
};

// The local agent with the portfolio's daily budget, as the app's server runs it (null without one).
const budgetedRunner = (g: Gtm) => pickRunner({ requests: g.requests, connectors: g.connectors, store: { dir: defaultStorePath(), sqlite: defaultSqlitePath() }, budget: g.budget, land: (r, d) => landDrawing(g, r, d), env: process.env, ...(process.env.TRACT_BUDGET ? { budgetUsd: Number(process.env.TRACT_BUDGET) } : {}) });

// Inside an agent harness a command is the agent's: what it records carries the harness's name, and it
// reads and changes only the product it's in (src/mcp/scope.ts). Null in the person's own terminal.
const agent = harnessOf(process.env);
const recorder = agent ?? "you";
const agentScope = (g: Gtm) => (agent ? peopleScope(g, { product: process.env.TRACT_PRODUCT, cwd }) : null);
const mayReadPeople = async (g: Gtm, product: string): Promise<boolean> => (await agentScope(g)?.allows(product)) ?? true;
const peopleOnly = async (g: Gtm, product: string): Promise<void> => {
  if (!(await mayReadPeople(g, product))) fail(`This is running inside ${agent}, outside ${product}'s repo, so it can't read who ${product}'s people are or what they said. Run it from ${product}'s repo, or ask the person.`);
};
// The portfolio as this command may read it.
const homeHere = async (g: Gtm) => {
  const home = await g.home();
  const outside = new Set<string>();
  for (const r of home.products) if (!(await mayReadPeople(g, r.product))) outside.add(r.product);
  return withoutPeople(home, (p) => outside.has(p));
};
// The person's sentence goes through g.said, which records it as theirs. An agent's is read the same
// way and recorded under its own name, so it never passes for the person's word or their own count.
// Money an agent types waits for the person's yes, as it does over MCP.
const agentSpeaker = async (g: Gtm): Promise<Speaker> => speakerOf(g, agentScope(g) ?? { bound: () => Promise.resolve(null) }, agent ?? "An agent");
const waitsFor = (at: string) => `Not counted yet: money counts once a person says it happened. It waits at ${at}.`;
const saidHere = async (g: Gtm, product: string, sentence: string, choice: SaidChoice): Promise<Awaited<ReturnType<Gtm["said"]>> | { waiting: string }> => {
  if (!agent) return g.said(product, sentence, choice);
  const sentOn = (a: Asset) => [a.delivered?.on ?? "", ...a.items.map((i) => i.delivered?.on ?? "")].sort().at(-1) ?? "";
  const copy = await g.assets.list(product);
  const out = copy.filter((a) => sentOn(a)).sort((a, b) => sentOn(b).localeCompare(sentOn(a)));
  const people = (await g.relationships(product)).map((r) => ({ id: r.entity.id, name: r.entity.name, email: r.entity.email, last: r.thread.filter((t) => t.side === "sent").at(-1)?.ref.asset ?? null }));
  const read = readSaid(sentence, { people, copy: out.map((a) => ({ id: a.id, title: a.title })), refs: copy.map((a) => a.id), today: localDay(), now: new Date().toISOString() }, choice);
  if (!read.ok) return { ask: read.ask };
  const r = await recordAsAgent(g, await agentSpeaker(g), { product, ref: read.ref, kind: read.kind === "no" ? "reply" : read.kind, value: read.value, currency: read.currency, observedAt: read.on, source: agent, sourceRef: null, event: read.kind === "no" ? "no" : null, createdBy: agent }, read.who.id);
  if (!r.outcome) return { waiting: r.waiting };
  return { recorded: { outcome: r.outcome, kind: read.kind, who: { id: read.who.id, name: read.who.name } } };
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A start's branches find their people on the app's server, which outlives this command. It's asked
// through the store: the app's API wants a key only its own page holds. One line for what happened.
const fillOnServer = async (g: Gtm, product: string, n: number): Promise<string> => {
  try {
    if ((await g.budget.today()).left < SMALLEST_RUN_USD) return "! Today's budget for agent work is spent, so finding people waits until tomorrow.";
    await askForPeople(g, product);
    await ensureApp();
    return `… Finding people for ${n} ${n === 1 ? "branch" : "branches"}: real posts, quoted and linked, in about 10 minutes. Nobody is contacted.`;
  } catch (e) {
    return `! Couldn't start finding people: ${e instanceof Error ? e.message : String(e)}`;
  }
};

// The start checks for a repo (src/core/started.ts), before it's a product too.
const startVerdict = async (g: Gtm, dir: string): Promise<StartVerdict> => {
  if (!hasTract(dir)) return judgeStart(startInputOf({ offer: null, board: { nodes: [], edges: [] }, branches: [], checks: [], files: startFiles(dir) }));
  const o = await attempt(() => g.truth.register(dir));
  return g.started(o.product);
};

// A .tract file from what the repo says about itself, registered: `tract init`, and `tract start` without an agent.
const initHere = async (g: Gtm, o: { slug?: string; name?: string } = {}, say: (s: string) => void = out): Promise<string> => {
  const { slug, name, file, hook, says } = await attempt(() => startRepo(cwd, o));
  await attempt(() => g.truth.register(cwd));
  say(`✓ Wrote ${file} for ${name}${says?.from.name && !o.name ? ` (the name as ${says.from.name} writes it)` : ""}.`);
  if (says?.promise) say(`  Draft promise, from ${says.from.promise}: “${says.promise}” Yours to change in the app.`);
  if (says?.offer) say(`  Draft offer, from ${says.from.offer}: “${says.offer}”${says.price && !says.offer.includes(says.price) ? ` (${says.price})` : ""}`);
  else if (says?.price) say(`  Price, from ${says.from.offer}: ${says.price}`);
  say(`  In the app: write the bet${says?.promise ? "" : ", the promise"} and who pays.`);
  say(`  ${NO_FACTS}${hook ? "\n  From then on, a commit that makes a fact untrue is stopped." : ""}`);
  return slug;
};

// Opens the board as its own window (Chrome's app mode when it's there), else in the browser.
const openWindow = (url: string): void => {
  if (process.platform !== "darwin") {
    out(url);
    return;
  }
  const chrome = ["/Applications/Google Chrome.app", join(homedir(), "Applications", "Google Chrome.app")].find((p) => existsSync(p));
  if (chrome) execFile("open", ["-na", chrome, "--args", `--app=${url}`, "--new-window"]);
  else execFile("open", [url]);
};

// A person's yes from this terminal is recorded as "terminal". Inside an agent harness, a command that
// is the person's call refuses, --yes or not, and names the command to ask the person to run
// (src/core/guardrails.ts says what this can and can't stop).
{
  const only = personOnly(cmd, args);
  if (only && agent) fail(refusal(only, agent, cmd, args));
  setYesSource({ via: "terminal", flagged: false });
}
// Sharing the product through its repo: the MCP for every clone's agent, and the merge rule for the
// .tract file. Both files are the person's to commit; this clone's git runs the rule from now on.
// Installed through npx, the driver names npx too: npx's cache comes and goes.
const driverBin = (): [string, string] | null => (BIN.includes("/_npx/") ? null : [NODE, BIN]);
const shareThroughRepo = (repo: string, out: (s: string) => void): void => {
  if (!existsSync(join(repo, ".git"))) return;
  const mcp = writeProjectMcp(repo);
  out(
    mcp === "added"
      ? `✓ Wrote ${MCP_FILE}: anyone who clones this repo gets the tract MCP in Claude Code. In this repo it takes the place of the one tract setup added for every repo, and runs the same Tract.`
      : mcp === "already"
        ? `✓ ${MCP_FILE} gives the tract MCP to anyone who clones this repo`
        : mcp === "kept"
          ? `! ${MCP_FILE} already names a tract server; left as it is`
          : `! ${MCP_FILE} isn't JSON Tract can read, so it's left alone. Add "tract" to its mcpServers yourself (tract connect prints it).`,
  );
  out(`  Codex reads a trusted project's .codex/config.toml; to share it there too, add:\n${CODEX_PROJECT.replace(/^/gm, "    ")}`);
  const attrs = writeAttributes(repo);
  const bin = driverBin();
  const driver = bin ? configureDriver(repo, bin[0], bin[1]) : spawnSync("git", ["-C", repo, "config", "--local", "merge.tract.driver", TEAMMATE_DRIVER]).status === 0 ? "added" : "no-git";
  out(`${attrs === "added" ? "✓ Added the merge rule to .gitattributes" : "✓ .gitattributes sends .tract files to the merge rule"}${driver === "no-git" ? "" : ": two branches' edits to the .tract file merge field by field"}`);
  out(`  Commit ${MCP_FILE} and .gitattributes. A teammate's agent sets the rule up in their clone the first time it runs Tract; by hand, once per clone: ${teammateCommand()}`);
};

const readStdin = async (): Promise<string> => {
  let all = "";
  for await (const part of process.stdin.setEncoding("utf8")) all += String(part);
  return all;
};

switch (cmd) {
  case "help":
  case "--help":
  case "-h": {
    out(helpText());
    break;
  }
  case "setup": {
    // 1. The command, on PATH. The gtm link from before the rename goes. npm already put it there.
    if (PACKAGED) out("✓ tract is on your PATH");
    else {
      const binDir = join(homedir(), ".local", "bin");
      const link = join(binDir, "tract");
      mkdirSync(binDir, { recursive: true });
      const there = lstat(link);
      if (!there) symlinkSync(BIN, link);
      else if (there.isSymbolicLink() && readlinkSync(link) !== BIN) {
        unlinkSync(link);
        symlinkSync(BIN, link);
      }
      if (there && !there.isSymbolicLink()) out(`! ${link} exists and isn't Tract's link. Left it alone; run ${BIN} directly or remove it.`);
      else out(`✓ tract is on your PATH (${link})`);
      const old = join(binDir, "gtm");
      if (lstat(old)?.isSymbolicLink() && readlinkSync(old).endsWith("/bin/gtm.mjs")) unlinkSync(old);
      if (!(process.env.PATH ?? "").split(":").includes(binDir)) out(`! Add ${binDir} to your PATH to type \`tract\`.`);
    }

    // 2. The app, built.
    if (!appStale()) out("✓ The app is built");
    else if (PACKAGED) fail("The app is missing from this install. Reinstall it: npm install -g tract-gtm");
    else {
      out("… Building the app");
      const b = spawnSync("pnpm", ["build"], { cwd: ROOT, stdio: "inherit" });
      if (b.error || b.status !== 0) fail("The build failed. Run `pnpm install && pnpm build` in the Tract folder and try again.");
      out("✓ The app is built");
    }

    // 3. Tract in Applications: double-click it, or find it with Spotlight.
    if (process.platform === "darwin") {
      writeApp();
      out(`✓ Tract is in your Applications (${APP})`);
    }

    // 4. Claude Code, with the tract MCP in every repo. The gtm entry from before the rename goes.
    const had = mcpAdded();
    if (had === null) out(`! Claude Code isn't installed. After installing it, run: claude ${MCP_ADD.join(" ")}`);
    else {
      if (mcpAdded("gtm") !== false) spawnSync("claude", ["mcp", "remove", "--scope", "user", "gtm"], { stdio: "ignore" });
      if (had === true) out("✓ Claude Code has the tract MCP");
      else {
        if (had === "stale") spawnSync("claude", ["mcp", "remove", "--scope", "user", "tract"], { stdio: "ignore" });
        const a = spawnSync("claude", MCP_ADD, { stdio: "ignore" });
        if (a.error || a.status !== 0) fail(`Couldn't add the MCP. Run it yourself: claude ${MCP_ADD.join(" ")}`);
        out("✓ Added the tract MCP to Claude Code, for every repo");
      }
    }
    // 5. Codex, when it's installed.
    const codex = codexAdded();
    if (codex === true) out("✓ Codex has the tract MCP");
    else if (codex === false) {
      const a = spawnSync("codex", CODEX_ADD, { stdio: "ignore" });
      out(a.error || a.status !== 0 ? `! Couldn't add the MCP to Codex. Run it yourself: codex ${CODEX_ADD.join(" ")}` : "✓ Added the tract MCP to Codex (T3 Code picks it up too)");
    }
    // 6. The morning digest: the jobs run and what waits on you arrives, even with Tract closed.
    if (process.platform === "darwin") {
      const d = installDigest({ bin: BIN, node: NODE });
      out(d.loaded === false ? `! Wrote ${d.path} but launchd didn't take it. Run: launchctl bootstrap gui/$(id -u) ${d.path}` : `✓ Each morning at 8:30 Tract runs its jobs and tells you what waits${d.loaded === null ? ` (written to ${d.path}, not loaded: this HOME isn't your own)` : ""}. tract digest --off stops it.`);
    }
    out("Other agents (Cursor and the rest): tract connect prints what to paste.");
    out("\nNext: in a product's repo, run tract start.");
    break;
  }
  case "init": {
    const slug = await initHere(await gtm(), { ...(args[0] ? { slug: args[0] } : {}), ...(args[1] ? { name: args[1] } : {}) });
    out(`Open the app: tract open (or ${boardLink(slug)} while Tract runs). For Claude's draft from the code: tract start.`);
    break;
  }
  case "start": {
    // One command to a first board: Claude reads the code, writes the .tract file (name, promise, who
    // it's for, facts tied to the code, the first board), proves the facts, and the board opens.
    // It ends with what it found, what it changed and one next step (src/start-output.ts); --verbose
    // keeps every step and rule it wrote. Started means the start checks pass (src/core/started.ts).
    const open = !args.includes("--no-open");
    const verbose = args.includes("--verbose");
    // --check: only the start checks, what passes and what's missing.
    if (args.includes("--check")) {
      const v = await startVerdict(await gtm(), cwd);
      for (const l of startLines(v)) out(l);
      if (!v.done) process.exitCode = 1;
      break;
    }
    // Run by an agent in its own shell: that agent does the start. It gets the goal and the checks,
    // nothing is written and no other agent is started.
    const harness = harnessOf(process.env);
    const pre = preflight(cwd);
    if (pre.stop) fail(pre.stop);
    if (harness) {
      out(`You are inside ${harness}, so Tract hands you this start instead of starting another agent. Nothing was written. Use the tract MCP tools; \`tract start --check\` (or get_checks with started: true) says what's missing.\n`);
      out(startGoal(cwd));
      out("");
      for (const l of startLines(await startVerdict(await gtm(), cwd))) out(l);
      break;
    }
    // Steps and rules only with --verbose; a warning always.
    const say = (s: string) => {
      if (verbose || s.startsWith("!")) out(s);
    };
    const before = snapshotRepo(cwd);
    stopNote = () => {
      const changed = repoChanges(cwd, before);
      return changed.length ? `\nBefore it stopped, Tract had changed in this repo: ${changed.join(", ")}.` : "";
    };
    const storeWasThere = existsSync(defaultStorePath());
    shareThroughRepo(cwd, say);
    const g = await gtm();
    // The result: what it found, what it changed, the board link, one next step. The link is printed
    // only once the board answers on it (started in the background when it wasn't running).
    const show = async (product: string, drafted: boolean, drafting = false) => {
      const guard = writeClaudeGuard(cwd);
      // A failed guard is a warning with the rules to add by hand: shown whole, not just its first line.
      for (const l of guardLines(guard)) ("error" in guard ? out : say)(l);
      const digest = digestChange(digestAtStart({ bin: BIN, node: NODE }));
      if (digest.warning) out(digest.warning);
      if (verbose && digest.change) out(`Morning digest: ${digest.change}`);
      const link = boardLink(product);
      const wasUp = await tractAt();
      const why = await ensureApp().then(
        () => null,
        (e: unknown) => (e instanceof Error ? e.message : String(e)),
      );
      const rules = "added" in guard ? guard.added.length : 0;
      const onMachine = [...(!wasUp && !why ? [`started the app in the background on port ${new URL(appUrl()).port}, which stops on its own when nothing uses it`] : []), ...(storeWasThere ? [] : [`created Tract's data folder ${defaultStorePath()} (people data stays there, never in the repo)`]), ...(digest.change ? [digest.change] : [])];
      const offer = await g.truth.offer(product);
      out("");
      for (const l of foundLines({ offer, link, inRepo: [], onMachine: [], notes: [] })) out(l);
      for (const l of changedLines({ offer, link, inRepo: repoChanges(cwd, before, { denyRules: rules }), onMachine, notes: pre.notes })) out(l);
      if (why) {
        out(`\n! ${why}`);
        out(`Start it with tract open; then the app is at ${link}`);
        process.exitCode = 1;
        return;
      }
      const codex = codexAdded();
      out("");
      for (const l of nextStep({ drafted, drafting, facts: { all: offer.claims.length, waiting: offer.claims.filter((c) => c.status !== "verified").length }, claude: claudeInstalled(), codex, repoMcp: existsSync(join(cwd, ".git")) })) out(l);
      if (open) openWindow(link);
    };
    // Already started (tract init, or an earlier start): Claude drafts the board from the code, as the
    // app's "Draft from the code" does. What it drafts comes as suggestions; nothing written is lost.
    if (hasTract(cwd)) {
      const o = await attempt(() => g.truth.register(cwd));
      // A repo that became one after its first start (git init) gets the commit check now.
      await attempt(() => installHook(cwd));
      if ((await g.truth.architecture(o.product)).nodes.length) {
        say(`${o.name} already has its go-to-market. Ask Claude about it.`);
        await show(o.product, true);
        break;
      }
      const asked = (await g.requests.list(o.product)).find((r) => (r.status === "open" || r.status === "running") && r.instruction.trim() === DRAFT_BOARD.trim());
      const r = asked ?? (await g.requests.file(o.product, [], DRAFT_BOARD, DRAFT_ASKED));
      const runner = budgetedRunner(g);
      if (!runner || r.status === "running") {
        say(r.status === "running" ? `Claude is already drafting ${o.name}'s go-to-market.` : `${asked ? "Already asked" : "Asked"} for Claude's draft of ${o.name}'s go-to-market. No agent is connected yet.`);
        say(startLine(await g.started(o.product)));
        await show(o.product, false, r.status === "running");
        break;
      }
      out(`… Claude is reading ${cwd} to draft ${o.name}'s go-to-market. This takes a few minutes.`);
      await attempt(() => runner.run(r, cwd));
      let said = "";
      let drafted: boolean;
      for (;;) {
        const now = await g.requests.get(r.id);
        if (now.status !== "open" && now.status !== "running") {
          drafted = now.status === "done";
          out(now.status === "done" ? "✓ Claude's draft is in the app: keep what fits, undo the rest." : `! Claude didn't finish the draft${now.response ? `: ${now.response}` : "."}`);
          if (now.status !== "done") process.exitCode = 1;
          break;
        }
        if (now.progress && now.progress !== said) out(`… ${(said = now.progress)}`);
        await sleep(500);
      }
      out(startLine(await g.started(o.product)));
      await show(o.product, drafted);
      break;
    }
    await attempt(() => checkStartable(cwd));
    const runner = budgetedRunner(g);
    if (!runner) {
      const slug = await initHere(g, {}, say);
      say(startLine(await g.started(slug)));
      await show(slug, false);
      break;
    }
    const t0 = Date.now();
    const notes = marketingNotes(cwd);
    out(`… Claude is reading ${cwd}${notes ? ` (with your notes in ${MARKETING_NOTES})` : ""}. This takes a few minutes.`);
    runner.start(cwd);
    let said = "";
    for (;;) {
      const s = runner.starting(cwd);
      if (!s || s.status !== "running") break;
      if (s.step !== said) out(`… ${(said = s.step)}`);
      await sleep(500);
    }
    const end = runner.starting(cwd);
    const secs = Math.round((Date.now() - t0) / 1000);
    const product = (await g.truth.list()).find((p) => p.dir === cwd || p.dir === realpathSync(cwd))?.id;
    if (!product || end?.status === "failed") {
      out(`! Claude didn't finish the draft${end?.error ? `: ${end.error}` : "."} Writing the file from what the repo says instead.`);
      const slug = await initHere(g, {}, say);
      await show(slug, false);
      process.exitCode = 1;
      break;
    }
    const branches = (await g.branches(product).catch(() => [])).filter((b) => !b.main);
    out(`✓ Main drafted in ${secs < 90 ? `${secs}s` : `${Math.round(secs / 60)} min`}${branches.length ? ` · ${branches.length} ${branches.length === 1 ? "branch" : "branches"}: ${branches.map((b) => b.name).join(", ")}` : ""}`);
    if (end?.step) say(`  ${end.step}`);
    // Proof first, in this process, then the fills in the app's server. Each process keeps its own
    // reservations of the day's budget, so the one that runs second sees what the first spent instead
    // of both granting the same money at once.
    if (process.env.TRACT_PROVE !== "off") {
      out("… Looking in the code for proof of each fact");
      const r = await g.proveFacts(product, runner).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }) as const);
      out("checked" in r ? `${r.error ? "!" : "✓"} ${proveLine(r)}` : `! Couldn't prove the facts: ${r.error}`);
    }
    // People for each branch, found by the app's server so they keep arriving after this exits.
    if (branches.length) say(await fillOnServer(g, product, branches.length));
    const v = await g.started(product);
    out(startLine(v));
    for (const x of v.items.filter((i) => !i.ok)) for (const m of x.missing.slice(0, 2)) out(`  ${m}`);
    await show(product, true);
    break;
  }
  case "guard": {
    // The repo's agent harnesses told what only the person does (tract start does this too).
    for (const l of guardLines(writeClaudeGuard(cwd))) out(l);
    out("Inside an agent, Tract's own commands that say yes refuse too; outside one, they work as before.");
    break;
  }
  case "digest": {
    if (args.includes("--on")) {
      const d = installDigest({ bin: BIN, node: NODE });
      out(d.loaded === false ? `! Wrote ${d.path} but launchd didn't take it. Run: launchctl bootstrap gui/$(id -u) ${d.path}` : `✓ The morning digest is on: each day at 8:30${d.loaded === null ? ` (written to ${d.path}, not loaded: this HOME isn't your own)` : ""}.`);
      break;
    }
    if (args.includes("--off")) {
      out(uninstallDigest() ? "✓ The morning digest is off." : "The morning digest wasn't on.");
      break;
    }
    // The jobs the server runs while it's open, once (TRACT_PULLS=off skips them), then what waits.
    const g = await gtm();
    let jobs = "";
    if (process.env.TRACT_PULLS !== "off") {
      const r = await runJobsOnce(g, budgetedRunner(g)).catch((e: unknown) => {
        jobs = `the jobs failed: ${e instanceof Error ? e.message : String(e)}`;
        return null;
      });
      if (r) jobs = jobsLine(r);
    }
    // What came back on each branch since the last digest leads; a broken product never stops it.
    const tallies: BranchTally[] = [];
    for (const p of await g.truth.list()) {
      const bs = await g.branches(p.id).catch(() => []);
      for (const b of bs) tallies.push({ product: p.id, productName: p.name, branch: b });
    }
    const seen = readSeen();
    // Mondays, the week's desire path across every product: a proposal, never a change.
    const now = new Date();
    const paths = now.getDay() === PATHS_DAY ? weeklyPaths(await pathsView(g, mcpToolShapes(g), { days: 7 }).catch(() => desirePaths([], [])), now) : null;
    const s = digestSummary((await homeHere(g)).decisions, morningCheck(tallies, seen), paths);
    writeSeen(seenOf(tallies));
    const how = s && !args.includes("--quiet") ? notify(s) : null;
    out(s ? s.text : "Nothing waits on you.");
    if (jobs) out(`Jobs: ${jobs}.`);
    logDigest([s ? s.text : "Nothing waits.", jobs && `· ${jobs}`, how && how !== "terminal-notifier" && how !== "osascript" ? `· not notified: ${how}` : ""].filter(Boolean).join(" "));
    break;
  }
  case "on": {
    // Tract stays on with its window closed (src/always.ts).
    const d = turnOn({ bin: BIN, node: NODE });
    if (d.loaded === false) fail(`Wrote ${d.path}, but the computer wouldn't start it. See why in ${serverLog()}, or keep a terminal open with: tract open`);
    out(`✓ Tract stays on when you close it${d.loaded === null ? ` (written to ${d.path}, not started: this HOME isn't your own)` : `, at ${appUrl()}`}.`);
    for (const l of d.lines) out(`  ${l}`);
    out("  tract off stops that.");
    break;
  }
  case "off": {
    out(turnOff() ? "✓ Tract no longer stays on. Open it with `tract` when you want it." : "Tract wasn't set to stay on.");
    break;
  }
  case "open":
  case "app": {
    const port = Number(process.env.TRACT_PORT ?? process.env.GTM_PORT ?? 4317);
    // Started by the computer to stay on: while another Tract is up, it waits to take over.
    const stay = args.includes("--stay");
    if (stay) {
      trimLog(serverLog());
      if (freshen()) out("Tract was being started as background work, which a busy Mac leaves for last. Run `tract on` once to change that now; otherwise it changes the next time you sign in.");
      await waitTurn(port);
    }
    const g = await gtm({ shoot: process.env.TRACT_PAGE_PICTURES === "off" ? null : shootWithPlaywright() });
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    // Tract already runs on that port: use it, and leave its agents alone.
    if (await tractAt(appUrl(port))) {
      out(`Tract is already running at ${appUrl(port)}.`);
      if (!args.includes("--no-open")) openWindow(appUrl(port));
      process.exit(0);
    }
    // Before anything is touched: whoever has the port may be a Tract too busy to answer, with agents at work.
    if (!(await portFree(port))) fail(`Port ${port} is taken${stay ? "" : ` by another program. Run Tract on a free one: TRACT_PORT=${port === 4317 ? 4318 : port + 1} tract open`}.`);
    // A dev build (`pnpm dev`) restarts on every save, beside the Tract you use on the same store: it
    // runs no agents and leaves that one's alone.
    const dev = process.env.TRACT_DEV === "1";
    // Only this server runs agents, so anything still marked running lost its agent when it last stopped.
    if (!dev) {
      await g.requests.recover();
      await g.changes.recover();
    }
    // Which agent answers is src/canvas/runners.ts's to say (TRACT_AGENT, TRACT_CLAUDE, TRACT_CODEX).
    const runner = dev ? null : pickRunner({ requests: g.requests, connectors: g.connectors, store: { dir: defaultStorePath(), sqlite: defaultSqlitePath() }, budget: g.budget, land: (r, d) => landDrawing(g, r, d), env: process.env });
    const url = await startServer(g, port, runner).catch((e: unknown) =>
      fail((e as NodeJS.ErrnoException).code === "EADDRINUSE" ? `Port ${port} is taken by another program. Run Tract on a free one: TRACT_PORT=${port === 4317 ? 4318 : port + 1} tract open` : `The app couldn't start on port ${port}: ${e instanceof Error ? e.message : String(e)}`),
    );
    out(`Tract is running at ${url}  (data: ${g.store.where})`);
    announce("app");
    // Keep the portfolio's rows worked out (src/home.ts): now, and again through the day, so the home
    // opens at once, even on the first look of a new day.
    const warm = () => void g.home().catch(() => undefined);
    warm();
    setInterval(warm, 15 * 60_000).unref();
    const host = await hostInfo();
    if (host?.imported && host.imported.at >= host.started) out(`Moved your data from ${host.imported.from} into Postgres. That file is untouched: it's your backup.`);
    out(runner?.name === "codex" ? "Codex answers requests from the app. Changing code, Gmail drafts, pulling results and proving facts still need Claude Code." : runner ? "Claude Code answers requests from the app." : dev ? "Dev build: it writes a dev copy of each .tract file (`tract promote` puts it in the real one), and requests from the app wait for the Tract you use." : "No Claude Code or Codex found: requests wait for an agent connected with `tract mcp`.");
    // While it runs, results come back once a day for products with a granted tool (TRACT_PULLS=off stops it).
    if (runner && doing(runner, "results") && process.env.TRACT_PULLS !== "off")
      startResultsSchedule(g, runner, {
        onTick: (ticks) => {
          for (const t of ticks) if (t.result) out(`${t.result.ok ? "✓" : "!"} Results for ${t.product}: ${t.result.note}${t.result.costUsd !== null ? ` ($${t.result.costUsd.toFixed(3)})` : ""}`);
        },
      });
    // While it runs: merged pull requests are noticed, and facts are re-proved when the code moves (TRACT_PROVE=off stops proving).
    if (process.env.TRACT_PULLS !== "off")
      startCodeSchedule(g, process.env.TRACT_PROVE === "off" ? null : runner, {
        onTick: (ticks) => {
          for (const t of ticks) {
            for (const m of t.merged) out(`✓ ${t.product}: you merged “${m}”.`);
            if (t.proved && !t.proved.skipped) out(`${t.proved.error ? "!" : "✓"} Facts for ${t.product}: ${proveLine(t.proved)}`);
          }
        },
      });
    // While it runs: cards whose job the person turned on get their lists filled by an agent.
    if (runner && doing(runner, "board") && process.env.TRACT_PULLS !== "off")
      startListSchedule(g, runner, {
        onTick: (ticks) => {
          for (const t of ticks) out(t.did === "filled" ? `✓ ${t.product}: ${runner.name === "codex" ? "Codex" : "Claude"} is filling ${t.card}.` : `! ${t.product}: today's budget for agent work is spent, so ${t.card} waits.`);
        },
      });
    // While it runs: goals a person handed over get their round a day (TRACT_ROUNDS=off stops them all).
    if (runner && doing(runner, "board") && process.env.TRACT_ROUNDS !== "off")
      startRounds(g, createEnv(g, { runner: () => runner }), runner, (ticks) => {
        for (const t of ticks) if (t.did !== "waits") out(`✓ ${t.product}: working on a goal you handed over.`);
      });
    // While it runs: flows that are on move. With no agent of Tract's (or TRACT_ROUNDS=off) they still do,
    // and agents elsewhere take the work. A dev build leaves that to the Tract you use.
    if (!dev) {
      const flowRunner = process.env.TRACT_ROUNDS === "off" ? null : runner;
      startFlows(g, createEnv(g, { runner: () => flowRunner }), flowRunner, (ticks) => {
        for (const t of ticks) if (t.did === "agent") out(`✓ ${t.product}: working on ${t.says}.`);
      });
    }
    // While it runs: pages put live are opened again, so one that breaks is known here first.
    if (!dev) watchLive(g, (l, says) => out(`${l.state === "up" ? "✓" : "!"} ${l.title} (${l.url}): ${says}`)).pass().catch(() => undefined);
    if (stay && process.platform === "darwin") keepAwake(async () => (await g.requests.list(undefined, "running")).some((r) => !r.holder)).look().catch(() => undefined);
    if (!args.includes("--no-open")) openWindow(url);
    break;
  }
  case "window": {
    // What the Tract app runs: make sure the board is up, then open it.
    await ensureApp();
    openWindow(appUrl());
    break;
  }
  case "status": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const { products: rows, decisions } = await homeHere(g);
    if (!rows.length) fail("No products yet. In a product's repo, run `tract start`.");
    // What to decide first across every product, in the app home's order (core/decide.ts).
    if (decisions.length) {
      out(`${decisions.length} ${decisions.length === 1 ? "thing" : "things"} to decide, first things first:`);
      decisions.forEach((d, i) => {
        out(`${String(i + 1).padStart(3)}. ${d.name.padEnd(18)} ${d.title}`);
        if (d.sub) out(`${"".padEnd(24)}${d.sub.length > 140 ? `${d.sub.slice(0, 139).trimEnd()}…` : d.sub}`);
      });
    } else out("Nothing to decide.");
    out("");
    // Products in the order of their first decision, as the app's table lists them.
    const firstAt = (product: string) => {
      const i = decisions.findIndex((d) => d.product === product);
      return i < 0 ? decisions.length : i;
    };
    for (const r of [...rows].sort((a, b) => firstAt(a.product) - firstAt(b.product))) {
      const b = r.bet;
      const left = r.daysLeft === null ? "" : r.daysLeft < 0 ? ` (${-r.daysLeft}d over)` : ` (${r.daysLeft}d left)`;
      const num = r.primary ? `${r.primary.label} ${r.primary.value}${r.primary.before !== null ? ` (was ${r.primary.before})` : ""}` : r.counted ? `${b?.primary ?? "Count"} ${r.counted.n} (${r.counted.says})` : b?.count ? `${b.primary || "Count"} ${b.count.n} (you counted it ${shortDay(b.count.on)})` : b?.primary ? `${b.primary}: not measured yet` : "no number";
      out(`${r.name.padEnd(18)} ${(b?.stage ?? "testing").padEnd(8)} ${num}`);
      out(`${"".padEnd(19)}bet: ${b?.says || "not written"}`);
      out(`${"".padEnd(19)}test: ${b?.test ? `${b.test.pass || "no pass line"} by ${b.test.by || "no date"}${left}` : "none"}`);
      if (r.pace && !r.uncounted) out(`${"".padEnd(19)}chance: ${r.pace.says}`);
      if (r.checkpoint) out(`${"".padEnd(19)}check: ${r.checkpoint.says}`);
      // Until it's counted, a row leads with what to decide instead of numbers.
      if (r.uncounted) out(`${"".padEnd(19)}chance: too early (not counted)`);
      out(`${"".padEnd(19)}results: ${r.results ?? "none yet"} · ${r.pulled ? `pulled ${r.pulled.slice(0, 10)}` : "not pulled yet"}`);
      if (r.next) out(`${"".padEnd(19)}now: ${r.next}${r.waiting > 1 ? ` (${r.waiting} waiting on you)` : ""}`);
    }
    break;
  }
  case "check": {
    // --staged (the pre-commit hook): judge what's being committed, not what's on disk.
    if (args.includes("--staged")) process.env.TRACT_STAGED = "1";
    // Read-only: a check never registers the repo or touches the store, so the commit hook is
    // fast and works with no store running. Its truth reads the file and nothing else.
    const store = await connectStore();
    const truth = createProductTruth(store, eventBus(store));
    const repo = resolve(expandHome(args.find((a) => !a.startsWith("--")) ?? cwd));
    // Pages are only read when asked: the commit hook stays fast and works offline.
    let web: WebProof | undefined;
    if (args.includes("--web")) {
      const urls = [...new Set((await attempt(() => truth.inspect(repo))).claims.flatMap((c) => (c.anchor?.kind === "url" ? [c.anchor.url] : [])))];
      const read = new Map(
        await Promise.all(
          urls.map(async (u) => [u, await readPageNow(u).then((p) => ({ found: true as const, fingerprint: p.hash.slice(0, 16), excerpt: pageExcerpt(p.preview.title || p.preview.description, p.text, u) }), (e: unknown) => ({ found: false as const, why: `couldn't check the page: ${e instanceof Error ? e.message : String(e)}` }))] as const),
        ),
      );
      web = (u) => read.get(u) ?? { found: false, why: "not read" };
    }
    const o = await attempt(() => truth.inspect(repo, web));
    // A proof whose file git renamed, with its words still there, says where it went.
    const found = checkOffer(o, undefined, (c) => (c.anchor ? movedTo(repo, c.anchor) : null));
    // People stay out of git (adr 0011): a person's address in the file fails the commit. A handle or a
    // named quote only warns: a company's @handle, a time like @10am or a quote credited to a company
    // reads the same, and a commit shouldn't stop on a guess.
    for (const p of await attempt(() => peopleInFile(findTract(repo)))) found.push({ level: p.kind === "email" ? "fail" : "warn", what: peopleFindingLine(p) });
    const unchecked = o.claims.filter((c) => c.unchecked && c.anchor?.kind === "url");
    if (unchecked.length)
      out(web ? `! ${unchecked.length} fact${unchecked.length === 1 ? "" : "s"} on a page couldn't be checked, so ${unchecked.length === 1 ? "it keeps its" : "they keep their"} last status: ${unchecked.map((c) => `${quoted(c.text)} (${c.unchecked})`).join("; ")}.` : `Skipped ${unchecked.length} fact${unchecked.length === 1 ? "" : "s"} proven by a web page. Run tract check --web to read ${unchecked.length === 1 ? "it" : "them"}.`);
    const strict = args.includes("--strict");
    const gh = Boolean(process.env.GITHUB_ACTIONS);
    // With no facts nothing is checked: say how to add one, never that every fact holds.
    if (!o.claims.length) found.push({ level: "warn", what: NO_FACTS });
    for (const f of found) out(gh ? `::${f.level === "fail" ? "error" : "warning"} title=tract::${f.what}` : `${f.level === "fail" ? "✗" : "!"} ${f.what}`);
    const failed = found.filter((f) => f.level === "fail" || (strict && f.what !== NO_FACTS)).length;
    if (!found.length) out(`✓ ${o.name}: every fact still holds.`);
    else if (o.claims.length && !found.some((f) => f.level === "fail")) out(`✓ ${o.name}: ${o.claims.length === 1 ? "its one fact holds" : `all ${o.claims.length} facts hold`}.`);
    if (failed) fail(`${failed} problem${failed === 1 ? "" : "s"} in ${o.name}'s .tract file. Run the command after each one, or open Tract to settle ${failed === 1 ? "it" : "them"}.`);
    break;
  }
  case "proof": {
    // Written into the repo, not hosted: committing them is the person's yes, and `tract proof` again
    // brings them up to date.
    // Read-only like tract check: it never registers the repo. The bet's number comes from the store
    // when this repo is a product Tract already knows.
    if (!hasTract(cwd)) fail("Run this in a repo with a .tract file.");
    const g = await gtm();
    const offer = await attempt(() => g.truth.inspect(cwd));
    const listed = await g.truth.list();
    // The count comes from the product this repo is, never another one named on the command line.
    const known = listed.find((p) => resolve(p.dir) === resolve(cwd));
    if (args[0] && args[0] !== (known?.id ?? offer.product)) fail(`This repo is ${known?.id ?? offer.product}, not ${args[0]}. Run tract proof in ${args[0]}'s repo.`);
    const row = known ? (await g.portfolioRow(known.id)).row : null;
    // Unregistered, the file's own count still stands.
    const n = row ? (row.primary?.value ?? row.counted?.n ?? row.bet?.count?.n ?? null) : (offer.bet?.count?.n ?? null);
    // Nothing to prove yet: a badge saying "0 facts proven" would tell readers nothing true.
    if (!offer.claims.some((c) => c.kind === undefined || c.kind === "fact")) {
      out(`${offer.name}: ${NO_FACTS}`);
      out(`Then run tract proof again for ${PAGE_FILE} and its badge.`);
      break;
    }
    const head = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd, encoding: "utf8" });
    const input = {
      name: offer.name,
      facts: offer.claims.filter((c) => c.kind === undefined || c.kind === "fact").map((c) => ({ ...c, line: c.anchor ? phraseLine(cwd, c.anchor) : undefined })),
      bet: offer.bet?.says ? { says: offer.bet.says, n: row?.uncounted ? null : n, pass: offer.bet.test?.pass ?? null, by: offer.bet.test?.by ?? null } : null,
      commit: head.status === 0 ? head.stdout.trim() || null : null,
      today: localDay(),
    };
    writeFileSync(join(cwd, BADGE_FILE), proofBadge(input));
    writeFileSync(join(cwd, PAGE_FILE), proofPage(input));
    out(`✓ ${proofLine(input)}: wrote ${PAGE_FILE} and ${BADGE_FILE}.`);
    out(`  In the README: [![${proofLine(input)}](./${BADGE_FILE})](./${PAGE_FILE})`);
    break;
  }
  case "hooks": {
    if (!hasTract(cwd)) fail("Run this in a repo with a .tract file.");
    const r = installHook(cwd);
    if (r === "no-git") fail("This isn't the root of a git repo.");
    out(r === "already" ? "✓ tract check already runs before every commit here." : "✓ tract check now runs before every commit here.");
    break;
  }
  case "facts":
  case "claims": {
    const g = await gtm();
    const product = hasTract(cwd) ? (await attempt(() => g.truth.register(cwd))).product : fail("Run this in a repo with a .tract file.");
    if (args[0] === "confirm") {
      // Confirming says the fact is true of the code as it is now, so the person sees what they're
      // saying yes to first: the words, and the proof's line (what it was when last checked and
      // what it says now). Then a y/N on a terminal, or --yes.
      const offer = await g.truth.offer(product);
      const named = args.slice(1).filter((a) => !a.startsWith("--"));
      const ids = args.includes("--all") ? offer.claims.filter((c) => c.status !== "verified" && c.anchor).map((c) => c.id) : named;
      if (!ids.length) fail(args.includes("--all") ? "Nothing to confirm: every fact with proof is already checked." : "Name a fact id, or --all.");
      for (const id of ids) {
        const c = offer.claims.find((x) => x.id === id) ?? offer.held.find((x) => x.id === id);
        if (!c) continue;
        out(`${factState(c).padEnd(26)} ${quoted(c.text)}`);
        out(`${"".padEnd(27)}${c.id} · ${c.anchor?.raw ?? "no proof"}`);
        if (c.reworded) out(`${"".padEnd(27)}new words: read them against the proof`);
        if (c.status === "stale") out(`${"".padEnd(27)}was: ${c.confirmedExcerpt}\n${"".padEnd(27)}now: ${c.currentExcerpt}`);
        else if (c.currentExcerpt) out(`${"".padEnd(27)}proof: ${c.currentExcerpt}`);
      }
      if (!args.includes("--yes")) {
        const what = ids.length === 1 ? "this fact is" : `these ${ids.length} facts are`;
        if (!process.stdin.isTTY) fail(`Confirming says ${what} true of the code above. Run it again with --yes to confirm.`);
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        // Ctrl-C or Ctrl-D is a no.
        const said = await rl.question(`Confirm ${what} true of the code above? [y/N] `).catch(() => "");
        rl.close();
        if (!/^y(es)?$/i.test(said.trim())) {
          out("Nothing confirmed.");
          break;
        }
      }
      for (const id of ids) {
        try {
          await g.confirmClaim(product, id);
          out(`confirmed ${id}`);
        } catch (e) {
          out(`  ${id}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      break;
    }
    if (args[0] === "add") {
      const [text, proof] = [args[1] ?? "", args.slice(2).join(" ")];
      if (!text.trim() || !proof.includes("#")) fail(`Say the fact and where the code proves it: ${ADD_FACT}`);
      const c = await attempt(() => g.truth.addFact(product, text, proof));
      out(`✓ Added ${c.id}: ${quoted(c.text)}, ${factState(c)} (${c.anchor?.raw}).`);
      if (c.currentExcerpt) out(`  ${c.currentExcerpt}`);
      out(hookInstalled(cwd) ? "  A commit that changes that line or removes it now stops until you look." : "  tract check now looks at it; tract hooks runs that before every commit.");
      break;
    }
    if (args[0] === "move") {
      const [id, to] = [args[1] ?? "", args[2] ?? ""];
      if (!id || !to) fail("Name the fact and where it's true now: tract facts move <id> <file>[#<words>]");
      const c = await attempt(() => g.moveProof(product, id.toLowerCase(), to));
      out(`✓ ${quoted(c.text)} is now proven by ${c.anchor?.raw}: ${factState(c)}.`);
      if (c.status !== "verified") out(`  The code there differs from what you confirmed. If it's still true: tract facts confirm ${c.id}`);
      break;
    }
    if (args[0] === "drop") {
      const id = (args[1] ?? "").toLowerCase();
      if (!id) fail("Name the fact to take out: tract facts drop <id>");
      await attempt(() => g.dropClaim(product, id));
      out(`✓ Dropped ${id}. Its history stays: tract facts --history ${id}`);
      break;
    }
    if (args[0] === "prove") {
      const runner = budgetedRunner(g);
      if (!doing(runner, "prove")) fail("Proving facts needs Claude Code on this computer.");
      out(`… Looking in the code for proof of ${product}'s facts`);
      const r = await attempt(() => g.proveFacts(product, runner, { force: args.includes("--force") }));
      out(`${r.error ? "!" : "✓"} ${proveLine(r)}`);
      for (const x of r.refused) out(`  not proposed: ${x}`);
      if (r.proven.length || r.contradicted.length) out("Open Tract to accept them: one yes covers the proofs; a fact the code contradicts is yours to call.");
      if (r.error) process.exitCode = 1;
      break;
    }
    if (args[0] === "--history" || args[0] === "history") {
      const id = (args[1] ?? "").toLowerCase();
      if (!id) fail("Name a fact id: tract facts --history <id>.");
      const versions = await g.truth.claimHistory(product, id);
      if (!versions.length) fail(`No fact "${id}" in the .tract file, now or before.`);
      // Oldest first, like the file: what it said, from when to when, who said it, and its proof.
      for (const v of versions) {
        const span = `${shortDay(v.since)} – ${v.until ? shortDay(v.until) : "now"}`;
        out(`${span.padEnd(26)} ${quoted(v.text)}${v.dropped ? "  (dropped)" : ""}`);
        const proof = v.proof ?? (v.evidence?.length ? `evidence ${v.evidence.join(", ")}` : v.value !== undefined ? `${v.value} ${v.unit ?? ""}`.trim() : "no proof");
        out(`${"".padEnd(27)}by ${v.by === "you" ? "you" : v.by} · ${proof}${v.confidence ? ` · ${v.confidence} confidence` : ""}`);
      }
      break;
    }
    // Each fact in the app's words, then its id (for `tract facts confirm <id>`), its proof, and since when.
    const listed = (await g.truth.offer(product)).claims;
    if (!listed.length) out(NO_FACTS);
    for (const c of listed) {
      out(`${factState(c).padEnd(26)} ${quoted(c.text)}`);
      out(`${"".padEnd(27)}${c.id} · ${c.anchor?.raw ?? "no proof"} · ${sinceLine(c)}${c.versions ? ` · ${c.versions + 1} versions` : ""}`);
      if (c.status === "stale") out(`${"".padEnd(27)}was: ${c.confirmedExcerpt}\n${"".padEnd(27)}now: ${c.currentExcerpt}`);
      else if (c.reworded) out(`${"".padEnd(27)}new words on the same proof: ${c.currentExcerpt ?? "?"}`);
    }
    break;
  }
  case "connect": {
    out("The tract MCP is one command your agent runs: " + [NODE, BIN, "mcp"].join(" "));
    out("\nClaude Code (every repo):\n  claude " + MCP_ADD.join(" "));
    out("\nCodex, and T3 Code (it runs Codex and Claude Code with their settings):\n  codex " + CODEX_ADD.join(" "));
    out("\nCursor (~/.cursor/mcp.json), Windsurf, Zed and anything else that reads mcpServers JSON:");
    out(JSON.stringify({ mcpServers: { tract: { command: NODE, args: [BIN, "mcp"] } } }, null, 2).replace(/^/gm, "  "));
    out("\nThen ask your agent to begin a run; every change it makes shows in Tract and in `tract watch`.");
    break;
  }
  case "watch":
  case "ci": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const here = known.find((p) => p.dir === cwd)?.id;
    const product = args.find((a) => !a.startsWith("--")) ?? here;
    if (!product) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const P = product as string;
    await attempt(() => g.truth.repoOf(P));
    if (cmd === "ci") {
      const c = await g.checksNow(P);
      const gh = Boolean(process.env.GITHUB_ACTIONS);
      for (const x of c.checks) out(gh ? `::${x.level === "fail" ? "error" : "warning"} title=tract::${x.title}. ${x.detail}` : `${x.level === "fail" ? "✗" : "!"} ${x.title}${x.detail ? `. ${x.detail}` : ""}`);
      if (c.passed.length) out(`✓ ${c.passed.join(", ")}`);
      if (c.status === "fail") fail(`${c.checks.filter((x) => x.level === "fail").length} red in ${P}'s GTM.`);
      break;
    }
    // A line per write, as it lands. The last few first, so there's context.
    const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
    const runs = new Map<string, string>();
    const prompt = async (run: string | null): Promise<string> => {
      if (!run) return "";
      if (!runs.has(run)) runs.set(run, (await g.activity.runs(P, await g.truth.history(P), 40)).find((r) => r.id === run)?.prompt ?? "");
      const p = runs.get(run) ?? "";
      return p ? `  (${p})` : "";
    };
    const show = async (l: { at: string; who: string; said: string; run: string | null }) => out(`${time(l.at).padEnd(12)} ${l.who.padEnd(12)} ${l.said}${await prompt(l.run)}`);
    const first = (await g.activity.list(P, { limit: 8 })).reverse();
    for (const l of first) await show(l);
    let last = first.at(-1)?.id ?? 0;
    let status = (await g.checks(P)).status;
    out(`— watching ${P} (checks: ${status}). Ctrl-C stops.`);
    // A line as each write lands: the store says when the feed changed.
    let reading: Promise<void> = Promise.resolve();
    const catchUp = async () => {
      const fresh = (await g.activity.list(P, { since: last, limit: 100 })).reverse();
      for (const l of fresh) await show(l);
      if (fresh.length) {
        last = fresh.at(-1)?.id ?? last;
        const now = await g.checks(P);
        if (now.status !== status) out(`${"".padEnd(12)} ${"checks".padEnd(12)} ${now.status === "pass" ? "✓ all pass" : `${now.status === "fail" ? "✗" : "!"} ${now.checks[0]?.title ?? ""}`}`);
        status = now.status;
      }
    };
    await g.store.changes((table) => {
      if (table !== "activity" && table !== "*") return;
      reading = reading.then(catchUp).catch(() => undefined);
    });
    // Stay open until Ctrl-C.
    setInterval(() => undefined, 60_000);
    break;
  }
  case "context": {
    // Runs at the start of every coding session (the plugin's SessionStart hook): it never fails
    // the session. Outside a Tract repo, or on any error, it prints nothing and exits 0.
    const repo = ((): string | null => {
      for (let d = resolve(cwd); ; d = resolve(d, "..")) {
        if (hasTract(d)) return d;
        if (d === resolve(d, "..") || d === homedir()) return null;
      }
    })();
    if (!repo) process.exit(0);
    try {
      const g = await createGtm(await connectStore());
      const known = (await g.truth.list()).find((p) => resolve(p.dir) === repo);
      const product = known?.id ?? (await g.truth.register(repo)).product;
      const offer = await g.truth.offer(product);
      const row = (await g.portfolioRow(product).catch(() => null))?.row ?? null;
      const n = row?.primary?.value ?? row?.counted?.n ?? row?.bet?.count?.n ?? offer.bet?.count?.n ?? null;
      const board = await g.truth.architecture(product);
      const { pages, page } = await g.truth.pages(product);
      const label = (id: string | undefined) => board.nodes.find((x) => x.id === id)?.label || id || null;
      out(
        sessionBrief({
          name: offer.name,
          promise: offer.primaryPromise,
          product: productLine(await g.becoming.raw(product), page),
          buyer: offer.audiences.find((a) => a.id === "default")?.who ?? offer.audiences[0]?.who ?? "",
          bet: offer.bet ? { says: offer.bet.says, pass: offer.bet.test?.pass || null, by: offer.bet.test?.by || null, n: row?.uncounted ? null : n } : null,
          gtm: pages.find((p) => p.id === page)?.name ?? page,
          notes: board.nodes.filter((x) => x.kind === "note").map((x) => ({ label: x.label, by: x.by === "claude" ? "claude" : "you", on: x.on ? label(x.on) : null, act: x.act ?? null })),
          openings: await g.openings(product),
          happened: await g.record.happened({ product }).then(happenedBrief, () => []),
        }),
      );
    } catch {
      // A brief is a nicety: a session starts without one.
    }
    process.exit(0);
    break;
  }
  // The protocol from a terminal: the same two verbs as every other client (src/protocol).
  case "look":
  case "say":
  case "signal":
  case "answer":
  case "key": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    process.exitCode = await terminal(g, cmd, args, { out, stdin: readStdin, harness: harnessOf(process.env), here: (await g.truth.list()).find((p) => p.dir === cwd)?.id ?? null });
    break;
  }
  case "happened": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const valued = new Set(["--days", "--page", "--product"]);
    const flag = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
    const P = flag("--product") ?? args.find((a, i) => !a.startsWith("--") && !valued.has(args[i - 1] ?? "")) ?? known.find((p) => p.dir === cwd)?.id;
    if (!P) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const days = flag("--days");
    if (days !== undefined && !(Number(days) >= 7)) fail("Say how many days back, 7 or more: tract happened --days 30");
    const pages = args.flatMap((a, i) => (a === "--page" && args[i + 1] ? [args[i + 1] as string] : []));
    const h = await attempt(() => g.record.happened({ product: P as string, ...(days ? { days: Number(days) } : {}), ...(pages.length ? { pages } : {}) }));
    out(args.includes("--json") ? JSON.stringify(h, null, 2) : happenedText(h));
    break;
  }
  case "overhear": {
    const root = join(homedir(), ".claude", "projects");
    if (args.includes("--past")) {
      const days = Number(args[args.indexOf("--past") + 1] ?? 120) || 120;
      const g = await gtm();
      const past = await heardBefore(root, days);
      let kept = 0;
      for (const h of past.heard) kept += await g.record.hear(h);
      out(`Read ${past.sessions} sessions. ${past.heard.length} replies had numbers in them; ${kept} numbers are new.`);
      break;
    }
    if (process.stdin.isTTY) fail("A hook runs this after an agent reads a number. To read what's already on this computer: tract overhear --past");
    // A hook never gets in the way of the session it runs in: whatever goes wrong, it says nothing.
    try {
      const h = await heardFromHook(await readStdin(), root);
      if (h) await (await createGtm(await connectStore())).record.hear(h);
    } catch {
      // Not heard; the next read will be.
    }
    process.exit(0);
    break;
  }
  case "record": {
    if (process.stdin.isTTY) fail('Pipe numbers in, one JSON object a line: {"site":"example.com","source":"PostHog","metric":"signups","day":"2026-12-01","value":4}');
    const rows = (await readStdin()).split("\n").filter((l) => l.trim());
    const readings = rows.map((l, i): Reading => {
      try {
        const r = JSON.parse(l) as Partial<Reading>;
        const site = siteOf(r.site ?? "");
        if (site && r.source && r.metric && r.day && typeof r.value === "number") return { site, source: r.source, metric: r.metric, about: r.about ? (pathOf(r.about) ?? "") : "", day: r.day, value: r.value };
      } catch {
        // Said below, with the line.
      }
      return fail(`Line ${i + 1} isn't a reading: each needs site, source, metric, day and value (a number). Nothing was kept.`);
    });
    const g = await gtm();
    out(`${await attempt(() => g.record.read(readings))} of ${readings.length} are new.`);
    break;
  }
  case "merge-file": {
    // Git runs it as the merge driver: base, ours (the result goes here) and theirs. A field both
    // branches changed differently is left to the person: git's conflict markers, and exit 1.
    const [base, ours, theirs] = args;
    if (!base || !ours || !theirs) fail("Git runs this with three files: tract merge-file %O %A %B (tract start sets it up).");
    const text = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : "");
    const r = mergeTractTexts(text(base as string), text(ours as string), text(theirs as string));
    if (r.ok) {
      writeFileSync(ours as string, r.text);
      break;
    }
    process.stderr.write(`tract: couldn't merge the .tract file on its own. ${r.why}. Settle it in the file, then commit.\n`);
    spawnSync("git", ["merge-file", "-L", "ours", "-L", "base", "-L", "theirs", ours as string, base as string, theirs as string], { stdio: "ignore" });
    process.exit(1);
    break;
  }
  case "mcp": {
    if (args.includes("--two")) {
      startTwo(await gtm());
      break;
    }
    // From the source checkout, the agent talks to a front that reloads the tools when the code
    // changes (src/mcp/front.ts); the worker it starts is this same command. TRACT_RELOAD=off: no front.
    if (import.meta.url.endsWith(".ts") && process.env.TRACT_MCP_WORKER !== "1" && process.env.TRACT_RELOAD !== "off") {
      startFront({ source: ROOT.replace(/\/$/, ""), stage0: stage0Dir() });
      break;
    }
    announce("tools");
    // A clone whose .gitattributes asks for the merge rule gets it set up here, the first time its agent runs Tract.
    if (driverMissing(cwd)) {
      const bin = driverBin();
      if (bin) configureDriver(cwd, bin[0], bin[1]);
      else spawnSync("git", ["-C", cwd, "config", "--local", "merge.tract.driver", TEAMMATE_DRIVER], { stdio: "ignore" });
    }
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    startMcp(g);
    break;
  }
  case "register": {
    const g = await gtm();
    const o = await attempt(() => g.truth.register(resolve(expandHome(args.find((a) => !a.startsWith("--")) ?? cwd))));
    out(`Registered ${o.product}.`);
    // Facts only the docs back are looked for in the code once (again only when the code moves).
    if (!args.includes("--no-prove") && process.env.TRACT_PROVE !== "off") {
      const runner = budgetedRunner(g);
      if (runner) {
        const r = await g.proveFacts(o.product, runner);
        if (r.checked) out(`${r.error ? "!" : "✓"} Facts: ${proveLine(r)}`);
      }
    }
    break;
  }
  case "build": {
    // Build what people asked for: the change remembers who, and its merge drafts "it shipped" to them.
    const g = await gtm();
    const product = hasTract(cwd) ? (await attempt(() => g.truth.register(cwd))).product : fail("Run this in a repo with a .tract file.");
    const theme = args.filter((a) => !a.startsWith("--")).join(" ").trim();
    if (!theme) {
      const asks = await g.asks(product);
      fail(asks.length ? `Say which: ${asks.slice(0, 5).map((t) => `tract build "${t.theme}"`).join(", ")}.` : "Nobody has asked for anything yet. tract people shows what they asked.");
    }
    const runner = budgetedRunner(g);
    const c = await attempt(() => g.buildAsk(product, theme, runner));
    if (c.status === "waiting") {
      out(`✓ Already built. Waiting on your merge: ${c.pr?.url ?? ""}`);
      break;
    }
    out(`… Claude is building “${c.title}” in a fresh copy of the repo (cap $2)`);
    await g.changes.settled(c.id);
    const done = await g.changes.get(c.id);
    if (done.status === "waiting") out(`✓ Waiting on your merge: ${done.pr?.url ?? ""}. When it merges, "it shipped" is drafted to everyone who asked, for your yes.`);
    else fail(done.error || "It didn't finish.");
    break;
  }
  case "shipped": {
    // Words only suggest something shipped; the person says so, and "it shipped" is drafted to the askers.
    const g = await gtm();
    const product = hasTract(cwd) ? (await attempt(() => g.truth.register(cwd))).product : fail("Run this in a repo with a .tract file.");
    const theme = args.filter((a) => !a.startsWith("--")).join(" ").trim();
    if (!theme) {
      const maybe = (await g.waiting(product)).filter((t) => t.id.startsWith("maybe-shipped-"));
      if (!maybe.length) out("Nothing waits on your word about what shipped.");
      for (const t of maybe) out(`${t.title}\n  ${t.sub}\n  tract shipped "${t.ref?.theme ?? ""}" (or --not)`);
      break;
    }
    const not = args.includes("--not");
    const c = await attempt(() => g.settleShipped(product, theme, !not));
    if (!c) out(`✓ Noted: that wasn't ${theme}. Tract asks again when something newer names it.`);
    else out(`✓ Shipped: ${c.title}. "It shipped" is drafted to ${c.answers.length === 1 ? "the person" : "everyone"} who asked; nothing goes out without your yes (tract open).`);
    break;
  }
  case "change":
  case "changes": {
    const g = await gtm();
    const product = hasTract(cwd) ? (await attempt(() => g.truth.register(cwd))).product : fail("Run this in a repo with a .tract file.");
    const flag = (name: string): string | undefined => {
      const i = args.indexOf(`--${name}`);
      return i >= 0 ? args[i + 1] : undefined;
    };
    const flagged = new Set(["--card", "--why", "--start"]);
    const words = args
      .filter((a, i) => !a.startsWith("--") && !flagged.has(args[i - 1] ?? ""))
      .join(" ")
      .trim();
    const start = flag("start");
    // Asking for one (or saying yes to one an agent proposed) runs it here and waits for the pull request.
    if (cmd === "change" || start) {
      const runner = budgetedRunner(g);
      const title = (words.split(/[.\n]/)[0] ?? words).slice(0, 120);
      const c = start ? await attempt(() => g.changes.get(Number(start))) : words ? await attempt(() => g.changes.propose(product, { title, change: words, why: flag("why") ?? "", card: flag("card") ?? "", by: "you" })) : fail('Say what to change: tract change "carry ?ref= through checkout".');
      out(`… Claude is preparing “${c.title}” in a fresh copy of the repo (cap $2)`);
      await attempt(() => g.changes.start(c.id, runner));
      await g.changes.settled(c.id);
      const done = await g.changes.get(c.id);
      if (done.status === "waiting") out(`✓ Waiting on your merge: ${done.pr?.url ?? ""}${done.costUsd !== null ? ` ($${done.costUsd.toFixed(2)})` : ""}`);
      else fail(done.error || "It didn't finish.");
      break;
    }
    await g.changes.refresh(product);
    const all = await g.changes.list(product);
    if (!all.length) out('No changes to the code yet. tract change "<what>" asks Claude for one.');
    const said: Record<string, string> = { proposed: "proposed", running: "being prepared", waiting: "waiting on your merge", merged: "merged", closed: "closed unmerged", failed: "failed", dismissed: "let go" };
    for (const c of all) {
      out(`${String(c.id).padStart(4)}  ${(said[c.status] ?? c.status).padEnd(22)} ${c.title}`);
      if (c.pr) out(`${"".padEnd(29)}${c.pr.url}`);
      if (c.status === "failed" && c.error) out(`${"".padEnd(29)}${c.error}`);
    }
    break;
  }
  case "channels": {
    const json = args.includes("--json");
    const ask = args.filter((a) => a !== "--json").join(" ");
    const one = ask ? (channelRecord(ask) ?? null) : null;
    const found: ChannelRecord[] = one ? [one] : resolveChannels(ask);
    if (!found.length) fail(`No channel matches "${ask}". Try: tract channels`);
    if (json) {
      out(JSON.stringify(one ? { version: INDEX_VERSION, channel: one } : { version: INDEX_VERSION, channels: found }, null, 2));
      break;
    }
    // A list is one line each; one channel (or a single match) shows everything.
    if (found.length > 1) {
      for (const c of found) out(`${c.id.padEnd(8)} ${c.summary}`);
      out(`\nIndex ${INDEX_VERSION}. tract channels <id> for limits, rules and APIs.`);
      break;
    }
    const c = found[0] as ChannelRecord;
    out(`${c.label} (${c.id}, version ${c.version}): ${c.summary}`);
    if (c.limits.length) out("\nLimits");
    for (const l of c.limits) out(`  ${l.label}: ${l.max} ${l.unit === "graphemes" ? "chars" : l.unit}${l.where ? ` on ${l.where}` : ""}${l.hard ? ", blocks approval" : ""} (${l.basis}; ${l.source}, checked ${l.checkedAt})`);
    if (c.delivery.length) out("\nDelivered by hand");
    for (const d of c.delivery) out(`  ${d.label}${d.link ? `: ${d.link}` : ""}`);
    if (c.rules.length) out("\nRules");
    for (const r of c.rules) out(`  ${r.text} (${r.source}, checked ${r.checkedAt})`);
    if (c.bindings.length) out("\nAPIs and tools");
    for (const b of c.bindings) out(`  ${b.name} [${b.kind}, ${b.does}]: ${b.rateLimit}; ${b.unitCost}. Scopes: ${b.scopes.join(", ")} (${b.source}, checked ${b.checkedAt})`);
    break;
  }
  case "communities": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const here = known.find((p) => p.dir === cwd)?.id;
    const at = args.indexOf("--product");
    const named = at >= 0 ? args[at + 1] : undefined;
    const plain = args.filter((a, i) => !a.startsWith("--") && (at < 0 || i !== at + 1));
    if (plain[0] === "resume") {
      const community = plain.slice(1).join(" ");
      const P = named ?? here;
      if (!community || !P) fail("Say which community, in a product's repo: tract communities resume r/selfhosted");
      await attempt(() => g.resumeCommunity(P as string, community));
      out(`Resumed ${community}: first touches can go there again.`);
      break;
    }
    const P = plain[0] ?? named ?? here;
    if (!P) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const paused = await attempt(() => g.pausedCommunities(P as string));
    const read = await g.communities.rules();
    out(paused.length ? "Paused" : `Nothing paused. At most ${FIRST_TOUCH_CAP} first touches a day into one community.`);
    for (const p of paused) out(`  ${p.label}: ${PAUSE_WORDS[p.kind]} on ${p.on}. tract communities resume ${p.label}`);
    out("\nRules on self-promotion");
    for (const r of [...read, ...COMMUNITY_RULES.filter((x) => !read.some((y) => y.community === x.community))]) out(`  ${r.label || r.community}, read ${r.checkedAt}: “${r.quote}” (${r.source})`);
    break;
  }
  case "outcomes":
  case "results": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const here = known.find((p) => p.dir === cwd)?.id;
    const flag = (name: string): string | undefined => {
      const i = args.indexOf(`--${name}`);
      return i >= 0 ? args[i + 1] : undefined;
    };
    const flagged = new Set(["--currency", "--on", "--source", "--source-ref", "--product"]);
    const plain = args.filter((a, i) => !a.startsWith("--") && !flagged.has(args[i - 1] ?? ""));
    const sub = plain[0] === "add" || plain[0] === "pull" ? plain.shift() : undefined;
    if (cmd === "results" && sub !== "pull") fail("Try: tract results pull [product]");
    const product = (sub === "add" ? flag("product") : plain[0]) ?? here;
    if (!product) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const P = product as string;
    await attempt(() => g.truth.repoOf(P));
    if (sub === "add") {
      await attempt(async () => agentScope(g)?.checkWrite(P));
      const [ref, kind, value] = plain;
      if (!ref || !kind) fail(`Say the copy's ref and what came back: tract outcomes add launch-post signup [count]. Kinds: ${OUTCOME_KINDS.join(", ")}.`);
      const told = await attempt(async () => {
        const o = { product: P, ref: ref as string, kind: kind as OutcomeKind, value: value === undefined ? 1 : Number(value), currency: flag("currency") ?? null, observedAt: flag("on") ?? localDay(), source: flag("source") ?? recorder, sourceRef: flag("source-ref") ?? null, key: flag("key") ?? null, event: flag("event") ?? null, createdBy: recorder };
        return agent ? recordAsAgent(g, await agentSpeaker(g), o) : { ...(await g.recordOutcome(o)), waiting: null };
      });
      if (!told.outcome) {
        out(waitsFor(told.waiting));
        break;
      }
      const r = told;
      if (r.duplicate) out(`Already recorded (${r.outcome.source} ${r.outcome.sourceRef}).`);
      else out(`Recorded ${r.outcome.currency ? moneyWords(r.outcome.currency, r.outcome.value) : kindWords(r.outcome.kind, r.outcome.value)} for ${r.outcome.ref}${r.outcome.asset ? "" : ` (no copy is called "${r.outcome.ref}" yet)`}.`);
      break;
    }
    if (sub === "pull") {
      const runner = budgetedRunner(g);
      out(`… Pulling results for ${P} by ref`);
      const r = await pullNow(g, runner, P);
      out(`${r.ok ? "✓" : "!"} ${r.note}`);
      for (const m of r.missing) out(`  ${m}`);
      out(`  ${r.recorded} new since ${r.since}${r.costUsd !== null ? ` · $${r.costUsd.toFixed(3)}` : ""}`);
      if (!r.ok) process.exitCode = 1;
      break;
    }
    const res = await g.results(P);
    if (args.includes("--json")) {
      out(JSON.stringify(res, null, 2));
      break;
    }
    if (!res.outcomes.length) {
      out(`Nothing has come back for ${P} yet. Links in copy carry ?ref=<copy id>; tract results pull reads your tools, or tract outcomes add logs one by hand.`);
      break;
    }
    const copy = await g.assets.list(P);
    for (const [id, t] of Object.entries(res.byAsset)) {
      const a = copy.find((x) => x.id === id);
      out(`${(a?.title.trim() || id).slice(0, 40).padEnd(42)} ${totalsLine(t, a?.delivered?.on ?? a?.published?.on ?? null)}`);
    }
    const loose = res.outcomes.filter((o) => !o.asset);
    if (loose.length) out(`${"No copy by that ref".padEnd(42)} ${[...new Set(loose.map((o) => o.ref))].join(", ")}`);
    const bet = (await g.truth.offer(P)).bet;
    if (res.bet && bet) out(`\nThe bet: ${bet.primary} ${res.bet.n}${bet.test?.pass ? ` (pass: ${bet.test.pass})` : ""}. ${res.bet.says}.`);
    const last = await g.outcomes.lastPull(P);
    out(last ? `Last pulled ${last.at.slice(0, 16)}.` : "Never pulled: tract results pull.");
    break;
  }
  // Git for your market (adr 0023): main and its branches, each with its people and its prediction
  // against what came back. `tract merge <branch>` is a person's call.
  case "branches":
  case "merge": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const here = known.find((p) => p.dir === cwd)?.id;
    const words = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--why");
    const P = cmd === "merge" ? (words.length > 1 ? words[0] : here) : (words[0] ?? here);
    if (!P) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const product = P as string;
    await attempt(() => g.truth.repoOf(product));
    if (cmd === "merge") {
      const id = words.at(-1);
      if (!id || (words.length === 1 && !here)) fail("Say which branch: tract merge <branch>. tract branches lists them.");
      const why = (() => {
        const i = args.indexOf("--why");
        return i >= 0 ? (args[i + 1] ?? "") : "";
      })();
      const after = await attempt(() => g.mergeBranch(product, id as string, why));
      const b = after.find((x) => x.id === id);
      await g.activity.record(product, { page: id, who: "you", kind: "page", said: `Merged “${b?.name ?? id}” into main` });
      out(`✓ Merged “${b?.name ?? id}” into main. Its promise, price and buyer are the product's now; new branches start from them.`);
      break;
    }
    const bs = await g.branches(product);
    if (args.includes("--json")) {
      // Counts for anyone; who they are and what they said only where this may read them.
      const people = await mayReadPeople(g, product);
      out(JSON.stringify(people ? bs : bs.map((b) => ({ ...b, persons: [], quotes: [] })), null, 2));
      break;
    }
    for (const b of bs) {
      out(`${b.open ? "*" : " "} ${branchLine(b)}`);
      out(`    ${b.verdict.says}`);
      if (b.recommend) out(`    Tract would ${b.recommend.act}: ${b.recommend.why}`);
    }
    if (bs.length < 2) out("\nOnly main so far. Try a buyer, promise or price without touching it: in the app, New branch on the Branches view; or ask your agent to branch_from_main.");
    break;
  }
  case "people": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const product = args.find((a) => !a.startsWith("--")) ?? known.find((p) => p.dir === cwd)?.id;
    if (!product) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const P = product as string;
    await attempt(() => g.truth.repoOf(P));
    await peopleOnly(g, P);
    const rels = await g.relationships(P);
    // People data: printed here, on this machine, and never written to a file.
    if (args.includes("--json")) {
      out(JSON.stringify(rels, null, 2));
      break;
    }
    if (!rels.length) {
      out(`Nobody yet for ${P}. A find with a person on it, copy that goes to someone, or a payment a tool ties to someone starts one.`);
      break;
    }
    out(`${P}: ${peopleLine(countsOf(rels)) ?? ""}`);
    // What they asked for, and where each ask has got: build it, merge it, then "it shipped" to them.
    const asks = await g.asks(P);
    if (asks.length) {
      out(`\nAsked for (${asks.length})`);
      for (const t of asks) {
        const c = t.change;
        const waiting = t.replies.reduce((n, r) => n + (r.state === "sent" ? 0 : r.waiting), 0);
        const state = !c
          ? `tract build "${t.theme}"`
          : c.status === "merged"
            ? t.replies.length
              ? waiting
                ? `shipped · ${waiting} "it shipped" ${waiting === 1 ? "reply waits" : "replies wait"} for your yes in the app`
                : "shipped · everyone's told"
              : "shipped"
            : c.status === "waiting"
              ? `waiting on your merge: ${c.url ?? ""}`
              : c.status === "running"
                ? "Claude is building it"
                : `${c.status === "proposed" ? "proposed" : c.status === "failed" ? "couldn't build it" : "closed unmerged"} · tract build "${t.theme}"`;
        out(`  ${`${t.theme} · ${peopleCount(t.askers.length)}`.slice(0, 44).padEnd(46)} ${state}`);
      }
    }
    for (const stage of RELATIONSHIP_STAGES) {
      const here = rels.filter((r) => r.stage === stage);
      if (!here.length) continue;
      out(`\n${stage[0]?.toUpperCase()}${stage.slice(1)} (${here.length})`);
      for (const r of here) {
        const who = `${r.entity.name}${r.entity.email ? ` <${r.entity.email}>` : ""}`;
        const latest = r.steps.at(-1);
        out(`  ${who.slice(0, 44).padEnd(46)} ${shortDay(r.last)}${r.quiet ? " · quiet" : ""}  ${latest?.what ?? ""}`);
        const flag = r.waiting?.on === "you" ? `waiting on you since ${shortDay(r.waiting.since)}` : r.waiting?.on === "them" ? `no answer yet, sent ${shortDay(r.waiting.since)}` : null;
        if (flag) out(`  ${"".padEnd(46)} ! ${flag}`);
        for (const p of r.promises) out(`  ${"".padEnd(46)} ${p.late ? "! late" : "· due"} ${shortDay(p.due)}: “${p.says}”`);
      }
    }
    break;
  }
  case "said": {
    // A result in one plain sentence, matched to a person (core/said.ts). Unclear: one question with
    // its choices, asked here when there's a terminal, else named in the error with the flag that answers it.
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const flag = (name: string): string | undefined => {
      const i = args.indexOf(`--${name}`);
      return i >= 0 ? args[i + 1] : undefined;
    };
    const flagged = new Set(["--product", "--who", "--kind", "--ref"]);
    const sentence = args.filter((a, i) => !a.startsWith("--") && !flagged.has(args[i - 1] ?? "")).join(" ").trim();
    if (!sentence) fail(`Say what came back in a sentence: tract said "Dee replied, wants a call Thursday", or tract said "Sam paid $49".`);
    const product = flag("product") ?? known.find((p) => p.dir === cwd)?.id;
    if (!product) fail(`Run this in a product's repo, or name one with --product: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const P = product as string;
    await attempt(() => g.truth.repoOf(P));
    await peopleOnly(g, P);
    const kind = flag("kind");
    if (kind && !(SAID_KINDS as readonly string[]).includes(kind)) fail(`--kind is one of ${SAID_KINDS.join(", ")}.`);
    const choice: SaidChoice = { ...(flag("who") ? { who: Number(flag("who")) } : {}), ...(kind ? { kind: kind as SaidKind } : {}), ...(flag("ref") ? { ref: flag("ref") } : {}) };
    for (;;) {
      const r = await attempt(() => saidHere(g, P, sentence, choice));
      if ("waiting" in r) {
        out(waitsFor(r.waiting));
        break;
      }
      if ("recorded" in r) {
        const o = r.recorded.outcome;
        const what = r.recorded.kind === "no" ? "a no" : o.currency ? moneyWords(o.currency, o.value) : kindWords(o.kind, o.value);
        out(`Recorded ${what} from ${r.recorded.who.name}, on ${o.ref}${o.asset ? "" : ` (no copy is called "${o.ref}" yet)`}.`);
        break;
      }
      const { field, question, options } = r.ask;
      const hint = field === "who" ? "--who <id>" : field === "kind" ? "--kind <kind>" : "--ref <copy>";
      if (!options.length) fail(question);
      if (!process.stdin.isTTY) fail(`${question}\n${options.map((o) => `  ${o.value.padEnd(10)} ${o.label}`).join("\n")}\nRun it again with ${hint}.`);
      out(question);
      options.forEach((o, i) => out(`  ${i + 1}. ${o.label}`));
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      // Ctrl-C or Ctrl-D records nothing.
      const said = await rl.question("Number: ").catch(() => "");
      rl.close();
      const pick = options[Number(said.trim()) - 1];
      if (!pick) {
        out("Nothing recorded.");
        break;
      }
      if (field === "who") choice.who = Number(pick.value);
      else if (field === "kind") choice.kind = pick.value as SaidKind;
      else choice.ref = pick.value;
    }
    break;
  }
  case "share": {
    // Only the person groups products: an agent on one product never reads another's people otherwise (src/mcp/scope.ts).
    const g = await gtm();
    const known = new Set((await g.truth.list()).map((p) => p.id));
    const named = args.filter((a) => !a.startsWith("--"));
    for (const p of named) if (!known.has(p)) fail(`No product "${p}". Products: ${[...known].join(", ") || "none yet"}.`);
    if (args.includes("--off")) await setPeopleGroup(g, (await peopleGroups(g)).find((x) => x.includes(named[0] ?? ""))?.filter((p) => p !== named[0]) ?? []);
    else if (named.length === 1) fail("Name two or more products that are one business: tract share shop-a shop-b.");
    else if (named.length > 1) await setPeopleGroup(g, named);
    const groups = await peopleGroups(g);
    out(groups.length ? groups.map((x) => `Share people: ${x.join(", ")}`).join("\n") : "Every product keeps its people to itself.");
    break;
  }
  case "budget": {
    const g = await gtm();
    const set = args.find((a) => !a.startsWith("--"));
    if (set !== undefined) {
      const v = Number(set.replace(/^\$/, ""));
      if (!Number.isFinite(v) || v < 0) fail("Say the daily budget in dollars: tract budget 5.");
      await g.budget.setDaily(v);
    }
    const t = await g.budget.today();
    out(`$${t.spent.toFixed(2)} of $${t.daily.toFixed(2)} spent today on agent work across every product.`);
    break;
  }
  case "traces": {
    // The paths agents walked through Tract's tools (src/canvas/traces.ts). No people data: tool
    // names, timings, error codes and argument names, and each run's job in its agent's words.
    const g = await gtm();
    const known = await g.truth.list();
    const at = args.indexOf("--run");
    const run = at >= 0 ? args[at + 1] : undefined;
    if (at >= 0 && !run) fail("Say which run: tract traces --run <id>. tract traces lists them.");
    const named = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--run");
    const product = named ?? known.find((p) => p.dir === cwd)?.id;
    const v = await tracesView(g, mcpToolNames(g), { product: run ? undefined : product, run, limit: args.includes("--json") ? 50 : 10 });
    if (args.includes("--json")) {
      out(JSON.stringify(v, null, 2));
      break;
    }
    if (!v.runs.length) {
      out(run ? `No run ${run} in the traces. tract traces lists them.` : `No traces${product ? ` for ${product}` : ""} yet. They start when an agent calls a tool over tract mcp.`);
      break;
    }
    const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    out(run ? `Run ${run}` : `${product ?? "Every product"}: the ${v.runs.length === 1 ? "latest run" : `latest ${v.runs.length} runs`}, newest first`);
    for (const r of v.runs) {
      const failed = r.steps.filter((s) => s.error).length;
      const last = r.steps.at(-1);
      const span = last ? Date.parse(last.at) + last.ms - Date.parse(r.startedAt) : 0;
      out(`\n${when(r.startedAt)}  ${r.job ? `“${r.job}”` : r.run ? "(no job named)" : "(outside any run)"}`);
      out(`  ${[r.harness, r.thread, r.branch && `on ${r.branch}`, !product && r.product].filter(Boolean).join(" · ")}`);
      out(`  ${compressPath(r.steps)}`);
      out(`  ${r.steps.length} ${r.steps.length === 1 ? "call" : "calls"}${failed ? ` · ${failed} failed` : ""} · ${duration(r.ms)} in tools over ${duration(span)}${r.run ? ` · run ${r.run}` : ""}`);
      if (run)
        for (const s of r.steps) out(`    ${new Date(s.at).toLocaleTimeString("en-US", { hour12: false })}  ${s.tool.padEnd(26)} ${duration(s.ms).padStart(7)}  ${s.error ? `✗ ${s.error}` : "ok"}${s.args.length ? `  (${s.args.join(", ")})` : ""}`);
    }
    if (!run) {
      const sm = v.summary;
      out(`\nAcross the last ${sm.runs} ${sm.runs === 1 ? "run" : "runs"}: ${sm.steps} calls, ${sm.errors} failed`);
      const paths = [...sm.triples, ...sm.pairs];
      if (paths.length) {
        out("Paths taken most:");
        for (const p of paths) out(`  ×${p.n}  ${p.path.join(" → ")}`);
      } else out("No path taken twice yet.");
      out(`Never used (${sm.unused.length}): ${sm.unused.join(", ") || "none"}`);
    }
    if (v.unsaved) out(`\n! ${v.unsaved} ${v.unsaved === 1 ? "step" : "steps"} couldn't be saved.`);
    break;
  }
  case "paths": {
    // Desire paths (src/core/paths.ts): read from the traces, proposed, never applied.
    const opt = (name: string) => {
      const i = args.indexOf(`--${name}`);
      return i >= 0 ? (args[i + 1] ?? fail(`Say what --${name} is: tract paths --${name} <value>.`)) : undefined;
    };
    const days = Number(opt("days") ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > 90) fail("Say how many days to read, 1 to 90: tract paths --days 7.");
    const from = opt("from");
    const named = args.find((a, i) => !a.startsWith("--") && !["--days", "--from"].includes(args[i - 1] ?? ""));
    let r: PathsRead;
    let product: string | undefined;
    if (from) {
      // A scored run's file (pnpm runs): each job's trace, kept without argument values. Its own day, not --days.
      let file: { scores?: { job: string; agent: string; finished: boolean; traces?: PathRun[] }[] };
      try {
        file = JSON.parse(readFileSync(resolve(cwd, from), "utf8")) as typeof file;
      } catch (e) {
        fail(`Couldn't read ${from}: ${e instanceof Error ? e.message : String(e)}`);
        break;
      }
      const runs = (file.scores ?? []).flatMap((sc) => (sc.traces ?? []).map((t) => ({ ...t, scoredJob: `${sc.agent} ${sc.job}`, finished: sc.finished })));
      if (!runs.length) fail(`${from} has no traces. Scored runs keep them from this version of pnpm runs on.`);
      const g = await createGtm(await memoryStore());
      const tools = mcpToolShapes(g);
      await g.close();
      product = named;
      r = desirePaths(named ? runs.filter((x) => x.product === named) : runs, tools, { compare: from });
    } else {
      const g = await gtm();
      product = named ?? (await g.truth.list()).find((p) => p.dir === cwd)?.id;
      r = await pathsView(g, mcpToolShapes(g), { product, days });
    }
    if (args.includes("--json")) {
      out(JSON.stringify(r, null, 2));
      break;
    }
    const over = from ? `the scored run in ${from}` : `the last ${days === 1 ? "day" : `${days} days`}`;
    out(`${product ?? "Every product"}: desire paths over ${over}, from ${r.runs} ${r.runs === 1 ? "run" : "runs"} and ${r.steps} tool calls.`);
    if (!r.pick) {
      out(r.runs < 2 ? "Too few runs to see a path agents keep walking. They're read from every tool call over tract mcp." : "No path agents walked in two runs or more that a tool doesn't already pave.");
    } else {
      const p = r.pick;
      out(`\nThe one to pave: ${p.doing}`);
      out(`  Seen in: ${p.seenIn.join(", ")}${p.runs > p.seenIn.length ? ` and ${p.runs - p.seenIn.length} more` : ""}`);
      for (const x of p.paths) out(`  As walked: ${x}`);
      out(`  Pave it: ${p.pave}`);
      out(`  Prove it: ${p.check}`);
      out("  Nothing is changed: a person, or an agent in a run, decides whether to pave it.");
    }
    const rest = r.candidates.filter((c) => c !== r.pick).slice(0, 5);
    if (rest.length) {
      out("\nAlso seen:");
      for (const c of rest) out(`  ${c.doing} ${c.runs < 2 ? "(one run so far) " : ""}→ ${c.pave}`);
    }
    if (r.unused.length) out(`\nNever reached for (${r.unused.length}): ${r.unused.join(", ")}`);
    break;
  }
  case "subjects": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const here = known.find((p) => p.dir === cwd)?.id;
    const at = args.indexOf("--product");
    const named = at >= 0 ? args[at + 1] : undefined;
    const plain = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--product");
    if (plain[0] === "merge") {
      const [, from, into] = plain;
      if (!from || !into) fail("Say which two: tract subjects merge <the one that goes> <the one that stays>.");
      const P = named ?? here;
      if (!P) fail(`Run this in a product's repo, or pass --product: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
      const left = await attempt(() => g.truth.mergeSubjects(P as string, from as string, into as string));
      const view = (await g.subjects(P as string)).find((x) => x.id === left.id);
      out(`✓ “${from}” is now part of “${left.name}” (${left.id}). ${view ? `${view.cards.length} ${view.cards.length === 1 ? "card shows" : "cards show"} it; ${view.rules.length} ${view.rules.length === 1 ? "rule" : "rules"} on it.` : ""}`.trim());
      break;
    }
    const P = named ?? plain[0] ?? here;
    if (!P) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const list = await attempt(() => g.subjects(P as string));
    const same = likelySame(list);
    if (args.includes("--json")) {
      out(JSON.stringify({ product: P, subjects: list, maybeSame: same.map(([a, b]) => ({ a, b })) }, null, 2));
      break;
    }
    if (!list.length) {
      out(`${P} has no subjects yet. Audience, competitor and partner cards become subjects.`);
      break;
    }
    for (const k of SUBJECT_KINDS) {
      const of = list.filter((x) => x.kind === k);
      if (!of.length) continue;
      out(`\n${SUBJECT_KIND_WORDS[k]}`);
      for (const x of of) {
        const refs = [x.cards.length && `${x.cards.length} ${x.cards.length === 1 ? "card" : "cards"}`, x.rules.length && `${x.rules.length} ${x.rules.length === 1 ? "rule" : "rules"}`, x.claims.length && `${x.claims.length} ${x.claims.length === 1 ? "claim" : "claims"}`].filter(Boolean).join(", ");
        out(`  ${x.id.padEnd(24)} ${x.name.slice(0, 60)}${x.domain ? `  ${x.domain}` : ""}${refs ? `  (${refs})` : ""}${x.mergedFrom?.length ? `  was ${x.mergedFrom.map((m) => m.id).join(", ")}` : ""}`);
      }
    }
    if (same.length) {
      out("\nMaybe the same thing:");
      for (const [a, b] of same) out(`  ${a} and ${b}: tract subjects merge ${a} ${b}`);
    }
    break;
  }
  case "product": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const P = args.find((a) => !a.startsWith("--")) ?? known.find((p) => p.dir === cwd)?.id;
    if (!P) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const b = await attempt(() => g.becoming.read(P as string));
    out(args.includes("--json") ? JSON.stringify({ product: P, ...b }, null, 2) : becomingText(b));
    break;
  }
  case "work": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const at = args.indexOf("--product");
    const P = (at >= 0 ? args[at + 1] : args.find((a) => !a.startsWith("--"))) ?? known.find((p) => p.dir === cwd)?.id;
    if (!P) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const jobs = await attempt(() => g.work.read(P as string));
    if (args.includes("--json")) {
      out(JSON.stringify({ product: P, work: jobs }, null, 2));
      break;
    }
    if (!jobs.length) {
      out(`Nothing learned yet about how ${P}'s buyers work. Agents add to it as they find people and read replies; ask yours to start with what it knows.`);
      break;
    }
    for (const w of jobs) out(`\n${workText(w)}`);
    break;
  }
  case "doctor": {
    const g = await gtm();
    out(`Data: ${g.store.where} (Postgres)${existsSync(defaultSqlitePath()) ? `; the SQLite file it came from is kept at ${defaultSqlitePath()}` : ""}`);
    for (const p of await g.truth.list()) {
      try {
        const o = await g.truth.offer(p.id);
        const bad = o.claims.filter((c) => c.status !== "verified").length;
        out(`  ${p.id}  ${!o.claims.length ? "no facts yet" : bad ? (bad === 1 ? "1 fact needs a look" : `${bad} facts need a look`) : o.claims.length === 1 ? "the fact holds" : `all ${o.claims.length} facts hold`}  ${p.dir}`);
      } catch (e) {
        out(`  ${p.id}  ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    out(appStale() ? "App: needs building (run tract setup)" : "App: built");
    out(existsSync(APP) ? `Tract app: ${APP}` : "Tract app: not installed (run tract setup)");
    const mcp = mcpAdded();
    out(
      mcp === null
        ? "Claude Code: not installed"
        : mcp === true
          ? "Claude Code: has the tract MCP (/mcp__tract__start, /mcp__tract__status, /mcp__tract__ship)"
          : mcp === "stale"
            ? "Claude Code: tract MCP points somewhere else (run tract setup)"
            : "Claude Code: no tract MCP yet (run tract setup)",
    );
    const codex = codexAdded();
    if (codex !== null) out(codex ? "Codex: has the tract MCP" : "Codex: no tract MCP yet (run tract setup)");
    const last = lastDigest();
    const ran = last ? `last ran ${new Date(last.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}: ${last.said}` : "hasn't run yet";
    out(digestInstalled() ? `Morning digest: on, 8:30 each day; ${ran} (${digestLog()})` : `Morning digest: off (tract digest --on)${last ? `; ${ran}` : ""}`);
    out(alwaysOn() ? "Stays on when closed: yes (tract off stops that)" : "Stays on when closed: no, so loops and agents stop with it (tract on)");
    out(`Server log: ${serverLog()}`);
    break;
  }
  case "store": {
    // Where people data lives, what came in from SQLite, and the way back out.
    if (args[0] === "export") {
      const file = args[1] ? resolve(expandHome(args[1])) : fail("Name a new file: tract store export ~/tract-backup.db");
      const store = await attempt(() => connectStore());
      const counts = await attempt(() => exportSqlite(store, file));
      const rows = Object.values(counts).reduce((a, b) => a + b, 0);
      out(`✓ Wrote ${rows} rows to ${file}, in the SQLite schema Tract used before Postgres.`);
      out(`  To go back to an older Tract: TRACT_DB=${file} (or copy it over ${defaultSqlitePath()}).`);
      await store.close();
      break;
    }
    if (args[0]) fail("Try: tract store, or tract store export <file.db>");
    const store = await attempt(() => connectStore());
    await store.one("select 1");
    const info = await hostInfo();
    out(`Data: ${store.where} (Postgres, through PGlite)`);
    if (info) out(`Kept open by process ${info.pid} since ${info.started.slice(0, 19).replace("T", " ")}; it stops on its own when nothing uses it.`);
    const report = existsSync(importReportOf(defaultStorePath())) ? info?.imported : null;
    if (report) {
      out(`Moved in from ${report.from} on ${report.at.slice(0, 10)}. That file is untouched: it's your backup.`);
      const drift = sqliteChangedAfter(report);
      if (drift) out(`! The old file changed at ${drift.slice(0, 19).replace("T", " ")}, after the move. An older Tract may still be running and writing there; those writes aren't here. Quit it, then restart Tract.`);
      for (const [t, n] of Object.entries(report.tables)) if (n) out(`  ${t.padEnd(20)} ${n}`);
      const unused = report.skipped.filter((s) => s.rows);
      if (unused.length) out(`  Tables Tract no longer uses, kept as JSON beside the store: ${unused.map((s) => `${s.table} (${s.rows})`).join(", ")}`);
      if (report.dangling.length) out(`  Copied as they were: ${report.dangling.join("; ")}`);
    } else if (existsSync(defaultSqlitePath())) out(`The old SQLite file is at ${defaultSqlitePath()}.`);
    out("tract store export <file.db> writes every row back into a SQLite file.");
    await store.close();
    break;
  }
  case "pack": {
    // Everything here as one file: to keep, to read, or to open somewhere else (docs/adr/0048).
    const file = resolve(args[0] ? expandHome(args[0]) : `cofork-${localDay()}.json`);
    if (existsSync(file)) fail(`${file} is already there. Name a new one: tract pack ~/my-businesses.json`);
    const g = await gtm();
    const c = await attempt(() => pack(g.store, { fileOf: (p) => g.truth.fileOf(p), you: youPath() }));
    writeFileSync(file, JSON.stringify(c), { mode: 0o600 });
    out(`✓ Everything here is in ${file}: ${c.tables.products?.length ?? 0} businesses. It has people's names and words in it, so keep it somewhere private.`);
    out(`  Left behind: ${c.leftBehind.join(" ")}`);
    break;
  }
  case "unpack": {
    const [file, to] = args;
    if (!file || !to) fail("Name the file and a new folder for it: tract unpack cofork-2026-12-29.json ~/my-businesses");
    const folder = resolve(expandHome(to as string));
    if (existsSync(folder)) fail(`${folder} is already there. Name a new folder.`);
    const raw = await attempt(async () => JSON.parse(readFileSync(resolve(expandHome(file as string)), "utf8")) as unknown);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const you = join(folder, "you.tract");
    // Nobody else knows this folder yet, so this process may open it alone.
    const pg = await createPGlite(join(folder, "store"));
    try {
      const r = await unpack(raw, pg, { folder, you });
      out(`✓ ${r.businesses.length} businesses are in ${folder}, with everything known about them.`);
    } catch (e) {
      await pg.close();
      rmSync(folder, { recursive: true, force: true });
      fail(e instanceof GtmError ? e.message : "It couldn't be unpacked. Nothing was made.");
    }
    await pg.close();
    out(`  Open it: TRACT_STORE=${join(folder, "store")} TRACT_YOU=${you} TRACT_PORT=4318 tract open`);
    break;
  }
  case "promote": {
    // What a dev build wrote went to a copy beside the store (src/truth/files.ts): it reaches the real file only here.
    const p = await attempt(() => promoteDevCopy(findTract(cwd), args.includes("--drop")));
    if (p.did === "conflict") fail(`The dev copy and ${p.file} both changed: ${p.why}. Settle it in one of them, then promote again.`);
    out(p.did === "nothing" ? "No dev build wrote to this product's .tract file." : p.did === "dropped" ? `Dropped what the dev build wrote. ${p.file} is as it was.` : `Put what the dev build wrote into ${p.file}.`);
    break;
  }
  default:
    fail(unknownCommand(cmd));
}
