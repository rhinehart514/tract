// The first two minutes in the terminal: `cofork` and `cofork --help` lead with the few commands a person needs,
// a mistyped command names the closest real one, an awkward start ends in a plain fix, and what a start
// changed is said in one place. (The whole start, in a real install, is scripts/stranger-install.ts.)

import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closestCommand, COMMANDS, FIRST, helpText } from "../src/core/help.ts";
import { withoutHarness } from "../src/core/guardrails.ts";
import { changedLines, digestChange, foundLines, nextStep, plainError, preflight, repoChanges, snapshotRepo } from "../src/start-output.ts";

const BIN = fileURLToPath(new URL("../bin/cofork.mjs", import.meta.url));
const tract = (...args: string[]) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { env: { ...withoutHarness(process.env), TRACT_LAUNCHCTL: "off" }, encoding: "utf8", timeout: 30_000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

describe("help", () => {
  it("leads with the handful of commands, then groups the rest, for --help", () => {
    const text = helpText();
    expect(text.indexOf("cofork start")).toBeLessThan(text.indexOf("Facts and checks"));
    for (const c of FIRST) expect(text).toContain(c.use);
    expect(tract("--help").out).toBe(`${text}\n`);
  });
  it("lists every command the CLI answers to", () => {
    const cli = readFileSync(fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "utf8");
    const cases = [...cli.matchAll(/^ {2}case "([a-z-]+)"/gm)].map((m) => m[1] ?? "");
    expect(cases.filter((c) => !COMMANDS.includes(c) && !["--help", "-h", "merge-file"].includes(c))).toEqual([]);
  });
  it("says what a command does for --help, without running it", () => {
    const r = tract("start", "--help");
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^cofork start\n {2}In a product's repo/);
    expect(r.out).not.toContain("cofork doctor");
  });
  it("names the closest real command for a typo, and nothing for nonsense", () => {
    expect(closestCommand("statrt")).toBe("start");
    expect(closestCommand("brnaches")).toBe("branches");
    expect(closestCommand("xyzzyplugh")).toBeNull();
    const r = tract("statrt");
    expect(r.code).toBe(1);
    expect(r.err).toContain("Did you mean `cofork start`?");
  });
});

describe("an awkward start ends in a plain fix", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tract-firstrun-"));
  });
  afterEach(() => {
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true, force: true });
  });

  it("stops in an empty folder and in a read-only one, and says what to do", () => {
    expect(preflight(dir).stop).toMatch(/is empty.*cd into the folder/);
    writeFileSync(join(dir, "app.py"), "print(1)\n");
    chmodSync(dir, 0o555);
    if (process.getuid?.() !== 0) expect(preflight(dir).stop).toMatch(/read-only.*chmod u\+w/);
  });
  it("goes on without git, without a README, or with a template one, and says what that costs", () => {
    writeFileSync(join(dir, "index.php"), "<?php echo 1;\n");
    expect(preflight(dir).notes.join(" ")).toMatch(/isn't a git repo.*git init/);
    expect(preflight(dir).notes.join(" ")).toMatch(/no README or package.json/i);
    writeFileSync(join(dir, "README.md"), "# Welcome to your Lovable project\n\nStuff\n");
    mkdirSync(join(dir, ".git"));
    const p = preflight(dir);
    expect(p.stop).toBeNull();
    expect(p.notes).toEqual([expect.stringMatching(/Lovable's template/)]);
  });
  it("ends an error nobody planned for as a sentence, not a stack", () => {
    expect(plainError(Object.assign(new Error("EACCES: permission denied, open '/r/.mcp.json'"), { code: "EACCES", path: "/r/.mcp.json" }))).toMatch(/couldn't write \/r\/\.mcp\.json: permission denied.*chmod u\+w/);
    expect(plainError(new Error("boom\n    at x (y.ts:1)"))).toMatch(/^boom\nThat one is Cofork's bug.*TRACT_DEBUG=1/);
  });
});

describe("what a start says", () => {
  it("names each file it wrote or edited in the repo, and nothing it left alone", () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-firstrun-"));
    writeFileSync(join(dir, "AGENTS.md"), "# Agents\n");
    const before = snapshotRepo(dir);
    writeFileSync(join(dir, "pagewatch.tract"), "tract: 1\n");
    writeFileSync(join(dir, ".gitattributes"), "*.tract merge=tract\n");
    writeFileSync(join(dir, "AGENTS.md"), "# Agents\n\nTract.\n");
    expect(repoChanges(dir, before)).toEqual(["pagewatch.tract (new)", ".gitattributes (new)", "AGENTS.md (edited)"]);
    expect(repoChanges(dir, snapshotRepo(dir))).toEqual([]);
    rmSync(dir, { recursive: true, force: true });
  });
  it("shows what it found, what it changed and one next step for the person's situation", () => {
    const offer = { name: "Pagewatch", primaryPromise: "Nightly checks for every client page", offer: "Pro is $29 a month per agency.", price: "$29 a month", audiences: [], claims: [] };
    const found = foundLines({ offer, link: "http://127.0.0.1:4317/#/p/pagewatch", inRepo: [], onMachine: [], notes: [] });
    expect(found).toEqual(["Pagewatch is set up.", "  Promise  Nightly checks for every client page", "  Buyer    not written yet", "  Offer    Pro is $29 a month per agency.", "  Facts    none yet", "  App      http://127.0.0.1:4317/#/p/pagewatch"]);
    expect(changedLines({ offer, link: "", inRepo: [], onMachine: ["morning digest left off"], notes: [] })).toEqual(["Nothing changed in this repo.", "Changed on this machine: morning digest left off."]);
    expect(nextStep({ drafted: true, facts: { all: 3, waiting: 2 }, claude: true, codex: null, repoMcp: true })[0]).toMatch(/open the app/);
    // Every fact confirmed already: a second run never asks for them again.
    expect(nextStep({ drafted: true, facts: { all: 5, waiting: 0 }, claude: true, codex: null, repoMcp: true })[0]).not.toMatch(/confirm/);
    expect(nextStep({ drafted: false, facts: { all: 0, waiting: 0 }, claude: false, codex: true, repoMcp: true }).join("\n")).toMatch(/into Codex.*get_checks with started: true/s);
    expect(nextStep({ drafted: false, facts: { all: 0, waiting: 0 }, claude: false, codex: false, repoMcp: true })[0]).toMatch(/cofork setup.*Codex/);
    expect(nextStep({ drafted: false, facts: { all: 0, waiting: 0 }, claude: false, codex: null, repoMcp: true })).toEqual(["Next: install Claude Code (claude.com/claude-code), open it in this folder and paste:", "  /mcp__cofork__start"]);
    expect(nextStep({ drafted: false, facts: { all: 0, waiting: 0 }, claude: false, codex: null, repoMcp: false })[0]).toContain("run `cofork setup`");
    expect(nextStep({ drafted: false, facts: { all: 0, waiting: 0 }, claude: true, codex: null, repoMcp: true })).toEqual(["Next: open Claude Code in this folder and paste:", "  /mcp__cofork__start"]);
    expect(nextStep({ drafted: false, facts: { all: 0, waiting: 0 }, drafting: true, claude: true, codex: null, repoMcp: true })[0]).toMatch(/still drafting/);
    expect(digestChange("! Couldn't turn on the morning digest: x")).toEqual({ change: null, warning: "! Couldn't turn on the morning digest: x" });
  });
});

describe("a start that can't go on says why before it writes", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tract-firstrun-"));
    writeFileSync(join(dir, "package.json"), '{"name":"pagewatch"}\n');
  });
  afterEach(() => {
    spawnSync("chmod", ["-R", "u+w", dir]);
    rmSync(dir, { recursive: true, force: true });
  });

  it("stops on a broken or empty .tract file with the fix, and leaves the repo as it was", () => {
    spawnSync("git", ["init", "-q", dir]);
    writeFileSync(join(dir, "pagewatch.tract"), "a: [b\n  c: }");
    expect(preflight(dir).stop).toMatch(/pagewatch\.tract can't be read \(not valid YAML.*Nothing was changed.*mv pagewatch\.tract/);
    writeFileSync(join(dir, "pagewatch.tract"), "");
    expect(preflight(dir).stop).toMatch(/can't be read.*Nothing was changed/);
  });
  it("stops when .git can't be written, before any file is", () => {
    mkdirSync(join(dir, ".git", "hooks"), { recursive: true });
    chmodSync(join(dir, ".git", "hooks"), 0o555);
    if (process.getuid?.() !== 0) expect(preflight(dir).stop).toMatch(/can't write in .*\.git.*chmod -R u\+w/);
  });
  it("inside another repo, says to start from its top and not to git init", () => {
    spawnSync("git", ["init", "-q", dir]);
    const sub = join(dir, "pkg");
    mkdirSync(sub);
    writeFileSync(join(sub, "package.json"), "{}\n");
    const note = preflight(sub).notes.join(" ");
    expect(note).toMatch(/inside the git repo at .*Run cofork start from .*Don't run git init here/);
  });
});
