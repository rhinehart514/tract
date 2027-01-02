// Keeping Tract on when its window is closed (`tract on`): the computer starts it at sign-in, and starts
// it again if it stops, so loops, goals and agents carry on. What an agent was in the middle of goes back
// in the queue when Tract stops, and is taken up again when it starts (canvas/requests.ts, recover).
// A computer that's asleep or off still stops everything: `tract on` says so.

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { nodeLauncher, portFree, serverLog } from "./server/launch.ts";
import { loadAgent, passedOn, plistPath, plistXml, unloadAgent } from "./server/launchd.ts";

export const ALWAYS_LABEL = "com.tract.on";
const UNIT = "tract.service";
export const unitPath = (): string => join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "systemd", "user", UNIT);
const place = (): string => (process.platform === "darwin" ? plistPath(ALWAYS_LABEL) : unitPath());

type At = { bin: string; node: string; env?: Record<string, string | undefined> };
// Where the person's own programs are, since what a login shell finds can be less than their terminal does.
const envOf = (o: At): [string, string][] => [...passedOn(o.env ?? {}), ...(o.env?.PATH ? [["PATH", o.env.PATH] as [string, string]] : [])];

export const alwaysPlist = (o: At): string =>
  plistXml({
    label: ALWAYS_LABEL,
    script: nodeLauncher(o.bin, ["open", "--no-open", "--stay"], o.node),
    when: "  <key>RunAtLoad</key><true/>\n  <key>KeepAlive</key><true/>\n  <key>ThrottleInterval</key><integer>10</integer>",
    // Somebody is looking at what it draws.
    as: "Interactive",
    log: serverLog(),
    env: envOf(o),
  });
// One turned on before that was known was started as background work. Its file is put right here; macOS
// reads it again at the next sign-in, or at once with `tract on`.
export const freshen = (path = plistPath(ALWAYS_LABEL)): boolean => {
  if (process.platform !== "darwin" || !existsSync(path)) return false;
  const had = readFileSync(path, "utf8");
  const now = had.replace(/(<key>ProcessType<\/key>\s*<string>)Background(<\/string>)/, "$1Interactive$2");
  if (now === had) return false;
  writeFileSync(path, now);
  return true;
};

const quoted = (s: string): string => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/%/g, "%%").replace(/\$/g, "$$$$")}"`;
export const alwaysUnit = (o: At): string => `[Unit]
Description=Tract
After=network-online.target

[Service]
ExecStart=${[o.node, o.bin, "open", "--no-open", "--stay"].map(quoted).join(" ")}
Restart=always
RestartSec=10
${envOf(o).map(([k, v]) => `Environment=${quoted(`${k}=${v}`).replace(/\$\$/g, "$")}\n`).join("")}
[Install]
WantedBy=default.target
`;

export const alwaysOn = (): boolean => existsSync(place());

const systemctl = (...words: string[]): boolean => process.env.TRACT_LAUNCHCTL !== "off" && spawnSync("systemctl", ["--user", ...words], { stdio: "ignore" }).status === 0;

export const turnOn = (o: At): { path: string; loaded: boolean | null; lines: string[] } => {
  mkdirSync(dirname(serverLog()), { recursive: true });
  const at = { ...o, env: o.env ?? process.env };
  if (process.platform === "darwin")
    return {
      ...loadAgent(place(), alwaysPlist(at)),
      lines: ["It starts when you sign in, and again if it ever stops. While an agent is working, the Mac won't doze off by itself.", "Closing the lid or shutting down still stops it; it carries on from there when the Mac is back."],
    };
  const path = place();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, alwaysUnit(at));
  const lines = [`It starts with your session. To have it start with the computer, before anyone signs in: sudo loginctl enable-linger ${userInfo().username}`];
  if (process.env.TRACT_LAUNCHCTL === "off") return { path, loaded: null, lines };
  return { path, loaded: systemctl("daemon-reload") && systemctl("enable", "--now", UNIT), lines };
};

export const turnOff = (): boolean => {
  if (process.platform === "darwin") return unloadAgent(place());
  if (!alwaysOn()) return false;
  systemctl("disable", "--now", UNIT);
  unlinkSync(place());
  systemctl("daemon-reload");
  return true;
};

// Started to stay while something has the port (another Tract, or another program): this one waits its turn
// and touches nothing, so there's always one and never two.
export const waitTurn = async (port: number, everyMs = 5000): Promise<void> => {
  while (!(await portFree(port))) await new Promise((r) => setTimeout(r, everyMs));
};

// The Mac kept from dozing off while `working` says an agent is at it, and no longer. `caffeinate -w` ends
// with this process, so nothing is left holding it awake.
export const keepAwake = (working: () => Promise<boolean>, o: { everyMs?: number; hold?: () => Pick<ChildProcess, "kill"> } = {}): { look: () => Promise<void>; stop: () => void } => {
  const hold = o.hold ?? (() => spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" }).on("error", () => undefined));
  let held: Pick<ChildProcess, "kill"> | null = null;
  const drop = () => {
    held?.kill();
    held = null;
  };
  const look = async () => {
    const on = await working().catch(() => false);
    if (on) held ??= hold();
    else drop();
  };
  const timer = setInterval(() => { look().catch(() => undefined); }, o.everyMs ?? 30_000);
  timer.unref();
  return { look, stop: () => (clearInterval(timer), drop()) };
};
