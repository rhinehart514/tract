// What macOS starts for the person: writing a LaunchAgent, and telling launchd about it. The morning
// digest (src/digest.ts) and staying on (src/always.ts) are the two there are.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";

const xml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// What a launchd run needs to reach the same Tract the person set up: the store and state folders,
// when they were moved (tests, a second install), and which agents answer. Never a secret: the file is plain.
const PASSED = ["TRACT_STORE", "TRACT_DB", "TRACT_YOU", "TRACT_FOLDER", "TRACT_AGENT", "TRACT_CLAUDE", "TRACT_CODEX", "TRACT_PORT", "XDG_DATA_HOME", "XDG_STATE_HOME"];
export const passedOn = (env: Record<string, string | undefined>): [string, string][] => Object.entries(env).filter((e): e is [string, string] => PASSED.includes(e[0]) && Boolean(e[1]));

export const plistPath = (label: string): string => join(homedir(), "Library", "LaunchAgents", `${label}.plist`);

// `script` runs in a login shell, which finds node when it runs (nodeLauncher), so an upgrade doesn't
// silently stop it. `when` is the plist's own keys for when it runs. `as`: how much of the Mac it gets.
// macOS gives a Background job what's left over, which on a busy Mac is next to nothing (a screen took 35
// seconds that takes one), so that's only for what nobody is waiting on.
export const plistXml = (o: { label: string; script: string; when: string; as: "Interactive" | "Background"; log: string; env: [string, string][] }): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(o.label)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-l</string>
    <string>-c</string>
    <string>${xml(o.script)}</string>
  </array>
${o.when}
  <key>ProcessType</key><string>${o.as}</string>
  <key>StandardOutPath</key><string>${xml(o.log)}</string>
  <key>StandardErrorPath</key><string>${xml(o.log)}</string>
${o.env.length ? `  <key>EnvironmentVariables</key>\n  <dict>\n${o.env.map(([k, v]) => `    <key>${xml(k)}</key><string>${xml(v)}</string>`).join("\n")}\n  </dict>\n` : ""}</dict>
</plist>
`;

// launchd is only told about the plist for the person's real home: a HOME pointed elsewhere (a test,
// a sandbox) writes the file and loads nothing. TRACT_LAUNCHCTL=off skips loading too.
const loadable = (): boolean => process.platform === "darwin" && process.env.TRACT_LAUNCHCTL !== "off" && homedir() === userInfo().homedir;
const domain = () => `gui/${userInfo().uid}`;

// `loaded`: launchd has it; false when loading failed; null when it wasn't asked (see loadable).
export const loadAgent = (path: string, plist: string): { path: string; loaded: boolean | null } => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, plist);
  if (!loadable()) return { path, loaded: null };
  spawnSync("launchctl", ["bootout", domain(), path], { stdio: "ignore" });
  const r = spawnSync("launchctl", ["bootstrap", domain(), path], { stdio: "ignore" });
  return { path, loaded: r.status === 0 };
};
export const unloadAgent = (path: string): boolean => {
  if (!existsSync(path)) return false;
  if (loadable()) spawnSync("launchctl", ["bootout", domain(), path], { stdio: "ignore" });
  unlinkSync(path);
  return true;
};
