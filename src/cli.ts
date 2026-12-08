// tract: one command, run from any product repo.
//   tract setup                   once per computer: tract on your PATH, the app built, Tract in Applications, the MCP in Claude Code
//   tract start [--no-open]       in a repo: Claude reads the code and drafts the .tract file and the first board, then opens it
//   tract init [slug] [Name]      write a .tract file here from what the repo says (its README's title, its description), no agent
//   tract                         open the board
//   tract status                  what to decide first across every product, then each product: its bet, its test, its number
//   tract check [--strict] [--web]   fail when a fact's proof changed or is gone, or an approval nobody gave here is in the file (CI and the commit hook); --web reads pages too
//   tract check --adopt           at the keyboard: approvals and confirmed facts in the file that you made by hand or elsewhere are yours
//   tract hooks                   run tract check before every commit in this repo, and merge .tract files by card
//   tract merge <base> <ours> <theirs> [--name branch]   git's merge driver for .tract files (tract init installs it)
//   tract proof [product]         write PROOF.md and tract-proof.svg here: each fact beside its proof, and the bet's number
//   tract facts                   each fact and whether its code still proves it
//   tract facts confirm <id|--all>   confirm facts whose proof you checked
//   tract facts --history <id>    every version a fact (or belief, number, decision) has had, and who made each
//   tract facts prove [--force]   look in the code for proof of facts only your docs back (Haiku, $0.10 cap)
//   tract change "<what>" [--card id] [--why "..."]   Claude prepares a pull request that changes the product ($2 cap)
//   tract changes [--start <id>]  changes to the product's code: proposed, waiting on your merge, merged
//   tract context                 in a repo with a .tract file: a short brief for a coding session (the plugin's SessionStart hook)
//   tract mcp                     serve the agent interface over stdio
//   tract connect                 how to add the tract MCP to Codex, Cursor, T3 Code or any other agent
//   tract watch [product]         every write to a product as it happens, in plain words
//   tract ci [product]            the GTM's checks (bet, copy, facts, links, numbers, frames); exits 1 on a red
//   tract channels [id|query] [--json]   how each channel works: limits, delivery links, rules, APIs, with sources
//   tract outcomes [product] [--json]     what came back by ref: totals per piece of copy, and the bet's count
//   tract outcomes add <ref> <kind> [value] [--currency USD] [--on YYYY-MM-DD] [--source you] [--source-ref id] [--key id] [--event name] [--product p]
//                                 log one result by hand (visit, signup, payment, reply, install, booking, call, donation, listing, subscriber, other)
//   tract results pull [product]  read the tools you granted for results by ref since the last pull (Haiku, $0.10 cap)
//   tract people [product] [--json]     where each person or company stands: asked, told, tried, paid, left, quiet
//   tract share <product> <product>...  these products are one business: their agents may read each other's people
//   tract share --off <product>   take a product out of its group again (`tract share` lists the groups)
//   tract budget [dollars]        the daily budget for agent work across every product, and what's spent today
//   tract subjects [product] [--json]   the real things the GTM is about: audiences, rivals, partners, channels, markets
//   tract subjects merge <a> <b> [--product p]   a and b are one thing: fold a into b (every reference moves; a's id stays in b's history)
//   tract store                   where people data lives (Postgres), and the SQLite file it came from
//   tract store export <file.db>  every row written back into a new SQLite file (a backup, or the way back)
//   tract digest                  run the background jobs once, then one notification of what waits on you (launchd runs it at 08:30)
//   tract digest --on | --off     turn the morning digest on or off
//   tract doctor                  check the setup

import { cadenceWords, linksIn } from "./core/live.ts";
import { isFirstPost } from "./core/firstpost.ts";
import { tagUrl } from "./core/ref.ts";
import { execFile, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, realpathSync, statSync, symlinkSync, unlinkSync, writeFileSync, type Stats } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createGtm, type Gtm } from "./app.ts";
import { peopleGroups, setPeopleGroup } from "./mcp/scope.ts";
import { shootWithPlaywright, type Shoot } from "./signal/shots.ts";
import { createAgentRunner } from "./canvas/runner.ts";
import { startMcp } from "./mcp/server.ts";
import { startServer } from "./server/http.ts";
import { appUrl, boardLink, ensureApp, nodeLauncher, serverLog } from "./server/launch.ts";
import { digestInstalled, digestLog, digestSummary, installDigest, jobsLine, lastDigest, logDigest, notify, uninstallDigest } from "./digest.ts";
import { defaultSqlitePath, defaultStorePath } from "./shared/store.ts";
import { connectStore, hostInfo, importReportOf, sqliteChangedAfter } from "./shared/storehost.ts";
import { exportSqlite } from "./shared/import.ts";
import { eventBus } from "./shared/events.ts";
import { createProductTruth } from "./truth/index.ts";
import { createPrices } from "./signal/prices.ts";
import { quoted } from "./core/claimtext.ts";
import { checkOffer, factState, FIX_IN_APP } from "./truth/check.ts";
import { localDay, shortDay, sinceLine } from "./core/dates.ts";
import { BADGE_FILE, PAGE_FILE, proofBadge, proofLine, proofPage } from "./core/proof.ts";
import { mergeFiles, otherName } from "./truth/merge.ts";
import { checkStartable, expandHome, installHook, installMergeDriver, MARKETING_NOTES, marketingNotes, startRepo } from "./truth/start.ts";
import type { WebProof } from "./truth/anchors.ts";
import { pageExcerpt, readPageNow } from "./signal/previews.ts";
import { channelRecord, INDEX_VERSION, resolveChannels, type ChannelRecord } from "./core/distribution.ts";
import { OUTCOME_KINDS, kindWords, moneyWords, totalsLine, type OutcomeKind } from "./core/outcomes.ts";
import { pullNow, runJobsOnce, startCodeSchedule, startResultsSchedule } from "./canvas/schedule.ts";
import { proveLine } from "./canvas/proving.ts";
import { likelySame } from "./core/subjects.ts";
import { countsOf, peopleLine, RELATIONSHIP_STAGES } from "./core/relationships.ts";
import { SUBJECT_KIND_WORDS, SUBJECT_KINDS } from "./core/types.ts";
import { sessionBrief } from "./core/think.ts";
import { confirmAtKeyboard, NotAtKeyboard } from "./shared/keyboard.ts";

const [cmd = "open", ...args] = process.argv.slice(2);
const cwd = process.cwd();
const out = (s: string) => process.stdout.write(`${s}\n`);
const fail = (s: string): never => {
  process.stderr.write(`tract: ${s}\n`);
  process.exit(1);
};
// Run a step whose errors are meant for the person: print the reason and stop.
const attempt = async <T>(f: () => T | Promise<T>): Promise<T> => {
  try {
    return await f();
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
};

// A yes only a person at the keyboard gives (src/shared/keyboard.ts): shows what it covers, asks for
// the word, and stops with one sentence when there's no terminal or the word wasn't typed.
const atKeyboard = async (what: string[], word = "yes"): Promise<void> => {
  try {
    if (!(await confirmAtKeyboard(what, word))) fail("Nothing changed.");
  } catch (e) {
    if (e instanceof NotAtKeyboard) fail(e.message);
    throw e;
  }
};
// The most a day's budget can be, here as in the app.
const BUDGET_MAX = 10_000;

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
// The local agent for a command that runs one (null without Claude Code).
const localRunner = (g: Gtm) => createAgentRunner(g.requests, g.connectors, { dir: defaultStorePath(), sqlite: defaultSqlitePath() }, { bin: process.env.TRACT_CLAUDE ?? "claude", ...(process.env.TRACT_BUDGET ? { budgetUsd: Number(process.env.TRACT_BUDGET) } : {}) });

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

// The local agent with the portfolio's daily budget, as the app's server runs it (null without Claude Code).
const budgetedRunner = (g: Gtm) => createAgentRunner(g.requests, g.connectors, { dir: defaultStorePath(), sqlite: defaultSqlitePath() }, { bin: process.env.TRACT_CLAUDE ?? "claude", budget: g.budget, ...(process.env.TRACT_BUDGET ? { budgetUsd: Number(process.env.TRACT_BUDGET) } : {}) });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A .tract file from what the repo says about itself, registered: `tract init`, and `tract start` without an agent.
const initHere = async (g: Gtm, o: { slug?: string; name?: string } = {}): Promise<string> => {
  const { slug, name, file, hook, says } = await attempt(() => startRepo(cwd, o));
  await attempt(() => g.truth.register(cwd));
  out(`✓ Wrote ${file} for ${name}${says?.from.name && !o.name ? ` (the name as ${says.from.name} writes it)` : ""}.`);
  if (says?.promise) out(`  Draft promise, from ${says.from.promise}: “${says.promise}” Yours to change on the board.`);
  else out("  Write its promise, who pays and the bet on the board.");
  // A blank start has no facts yet: the hook is in place, but there's nothing for it to check.
  if (hook) out("  tract check now runs before every commit. It has nothing to check until the file has facts.");
  out(`  Also wrote .ignore (keeps ${basename(file)} out of coding agents' searches)${hook ? " and .gitattributes (two branches merge it by card)" : ""}.`);
  return slug;
};

// The end of a start (docs/explorations/go-wide.md, 1 and 2): whether the product can count, then five
// first posts for the channel most likely to bring the first visit, each with its tagged link. The board
// opens on the same five. Never the bet form first: the bet is written from the first result.
const firstPost = async (g: Gtm, product: string): Promise<void> => {
  await g.firstRuns.due(product);
  await g.firstRuns.ensure(product).catch(() => false);
  const seed = await g.firstRuns.get(product);
  const check = await g.count.run(product).catch(() => null);
  if (check) out(`${check.level === "pass" ? "✓" : "!"} ${check.line}${check.fix ? " The fix waits on the board as a pull request for you to start." : ""}`);
  if (!seed) return;
  const copy = (await g.assets.list(product)).filter((a) => isFirstPost(a.id));
  if (!copy.length) return;
  out(`\nFive first posts for ${seed.channel.label} (${seed.channel.why.charAt(0).toLowerCase()}${seed.channel.why.slice(1)}). Drafts: change any of them on the board.`);
  copy.forEach((a, i) => {
    const tagged = linksIn(a.body).reduce((t, u) => t.replace(u, tagUrl(u, a.id)), a.body);
    out(`  ${i + 1}. ${tagged.replace(/\s*\n+\s*/g, " ")}`);
  });
  if (!seed.site) out("  No site address found in the repo yet: add your link to a post, and it carries its ref.");
  out(`Post one yourself, then press It's live on the board. Results are read ${cadenceWords("minutes")}, so the first visit shows the same day.`);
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

// Every command, for the help an unknown one prints (aliases left out).
const COMMANDS = ["setup", "start", "init", "open", "status", "check", "hooks", "merge", "proof", "facts", "change", "changes", "context", "mcp", "connect", "watch", "ci", "channels", "outcomes", "results", "people", "share", "budget", "subjects", "store", "digest", "doctor", "register", "window"];

switch (cmd) {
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
    out(`Open the board: tract (or ${boardLink(slug)} while Tract runs). For Claude's draft of the facts and the first board, use tract start in a repo without a .tract file.`);
    break;
  }
  case "start": {
    // One command to a first board: Claude reads the code, writes the .tract file (name, promise, who
    // it's for, facts tied to the code, the first board), proves the facts, and the board opens.
    const open = !args.includes("--no-open");
    const g = await gtm();
    const show = async (product: string) => {
      // Without opening, Tract may not be running: a link to it would lead nowhere. Say how to open it.
      if (!open) {
        out("\nOpen the board: run `tract` here.");
        return;
      }
      const link = boardLink(product);
      out(`\nThe board: ${link}`);
      await attempt(() => ensureApp());
      openWindow(link);
    };
    if (hasTract(cwd)) {
      const o = await attempt(() => g.truth.register(cwd));
      out(`${o.name} already has a .tract file.`);
      await show(o.product);
      break;
    }
    await attempt(() => checkStartable(cwd));
    const runner = budgetedRunner(g);
    if (!runner) {
      const slug = await initHere(g);
      out("For Claude's draft of the facts and the first board: install Claude Code (claude.com/claude-code), run tract setup, then in this repo ask Claude Code to draft them with the tract MCP.");
      await firstPost(g, slug);
      await show(slug);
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
      const slug = await initHere(g);
      await firstPost(g, slug);
      await show(slug);
      process.exitCode = 1;
      break;
    }
    out(`✓ Drafted in ${secs < 90 ? `${secs}s` : `${Math.round(secs / 60)} min`}: ${end?.step ?? "Ready"}`);
    if (process.env.TRACT_PROVE !== "off") {
      out("… Looking in the code for proof of each fact");
      const r = await g.proveFacts(product, runner).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }) as const);
      out("checked" in r ? `${r.error ? "!" : "✓"} ${proveLine(r)}` : `! Couldn't prove the facts: ${r.error}`);
    }
    out("Every fact waits on your check; nothing goes out without your yes.");
    await firstPost(g, product);
    await show(product);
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
    const s = digestSummary((await g.home()).decisions);
    const how = s && !args.includes("--quiet") ? notify(s) : null;
    out(s ? s.text : "Nothing waits on you.");
    if (jobs) out(`Jobs: ${jobs}.`);
    logDigest([s ? s.text : "Nothing waits.", jobs && `· ${jobs}`, how && how !== "terminal-notifier" && how !== "osascript" ? `· not notified: ${how}` : ""].filter(Boolean).join(" "));
    break;
  }
  case "open":
  case "app": {
    const g = await gtm({ shoot: process.env.TRACT_PAGE_PICTURES === "off" ? null : shootWithPlaywright() });
    // A .tract file here that won't read (empty, broken) is said in one line; Tract still opens.
    if (hasTract(cwd))
      await Promise.resolve(g.truth.register(cwd)).catch((e: unknown) => {
        out(`! ${e instanceof Error ? e.message : String(e)}`);
      });
    // Only this server runs agents, so anything still marked running lost its agent when it last stopped.
    await g.requests.recover();
    await g.changes.recover();
    // TRACT_CLAUDE names the Claude Code binary (a path, or a name that does not exist to run without an agent).
    const runner = createAgentRunner(g.requests, g.connectors, { dir: defaultStorePath(), sqlite: defaultSqlitePath() }, { bin: process.env.TRACT_CLAUDE ?? "claude", budget: g.budget });
    const url = await startServer(g, Number(process.env.TRACT_PORT ?? process.env.GTM_PORT ?? 4317), runner);
    out(`Tract is running at ${url}  (data: ${g.store.where})`);
    // Keep the portfolio's rows worked out (src/home.ts): now, and again through the day, so the home
    // opens at once, even on the first look of a new day.
    const warm = () => void g.home().catch(() => undefined);
    warm();
    setInterval(warm, 15 * 60_000).unref();
    const host = await hostInfo();
    if (host?.imported && host.imported.at >= host.started) out(`Moved your data from ${host.imported.from} into Postgres. That file is untouched: it's your backup.`);
    out(runner ? "Claude Code answers requests from the board." : "Claude Code not found: requests wait for an agent connected with `tract mcp`.");
    // While it runs, results come back once a day for products with a granted tool (TRACT_PULLS=off stops it).
    if (runner && process.env.TRACT_PULLS !== "off")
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
    const { products: rows, decisions } = await g.home();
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
    // A check never registers the repo or writes the store (only --adopt, a person's yes, does). It
    // reads the store for what Stripe last said and for the yeses that explain the file's approvals.
    const store = await connectStore();
    // A fact on a Stripe price is checked against what the person's Stripe last returned, from the store.
    const prices = createPrices(store);
    const truth = createProductTruth(store, eventBus(store), { stripe: (p, price) => prices.read(p, price) });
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
    // Approvals and fact locks in the file that nobody said yes to here (src/truth/yeses.ts).
    if (args.includes("--adopt")) {
      const open = (await attempt(() => truth.unexplained(repo))) ?? [];
      if (!open.length) {
        out("Every approval and confirmed fact in the file was said yes to here.");
        break;
      }
      await atKeyboard(["These are marked yes in the .tract file, but nobody said yes to them in Tract on this computer:", ...open.map((u) => `  ${u.yes.kind === "approve" ? "approved copy" : "confirmed fact"}: ${quoted(u.yes.label)}`), "Adopt them only if you made them yourself (by hand, or on another computer)."], "adopt");
      const took = await attempt(() => truth.adopt(repo, "terminal"));
      out(`Adopted ${took.length} as yours.`);
      break;
    }
    const o = await attempt(() => truth.inspect(repo, web));
    const forged = (await attempt(() => truth.unexplained(repo))) ?? [];
    const found = [...checkOffer(o), ...forged.map((u) => ({ level: "fail" as const, what: u.says }))];
    const unchecked = o.claims.filter((c) => c.unchecked && c.anchor?.kind === "url");
    if (unchecked.length)
      out(web ? `! ${unchecked.length} fact${unchecked.length === 1 ? "" : "s"} on a page couldn't be checked, so ${unchecked.length === 1 ? "it keeps its" : "they keep their"} last status: ${unchecked.map((c) => `${quoted(c.text)} (${c.unchecked})`).join("; ")}.` : `Skipped ${unchecked.length} fact${unchecked.length === 1 ? "" : "s"} proven by a web page. Run tract check --web to read ${unchecked.length === 1 ? "it" : "them"}.`);
    const priced = o.claims.filter((c) => c.unchecked && c.anchor?.kind === "stripe");
    if (priced.length) out(`! ${priced.length} fact${priced.length === 1 ? "" : "s"} on a Stripe price couldn't be checked, so ${priced.length === 1 ? "it keeps its" : "they keep their"} last status: ${priced.map((c) => `${quoted(c.text)} (${c.unchecked})`).join("; ")}.`);
    const strict = args.includes("--strict");
    const gh = Boolean(process.env.GITHUB_ACTIONS);
    for (const f of found) out(gh ? `::${f.level === "fail" ? "error" : "warning"} title=tract::${f.what}` : `${f.level === "fail" ? "✗" : "!"} ${f.what}`);
    const failed = found.filter((f) => f.level === "fail" || strict).length;
    if (!found.length) out(`✓ ${o.name}: every fact still holds.`);
    const factFailed = found.some((f) => f.level === "fail");
    if (failed) fail(`${failed} problem${failed === 1 ? "" : "s"} in ${o.name}'s .tract file. ${factFailed ? FIX_IN_APP : "Open Tract to settle them."}`);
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
    const head = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd, encoding: "utf8" });
    const input = {
      name: offer.name,
      facts: offer.claims.filter((c) => c.kind === undefined || c.kind === "fact"),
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
    if (installMergeDriver(cwd) === "added") out("✓ Two branches that change the .tract file now merge by card (.gitattributes).");
    break;
  }
  case "merge": {
    // git runs this as `tract merge %O %A %B`: the merged file goes in %A, and it's always valid YAML.
    const name = args.indexOf("--name");
    const [base, ours, theirs] = args.filter((a, i) => !a.startsWith("--") && (name < 0 || i !== name + 1));
    if (!base || !ours || !theirs) fail("Usage: tract merge <base> <ours> <theirs> [--name branch]");
    const other = name >= 0 && args[name + 1] ? `\`${args[name + 1]}\`` : otherName();
    if (!mergeFiles(base as string, ours as string, theirs as string, other)) process.exit(1);
    break;
  }
  case "facts":
  case "claims": {
    const g = await gtm();
    const product = hasTract(cwd) ? (await attempt(() => g.truth.register(cwd))).product : fail("Run this in a repo with a .tract file.");
    if (args[0] === "confirm") {
      const offer = await g.truth.offer(product);
      const all = args[1] === "--all";
      const ids = all ? offer.claims.filter((c) => c.status !== "verified" && c.anchor).map((c) => c.id) : args.slice(1);
      if (!ids.length) fail(all ? "Every fact with proof is confirmed already." : "Name a fact id, or --all.");
      // Confirming is a person's yes: they read what each one says and type it, at the keyboard.
      const line = (id: string): string => {
        const c = [...offer.claims, ...offer.held].find((x) => x.id === id);
        return c ? `  ${id}: ${quoted(c.text)}${c.currentExcerpt ? ` (proof now: ${c.currentExcerpt})` : ""}` : `  ${id}`;
      };
      await atKeyboard([`Confirm ${ids.length === 1 ? "this fact" : `these ${ids.length} facts`} in ${product}, as checked by you:`, ...ids.map(line)], "confirm");
      for (const id of ids) {
        try {
          await g.confirmClaim(product, id, "terminal");
          out(`confirmed ${id}`);
        } catch (e) {
          out(`  ${id}: ${e instanceof Error ? e.message : e}`);
        }
      }
      break;
    }
    if (args[0] === "prove") {
      const runner = localRunner(g);
      if (!runner) fail("Proving facts needs Claude Code on this computer.");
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
    for (const c of (await g.truth.offer(product)).claims) {
      out(`${factState(c).padEnd(26)} ${quoted(c.text)}`);
      out(`${"".padEnd(27)}${c.id} · ${c.anchor?.raw ?? "no proof"} · ${sinceLine(c)}${c.versions ? ` · ${c.versions + 1} versions` : ""}`);
      if (c.status === "stale") out(`${"".padEnd(27)}was: ${c.confirmedExcerpt}\n${"".padEnd(27)}now: ${c.currentExcerpt}`);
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
      const label = (id: string | undefined) => board.nodes.find((x) => x.id === id)?.label || id || null;
      out(
        sessionBrief({
          name: offer.name,
          promise: offer.primaryPromise,
          buyer: offer.audiences.find((a) => a.id === "default")?.who ?? offer.audiences[0]?.who ?? "",
          bet: offer.bet ? { says: offer.bet.says, pass: offer.bet.test?.pass || null, by: offer.bet.test?.by || null, n: row?.uncounted ? null : n } : null,
          notes: board.nodes.filter((x) => x.kind === "note").map((x) => ({ label: x.label, by: x.by === "claude" ? "claude" : "you", on: x.on ? label(x.on) : null, act: x.act ?? null })),
          openings: await g.openings(product),
        }),
      );
    } catch {
      // A brief is a nicety: a session starts without one.
    }
    process.exit(0);
    break;
  }
  case "mcp": {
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
      const runner = localRunner(g);
      if (runner) {
        const r = await g.proveFacts(o.product, runner);
        if (r.checked) out(`${r.error ? "!" : "✓"} Facts: ${proveLine(r)}`);
      }
    }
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
      const runner = localRunner(g);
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
      const [ref, kind, value] = plain;
      if (!ref || !kind) fail(`Say the copy's ref and what came back: tract outcomes add launch-post signup [count]. Kinds: ${OUTCOME_KINDS.join(", ")}.`);
      // A result counts toward the bet, so a person adds it, at the keyboard.
      await atKeyboard([`Record ${value ?? 1} ${kind}${flag("currency") ? ` ${flag("currency")}` : ""} for ${ref} in ${P}, seen by ${flag("source") ?? "you"}.`]);
      const r = await attempt(() =>
        g.recordOutcome({ product: P, ref: ref as string, kind: kind as OutcomeKind, value: value === undefined ? 1 : Number(value), currency: flag("currency") ?? null, observedAt: flag("on") ?? localDay(), source: flag("source") ?? "you", sourceRef: flag("source-ref") ?? null, key: flag("key") ?? null, event: flag("event") ?? null, createdBy: "you" }),
      );
      if (r.duplicate) out(`Already recorded (${r.outcome.source} ${r.outcome.sourceRef}).`);
      else out(`Recorded ${r.outcome.currency ? moneyWords(r.outcome.currency, r.outcome.value) : kindWords(r.outcome.kind, r.outcome.value)} for ${r.outcome.ref}${r.outcome.asset ? "" : ` (no copy is called "${r.outcome.ref}" yet)`}.`);
      break;
    }
    if (sub === "pull") {
      const runner = createAgentRunner(g.requests, g.connectors, { dir: defaultStorePath(), sqlite: defaultSqlitePath() }, { bin: process.env.TRACT_CLAUDE ?? "claude", budget: g.budget, ...(process.env.TRACT_BUDGET ? { budgetUsd: Number(process.env.TRACT_BUDGET) } : {}) });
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
  case "people": {
    const g = await gtm();
    if (hasTract(cwd)) await attempt(() => g.truth.register(cwd));
    const known = await g.truth.list();
    const product = args.find((a) => !a.startsWith("--")) ?? known.find((p) => p.dir === cwd)?.id;
    if (!product) fail(`Run this in a product's repo, or name one: ${known.map((p) => p.id).join(", ") || "none yet"}.`);
    const P = product as string;
    await attempt(() => g.truth.repoOf(P));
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
    for (const stage of RELATIONSHIP_STAGES) {
      const here = rels.filter((r) => r.stage === stage);
      if (!here.length) continue;
      out(`\n${stage[0]?.toUpperCase()}${stage.slice(1)} (${here.length})`);
      for (const r of here) {
        const who = `${r.entity.name}${r.entity.email ? ` <${r.entity.email}>` : ""}`;
        const latest = r.steps.at(-1);
        out(`  ${who.slice(0, 44).padEnd(46)} ${shortDay(r.last)}${r.quiet ? " · quiet" : ""}  ${latest?.what ?? ""}`);
      }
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
      if (v > BUDGET_MAX) fail(`A day's budget is at most $${BUDGET_MAX.toLocaleString("en-US")}.`);
      // Lowering it is always fine; raising it lets agents spend more, so it's a person's yes.
      const was = (await g.budget.today()).daily;
      if (v > was) await atKeyboard([`Raise the daily budget for agent work from $${was.toFixed(2)} to $${v.toFixed(2)}, across every product.`]);
      await g.budget.setDaily(v);
    }
    const t = await g.budget.today();
    out(`$${t.spent.toFixed(2)} of $${t.daily.toFixed(2)} spent today on agent work across every product.`);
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
      out(`${P} has no subjects yet. Audience, competitor and partner cards on the board become subjects.`);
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
  case "doctor": {
    const g = await gtm();
    out(`Data: ${g.store.where} (Postgres)${existsSync(defaultSqlitePath()) ? `; the SQLite file it came from is kept at ${defaultSqlitePath()}` : ""}`);
    for (const p of await g.truth.list()) {
      try {
        const o = await g.truth.offer(p.id);
        const bad = o.claims.filter((c) => c.status !== "verified").length;
        out(`  ${p.id}  ${bad ? bad === 1 ? "1 fact needs a look" : `${bad} facts need a look` : "facts ok"}  ${p.dir}`);
      } catch (e) {
        out(`  ${p.id}  ${e instanceof Error ? e.message : e}`);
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
  default:
    fail(`Unknown command "${cmd}". The commands: ${COMMANDS.join(", ")}.`);
}
