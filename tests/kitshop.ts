// The kitshop fixture as a real repo, and a fake gh, for the code lever tests (levers.test.ts and
// levers.smoke.test.ts). A made-up product: never a real repo, never a real GitHub.

import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startRepo } from "../src/truth/start.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/kitshop", import.meta.url));
export const git = (cwd: string, ...args: string[]): string => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// The product's repo: the fixture with a drafted .tract file, pushed to a local bare origin whose
// default branch is main. The person is then on a branch of their own, with work in progress.
export const kitshop = (): { dir: string; origin: string } => {
  const dir = mkdtempSync(join(tmpdir(), "tract-kitshop-"));
  cpSync(FIXTURE, dir, { recursive: true });
  startRepo(dir, {
    draft: {
      name: "Kitshop",
      promise: "Find where mice get into your house in one night.",
      buyer: "Homeowners with mice",
      offer: "A $295 kit of sensors",
      audiences: [{ id: "homeowners", who: "Homeowners with mice" }],
      claims: [
        { id: "sensors", text: "Every kit ships with eight sensors", source: "README.md#eight sensors" },
        { id: "offline", text: "The sensors record without wifi", source: "README.md#Works offline" },
        { id: "review", text: "Every kit includes a person reviewing your recordings", source: "README.md#reviewing your recordings" },
        { id: "refunds", text: "Refunds within 30 days, no questions asked", source: "README.md#Refunds within 30 days" },
      ],
    },
  });
  const origin = mkdtempSync(join(tmpdir(), "tract-origin-"));
  git(origin, "init", "-q", "--bare", "-b", "main");
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "Test");
  git(dir, "config", "user.email", "test@example.test");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "start");
  git(dir, "remote", "add", "origin", origin);
  git(dir, "push", "-q", "origin", "main");
  git(dir, "checkout", "-q", "-b", "my-work");
  writeFileSync(join(dir, "notes.txt"), "mine\n");
  return { dir, origin };
};

// A fake gh: logs every call; `pr create` answers with a URL; `pr view` answers with the state in a file.
export const fakeGh = (kind: "ok" | "none" | "signed-out" = "ok"): { log: string; state: (s: "OPEN" | "MERGED" | "CLOSED") => void; asked: () => string[]; bodies: () => string } => {
  const bin = mkdtempSync(join(tmpdir(), "tract-gh-"));
  const log = join(bin, "log");
  const stateFile = join(bin, "state");
  const bodyFile = join(bin, "body");
  writeFileSync(stateFile, "OPEN");
  const script = join(bin, "gh");
  writeFileSync(
    script,
    kind === "none"
      ? ""
      : `#!/bin/sh
echo "$@" | head -c 300 >> "${log}"; echo >> "${log}"
case "$1" in
  --version) echo "gh version 2.0" ;;
  auth) ${kind === "signed-out" ? 'echo "not logged in" >&2; exit 1' : 'echo "Logged in"'} ;;
  pr)
    case "$2" in
      create) while [ $# -gt 0 ]; do if [ "$1" = "--body" ]; then printf "%s" "$2" > "${bodyFile}"; fi; shift; done; echo "https://github.com/example/kitshop/pull/12" ;;
      view) printf '{"state":"%s"}' "$(cat "${stateFile}")" ;;
      *) echo "unexpected: $@" >&2; exit 1 ;;
    esac ;;
  *) echo "unexpected: $@" >&2; exit 1 ;;
esac
`,
  );
  if (kind !== "none") chmodSync(script, 0o755);
  process.env.TRACT_GH = kind === "none" ? join(bin, "missing-gh") : script;
  return {
    log,
    state: (s) => writeFileSync(stateFile, s),
    asked: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []),
    bodies: () => (existsSync(bodyFile) ? readFileSync(bodyFile, "utf8") : ""),
  };
};

