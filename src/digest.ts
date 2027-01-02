// The morning digest: what brings the person back. Once a day (a LaunchAgent, 08:30 local) Tract
// runs the jobs its server runs while open (src/canvas/schedule.ts runJobsOnce), reads what waits
// on the person across every product in the home's order (core/decide.ts), and posts one macOS
// notification that opens the board on the first of them. Quiet when nothing waits. Every run
// leaves one line in ~/.local/state/tract/digest.log, which `tract doctor` reads.

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Decision } from "./core/decide.ts";
import { pathsLine, type PathsRead } from "./core/paths.ts";
import type { MorningCheck, Seen } from "./core/morning.ts";
import type { JobsReport } from "./canvas/schedule.ts";
import { appUrl, boardLink, nodeLauncher, stateDir, trimLog } from "./server/launch.ts";
import { loadAgent, passedOn, plistPath, plistXml, unloadAgent } from "./server/launchd.ts";

export const DIGEST_LABEL = "com.tract.digest";
export const DIGEST_AT = { hour: 8, minute: 30 };

export const digestLog = (): string => join(stateDir(), "digest.log");
export const digestPlist = (): string => plistPath(DIGEST_LABEL);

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
export const digestSummary = (decisions: Decision[], check: MorningCheck | null = null, paths: string | null = null): DigestSummary | null => {
  const first = decisions[0];
  if (!first && !check && !paths) return null;
  const n = decisions.length;
  const waits = first ? `${n} ${n === 1 ? "thing waits" : "things wait"} on you · ${first.product ? `${first.name}: ${midSentence(first.title)}` : first.title}` : "Nothing waits on you.";
  const lines = [check?.line, waits, paths].filter((x): x is string => !!x);
  // It opens where the news is: the branch that heard back, else the first thing that waits.
  const product = check?.product ?? first?.product ?? null;
  return { title: "Tract", message: lines.join("\n"), text: `Tract: ${lines.join(" ")}`, url: product ? boardLink(product) : appUrl() };
};

// The day of the week the digest carries the week's desire path (src/core/paths.ts): Monday.
export const PATHS_DAY = 1;
// Once a week, one line naming the desire path agents walked most over the last seven days; null on
// other days or when there's none to name.
export const weeklyPaths = (read: PathsRead, now = new Date()): string | null => (now.getDay() === PATHS_DAY ? pathsLine(read) : null);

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
  const waits = r.results.some((t) => t.did === "over_budget") || r.lists.some((t) => t.did === "over_budget");
  const failed = r.results.filter((t) => t.result && !t.result.ok).length + r.code.filter((t) => t.proved?.error).length;
  return [pulled && `pulled results for ${pulled}`, merged && `${merged} merged`, proved && `checked facts for ${proved}`, filled && `filled ${filled} ${filled === 1 ? "list" : "lists"}`, failed && `${failed} failed (see the app's Activity)`, waits && "the day's budget is spent"].filter(Boolean).join(", ");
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

// `tract digest` each day at 08:30 local.
export const digestPlistXml = (o: { bin: string; node: string; env?: Record<string, string | undefined>; at?: { hour: number; minute: number } }): string => {
  const at = o.at ?? DIGEST_AT;
  return plistXml({
    label: DIGEST_LABEL,
    script: nodeLauncher(o.bin, ["digest"], o.node),
    when: `  <key>StartCalendarInterval</key>\n  <dict><key>Hour</key><integer>${at.hour}</integer><key>Minute</key><integer>${at.minute}</integer></dict>\n  <key>RunAtLoad</key><false/>`,
    as: "Background",
    log: join(stateDir(), "launchd.log"),
    env: passedOn(o.env ?? {}),
  });
};

// Left behind by `tract digest --off`, so `tract start` in the next repo doesn't turn it back on.
const offMark = (): string => join(stateDir(), "digest.off");
export const digestTurnedOff = (): boolean => existsSync(offMark());

export const installDigest = (o: { bin: string; node: string }): { path: string; loaded: boolean | null } => {
  if (existsSync(offMark())) unlinkSync(offMark());
  return loadAgent(digestPlist(), digestPlistXml({ ...o, env: process.env }));
};

export const uninstallDigest = (): boolean => {
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(offMark(), `${new Date().toISOString()} turned off with tract digest --off\n`);
  return unloadAgent(digestPlist());
};

export const digestInstalled = (): boolean => existsSync(digestPlist());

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
    return `✓ Morning digest on: at 8:30 each day, what waits on you across your products${d.loaded === null ? ` (written to ${d.path}, not loaded: this HOME isn't your own)` : ""}. tract digest --off turns it off.`;
  } catch (e) {
    return `! Couldn't turn on the morning digest: ${e instanceof Error ? e.message : String(e)}. tract digest --on tries again.`;
  }
};
