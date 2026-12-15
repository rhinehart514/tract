// The morning digest: what brings the person back. Once a day (a LaunchAgent, 08:30 local) Tract
// runs the jobs its server runs while open (src/canvas/schedule.ts runJobsOnce), reads what waits
// on the person across every product in the home's order (core/decide.ts), and posts one macOS
// notification that opens the board on the first of them. Quiet when nothing waits. Every run
// leaves one line in ~/.local/state/tract/digest.log, which `tract doctor` reads.

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import type { Decision } from "./core/decide.ts";
import type { MorningCheck, Seen } from "./core/morning.ts";
import type { JobsReport } from "./canvas/schedule.ts";
import { appUrl, boardLink, nodeLauncher, stateDir, trimLog } from "./server/launch.ts";

export const DIGEST_LABEL = "com.tract.digest";
export const DIGEST_AT = { hour: 8, minute: 30 };

export const digestLog = (): string => join(stateDir(), "digest.log");
export const digestPlist = (): string => join(homedir(), "Library", "LaunchAgents", `${DIGEST_LABEL}.plist`);

export interface DigestSummary {
  title: string;
  message: string;
  // The whole line, as the log and the terminal show it.
  text: string;
  // Where the notification opens: the board of the first thing that waits.
  url: string;
}

// "Count weekly visitors" reads as "count weekly visitors" mid-sentence; "Stripe…" or "AI…" stays.
const midSentence = (s: string): string => (/^[A-Z][a-z]/.test(s) ? `${s[0]?.toLowerCase()}${s.slice(1)}` : s);

// The notification: first what came back overnight on each branch against its prediction (and a
// branch Tract would merge or kill), then how many things wait and the first of them, by product. One
// notification; null when nothing came back, no branch is out, and nothing waits.
export const digestSummary = (decisions: Decision[], check: MorningCheck | null = null): DigestSummary | null => {
  const first = decisions[0];
  if (!first && !check) return null;
  const n = decisions.length;
  const waits = first ? `${n} ${n === 1 ? "thing waits" : "things wait"} on you · ${first.product ? `${first.name}: ${midSentence(first.title)}` : first.title}` : "Nothing waits on you.";
  const lines = [check?.line, waits].filter((x): x is string => !!x);
  // It opens where the news is: the branch that heard back, else the first thing that waits.
  const product = check?.product ?? first?.product ?? null;
  return { title: "Tract", message: lines.join("\n"), text: `Tract: ${lines.join(" ")}`, url: product ? boardLink(product) : appUrl() };
};

// The digest's memory of each branch's counts at its last run, so "overnight" means since then.
const seenFile = (): string => join(stateDir(), "digest-seen.json");
export const readSeen = (): Seen | null => {
  try {
    const raw = JSON.parse(readFileSync(seenFile(), "utf8")) as unknown;
    return raw && typeof raw === "object" ? (raw as Seen) : null;
  } catch {
    return null;
  }
};
export const writeSeen = (seen: Seen): void => {
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(seenFile(), `${JSON.stringify(seen)}\n`);
};

// What the jobs did, in one short clause for the log ("" when they did nothing).
export const jobsLine = (r: JobsReport): string => {
  const pulled = r.results.filter((t) => t.did === "pulled").length;
  const merged = r.code.reduce((a, t) => a + t.merged.length, 0);
  const proved = r.code.filter((t) => t.proved && !t.proved.skipped).length;
  const filled = r.lists.filter((t) => t.did === "filled").length;
  const pipes = r.pipelines ?? [];
  const found = pipes.filter((t) => t.stage === "find" && t.did === "started").length;
  const drafted = pipes.filter((t) => t.stage === "draft" && t.did === "started").length;
  const waits = r.results.some((t) => t.did === "over_budget") || r.lists.some((t) => t.did === "over_budget") || pipes.some((t) => t.did === "over_budget");
  const failed = r.results.filter((t) => t.result && !t.result.ok).length + r.code.filter((t) => t.proved?.error).length;
  return [pulled && `pulled results for ${pulled}`, merged && `${merged} merged`, proved && `checked facts for ${proved}`, filled && `filled ${filled} ${filled === 1 ? "list" : "lists"}`, found && `found people on ${found} ${found === 1 ? "branch" : "branches"}`, drafted && `drafted first touches on ${drafted} ${drafted === 1 ? "branch" : "branches"}`, failed && `${failed} failed (see the app's Activity)`, waits && "the day's budget is spent"].filter(Boolean).join(", ");
};

// One line per run: when, what it said (or that nothing waits), and what the jobs did.
export const logDigest = (line: string, now = new Date()): void => {
  const log = digestLog();
  mkdirSync(dirname(log), { recursive: true });
  trimLog(log);
  appendFileSync(log, `${now.toISOString()} ${line.replace(/\s+/g, " ").trim()}\n`);
};

// The last line the digest wrote, split into when and what.
export const lastDigest = (): { at: string; said: string } | null => {
  const log = digestLog();
  if (!existsSync(log)) return null;
  const last = readFileSync(log, "utf8").trimEnd().split("\n").pop() ?? "";
  const m = /^(\S+) (.*)$/.exec(last);
  return m ? { at: m[1] ?? "", said: m[2] ?? "" } : null;
};

const has = (cmd: string): boolean => spawnSync("/bin/sh", ["-c", `command -v ${cmd}`], { stdio: "ignore" }).status === 0;

// One notification: terminal-notifier when it's installed (a click opens the board), else the one
// AppleScript can post. Returns how it went out, or why it didn't.
export const notify = (s: DigestSummary): string => {
  if (process.platform !== "darwin") return "not on a Mac";
  if (process.env.TRACT_NOTIFY === "off") return "notifications off (TRACT_NOTIFY)";
  if (has("terminal-notifier")) {
    const r = spawnSync("terminal-notifier", ["-title", s.title, "-message", s.message, "-open", s.url, "-group", DIGEST_LABEL], { stdio: "ignore" });
    if (r.status === 0) return "terminal-notifier";
  }
  const esc = (x: string) => x.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const r = spawnSync("osascript", ["-e", `display notification "${esc(s.message)}" with title "${esc(s.title)}"`], { stdio: "ignore" });
  return r.status === 0 ? "osascript" : "couldn't post it";
};

// ---- The LaunchAgent ----

const xml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// What a launchd run needs to reach the same Tract the person set up: the store and state folders,
// when they were moved (tests, a second install).
const PASSED = ["TRACT_STORE", "TRACT_DB", "TRACT_YOU", "TRACT_CLAUDE", "TRACT_PORT", "XDG_DATA_HOME", "XDG_STATE_HOME"];

// The LaunchAgent: `tract digest` each day at 08:30 local, through a login shell that finds node
// when it runs (nodeLauncher), so a Node upgrade doesn't silently stop it.
// `every`: seconds between runs instead of a time of day (the jobs' LaunchAgent).
export const digestPlistXml = (o: { bin: string; node: string; env?: Record<string, string | undefined>; at?: { hour: number; minute: number }; label?: string; args?: string[]; every?: number }): string => {
  const at = o.at ?? DIGEST_AT;
  const when = o.every
    ? `  <key>StartInterval</key><integer>${o.every}</integer>`
    : `  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>${at.hour}</integer><key>Minute</key><integer>${at.minute}</integer></dict>`;
  const env = Object.entries(o.env ?? {}).filter((e): e is [string, string] => PASSED.includes(e[0]) && Boolean(e[1]));
  const out = join(stateDir(), "launchd.log");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${o.label ?? DIGEST_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-l</string>
    <string>-c</string>
    <string>${xml(nodeLauncher(o.bin, o.args ?? ["digest"], o.node))}</string>
  </array>
${when}
  <key>RunAtLoad</key><false/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>${xml(out)}</string>
  <key>StandardErrorPath</key><string>${xml(out)}</string>
${env.length ? `  <key>EnvironmentVariables</key>\n  <dict>\n${env.map(([k, v]) => `    <key>${xml(k)}</key><string>${xml(v)}</string>`).join("\n")}\n  </dict>\n` : ""}</dict>
</plist>
`;
};

// launchd is only told about the plist for the person's real home: a HOME pointed elsewhere (a test,
// a sandbox) writes the file and loads nothing. TRACT_LAUNCHCTL=off skips loading too.
const loadable = (): boolean => process.platform === "darwin" && process.env.TRACT_LAUNCHCTL !== "off" && homedir() === userInfo().homedir;
const domain = () => `gui/${userInfo().uid}`;

// Left behind by `tract digest --off`, so `tract start` in the next repo doesn't turn it back on.
const offMark = (): string => join(stateDir(), "digest.off");
export const digestTurnedOff = (): boolean => existsSync(offMark());

// `loaded`: launchd has it; false when loading failed; null when it wasn't asked (see loadable).
export const installDigest = (o: { bin: string; node: string }): { path: string; loaded: boolean | null } => {
  const path = digestPlist();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, digestPlistXml({ ...o, env: process.env }));
  if (existsSync(offMark())) unlinkSync(offMark());
  if (!loadable()) return { path, loaded: null };
  spawnSync("launchctl", ["bootout", domain(), path], { stdio: "ignore" });
  const r = spawnSync("launchctl", ["bootstrap", domain(), path], { stdio: "ignore" });
  return { path, loaded: r.status === 0 };
};

export const uninstallDigest = (): boolean => {
  const path = digestPlist();
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(offMark(), `${new Date().toISOString()} turned off with tract digest --off\n`);
  if (!existsSync(path)) return false;
  if (loadable()) spawnSync("launchctl", ["bootout", domain(), path], { stdio: "ignore" });
  unlinkSync(path);
  return true;
};

export const digestInstalled = (): boolean => existsSync(digestPlist());

// ---- The jobs, every hour ----

// The digest tells the person once a day; the jobs run every hour, so a branch's pipeline (finding
// people, drafting first touches) and results by ref keep moving with the app closed. Each pass is
// held to the day's budget for agent work and the same leases as the app's server, and is quiet: no
// notification, one line in the jobs log.
export const JOBS_LABEL = "com.tract.jobs";
export const JOBS_EVERY_S = 3600;
export const jobsPlist = (): string => join(homedir(), "Library", "LaunchAgents", `${JOBS_LABEL}.plist`);
export const jobsLog = (): string => join(stateDir(), "jobs.log");
export const logJobs = (line: string, now = new Date()): void => {
  mkdirSync(stateDir(), { recursive: true });
  appendFileSync(jobsLog(), `${now.toISOString()} ${line}\n`);
  trimLog(jobsLog());
};
export const installJobs = (o: { bin: string; node: string }): { path: string; loaded: boolean | null } => {
  const path = jobsPlist();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, digestPlistXml({ ...o, env: process.env, label: JOBS_LABEL, args: ["jobs"], every: JOBS_EVERY_S }));
  if (!loadable()) return { path, loaded: null };
  spawnSync("launchctl", ["bootout", domain(), path], { stdio: "ignore" });
  const r = spawnSync("launchctl", ["bootstrap", domain(), path], { stdio: "ignore" });
  return { path, loaded: r.status === 0 };
};
export const uninstallJobs = (): boolean => {
  const path = jobsPlist();
  if (!existsSync(path)) return false;
  if (loadable()) spawnSync("launchctl", ["bootout", domain(), path], { stdio: "ignore" });
  unlinkSync(path);
  return true;
};
export const jobsInstalled = (): boolean => existsSync(jobsPlist());

// `tract start`: the digest comes on with the first board, so the person hears back tomorrow without
// another command. Nothing when it's on already or they turned it off; TRACT_LAUNCHCTL=off (tests,
// isolated runs) writes nothing, since the plist would land in the real ~/Library/LaunchAgents.
// One line to print, or null; it never throws, so start never fails on it.
export const digestAtStart = (o: { bin: string; node: string }, platform = process.platform): string | null => {
  if (platform !== "darwin" || digestInstalled() || digestTurnedOff()) return null;
  if (process.env.TRACT_LAUNCHCTL === "off") return "Morning digest: left off (TRACT_LAUNCHCTL=off). tract digest --on turns it on.";
  try {
    const d = installDigest(o);
    if (d.loaded === false) return `! Couldn't turn on the morning digest: launchd didn't take ${d.path}. tract digest --on tries again.`;
    // The loop comes on with it: each branch's pipeline runs every hour, with the app closed too (adr 0026).
    const j = jobsInstalled() ? null : installJobs(o);
    const jobs = j && j.loaded !== false ? " Each branch's pipeline runs every hour (tract jobs --off stops it)." : "";
    return `✓ Morning digest on: at 8:30 each day, what waits on you across your products${d.loaded === null ? ` (written to ${d.path}, not loaded: this HOME isn't your own)` : ""}.${jobs} tract digest --off turns it off.`;
  } catch (e) {
    return `! Couldn't turn on the morning digest: ${e instanceof Error ? e.message : String(e)}. tract digest --on tries again.`;
  }
};
