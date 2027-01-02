import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { startScript, writeMacApp } from "../src/macapp.ts";

const mac = process.platform === "darwin";
const swift = mac && spawnSync("swiftc", ["--version"]).status === 0;
const dir = mkdtempSync(join(tmpdir(), "tract-macapp-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(!swift)("the app itself", () => {
  it("compiles, is signed for this Mac, starts Tract without a second window, and replaces the one before it", () => {
    const at = join(dir, "apps");
    const app = join(at, "Tract.app");
    const o = { app, bin: "/opt/tract/bin/tract.mjs", node: "/usr/local/bin/node", version: "1.2.3" };
    expect(writeMacApp(o)).toEqual({ kind: "window" });
    expect(writeMacApp({ ...o, version: "1.2.4" })).toEqual({ kind: "window" });
    expect(readdirSync(at)).toEqual(["Tract.app"]);
    expect(spawnSync("codesign", ["--verify", "--strict", app]).status).toBe(0);
    const plist = JSON.parse(spawnSync("plutil", ["-convert", "json", "-o", "-", join(app, "Contents", "Info.plist")], { encoding: "utf8" }).stdout) as Record<string, unknown>;
    expect(plist).toMatchObject({ CFBundleShortVersionString: "1.2.4", CFBundleExecutable: "Tract", TractPort: "4317", CFBundleURLTypes: [{ CFBundleURLSchemes: ["tract"] }] });
    expect(existsSync(join(app, "Contents", "MacOS", "Tract"))).toBe(true);
    expect(readFileSync(join(app, "Contents", "Resources", "own"), "utf8")).toContain("'/opt/tract/bin/tract.mjs' 'window' '--no-open'");
  }, 240_000);
});

// Runs the start script in a home of its own, where launchctl only writes down what it was asked.
describe.skipIf(!mac)("what the app runs when nothing answers", () => {
  const run = (o: { port?: number; kept: boolean; keptAt?: number }) => {
    const at = mkdtempSync(join(dir, "start-"));
    const [home, bin, log] = [join(at, "home"), join(at, "bin"), join(at, "log")];
    mkdirSync(join(home, "Library", "LaunchAgents"), { recursive: true });
    mkdirSync(bin);
    if (o.kept) writeFileSync(join(home, "Library", "LaunchAgents", "com.tract.on.plist"), `<?xml version="1.0"?><plist version="1.0"><dict>${o.keptAt ? `<key>EnvironmentVariables</key><dict><key>TRACT_PORT</key><string>${o.keptAt}</string></dict>` : ""}</dict></plist>`);
    // What a person's terminal settings say never moves it from where the window is looking.
    writeFileSync(join(home, ".zshenv"), "export TRACT_PORT=9\n");
    // The loop that waits is cut short: nothing ever answers here.
    writeFileSync(join(at, "start"), startScript().replace("{1..120}", "{1..1}").replace("up() { /usr/bin/curl", `launchctl() { echo "$1" >>'${log}' }\nup() { ${o.port ? "/usr/bin/curl" : "false; return 1; /usr/bin/curl"}`));
    writeFileSync(join(at, "own"), `echo "own $TRACT_PORT" >>'${log}'\nexit 0\n`);
    chmodSync(join(at, "start"), 0o755);
    const r = spawnSync("/bin/zsh", [join(at, "start"), String(o.port ?? 4317)], { encoding: "utf8", env: { PATH: "/usr/bin:/bin", HOME: home, ZDOTDIR: home } });
    return { code: r.status, did: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [] };
  };
  it("brings up the one that's kept on, and never a second", () => {
    expect(run({ kept: true })).toEqual({ code: 1, did: ["print", "print", "kickstart"] });
    expect(run({ kept: true, keptAt: 1, port: 1 })).toEqual({ code: 1, did: ["print", "print", "kickstart"] });
  });
  it("starts its own when none is kept on, or for another address", () => {
    expect(run({ kept: false })).toEqual({ code: 0, did: ["own 4317"] });
    expect(run({ kept: true, port: 1 })).toEqual({ code: 0, did: ["own 1"] });
  });
  it("does nothing when it's already there", async () => {
    const s = createServer((_, res) => res.end("ok"));
    await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
    const { port } = s.address() as AddressInfo;
    // spawnSync would hold this server still, so the script's own check runs beside it.
    const { spawn } = await import("node:child_process");
    const at = join(dir, "there");
    writeFileSync(at, startScript());
    const code = await new Promise((r) => spawn("/bin/zsh", [at, String(port)], { env: { PATH: "/usr/bin:/bin", HOME: dir, ZDOTDIR: dir } }).on("close", r));
    s.close();
    expect(code).toBe(0);
  });
});
