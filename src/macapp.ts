// Tract in Applications. With Swift (Xcode's command line tools) it's a real app with its own window
// (app/Tract.swift), compiled here on the person's Mac, so there's nothing to sign or download. Without
// Swift it's a small bundle that opens the same page in a browser window.

import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ALWAYS_LABEL } from "./always.ts";
import { appUrl, nodeLauncher } from "./server/launch.ts";

const SOURCE = fileURLToPath(new URL("../app/Tract.swift", import.meta.url));
const ICON = fileURLToPath(new URL("../app/Tract.icns", import.meta.url));

export type Made = { kind: "window" } | { kind: "launcher"; why: string };

const infoPlist = (version: string, kind: Made["kind"], port: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Tract</string>
<key>CFBundleDisplayName</key><string>Tract</string>
<key>CFBundleIdentifier</key><string>dev.tract.app</string>
<key>CFBundleExecutable</key><string>Tract</string>
<key>CFBundleIconFile</key><string>Tract</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${version}</string>
<key>TractPort</key><string>${port}</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.business</string>
<key>NSHighResolutionCapable</key><true/>
${["Desktop", "Documents", "Downloads"].map((f) => `<key>NS${f}FolderUsageDescription</key><string>Tract reads the projects you keep here.</string>`).join("\n")}
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>${
  kind === "window"
    ? `
<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>dev.tract.app</string><key>CFBundleURLSchemes</key><array><string>tract</string></array></dict></array>`
    : ""
}
</dict></plist>
`;

// What the app runs when nothing answers. Kept on (`tract on`), that one is brought up and waited for, so
// there are never two; else this copy is started, and goes on after the app is quit.
export const startScript = (): string => `#!/bin/zsh -l
# What the Tract app runs when nothing answers: the Tract that's kept on, or else one of its own.
# The address the window is looking at wins over anything the login shell sets.
export TRACT_PORT=\${1:-4317}
port=$TRACT_PORT
url=http://127.0.0.1:$port/
job=gui/$(id -u)/${ALWAYS_LABEL}
plist=$HOME/Library/LaunchAgents/${ALWAYS_LABEL}.plist
up() { /usr/bin/curl -sf -o /dev/null -m 3 $url }

up && exit 0
# The one kept on answers at the address it was turned on with, the usual one unless it was given another.
kept() { /usr/libexec/PlistBuddy -c "Print :EnvironmentVariables:TRACT_PORT" "$plist" 2>/dev/null }
if [ ! -f "$plist" ] || [ "$port" != "\${$(kept):-4317}" ]; then
  # In this same shell, which already has the address.
  . "\${0:h}/own"
fi
# At sign-in macOS may be about to start it: give it a moment before asking.
for i in {1..10}; do launchctl print $job >/dev/null 2>&1 && break; sleep 0.5; done
launchctl print $job >/dev/null 2>&1 || launchctl bootstrap gui/$(id -u) "$plist" 2>/dev/null
launchctl kickstart $job >/dev/null 2>&1
for i in {1..120}; do up && exit 0; sleep 0.5; done
echo "Tract didn't answer at $url. See why in $HOME/.local/state/tract/server.log" >&2
exit 1
`;

const compile = (to: string, work: string): string | null => {
  const run = (extra: string[] = []): string | null => {
    const r = spawnSync("swiftc", ["-O", SOURCE, "-o", to, ...extra], { encoding: "utf8" });
    return r.error ? r.error.message : r.status === 0 ? null : (r.stderr.split("\n").find((l) => l.includes("error:")) ?? `swiftc ended with ${r.status}`);
  };
  const why = run();
  // Some command line tools ship SwiftBridging twice, and everything that uses WebKit fails on it: hide
  // the second one from the compiler. Nothing on disk changes.
  const twice = "/Library/Developer/CommandLineTools/usr/include/swift/module.modulemap";
  if (why === null || !existsSync(twice)) return why;
  writeFileSync(join(work, "empty.modulemap"), "");
  writeFileSync(join(work, "overlay.json"), JSON.stringify({ version: 0, roots: [{ name: twice, type: "file", "external-contents": join(work, "empty.modulemap") }] }));
  return run(["-vfsoverlay", join(work, "overlay.json")]);
};

// Made whole beside the old one, then swapped in, so an app that's open keeps running the one it has.
export const writeMacApp = (o: { app: string; bin: string; node: string; version: string }): Made => {
  mkdirSync(dirname(o.app), { recursive: true });
  const work = mkdtempSync(join(dirname(o.app), ".tract-"));
  try {
    const next = join(work, "Tract.app");
    const [macos, resources] = [join(next, "Contents", "MacOS"), join(next, "Contents", "Resources")];
    mkdirSync(macos, { recursive: true });
    mkdirSync(resources, { recursive: true });
    const exe = join(macos, "Tract");
    const why = compile(exe, work);
    const script = (at: string, text: string) => (writeFileSync(at, text), chmodSync(at, 0o755));
    // Node is found when the app opens, through a login shell, so it also finds claude and the
    // person's tools the way their terminal does.
    if (why === null) {
      script(join(resources, "start"), startScript());
      script(join(resources, "own"), nodeLauncher(o.bin, ["window", "--no-open"], o.node));
    } else script(exe, nodeLauncher(o.bin, ["window"], o.node));
    copyFileSync(ICON, join(resources, "Tract.icns"));
    writeFileSync(join(next, "Contents", "Info.plist"), infoPlist(o.version, why === null ? "window" : "launcher", new URL(appUrl()).port));
    // Signed for this Mac only: notifications and opening at login ask who's asking.
    spawnSync("codesign", ["--force", "--sign", "-", next], { stdio: "ignore" });
    if (existsSync(o.app)) renameSync(o.app, join(work, "old.app"));
    renameSync(next, o.app);
    return why === null ? { kind: "window" } : { kind: "launcher", why };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};
