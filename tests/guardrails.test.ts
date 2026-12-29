// Every way around a person's yes that an agent can reach, tried (docs/adr/0001, src/core/guardrails.ts):
// the CLI inside a harness, a hand-written approval in the .tract file, the API without the app's page,
// and the harness's own rules. Each one fails or is flagged. (The MCP side: tests/domain.test.ts checks
// no tool's name approves, confirms, sends or merges.)

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { CLAUDE_DENY, harnessOf, HARNESS_VARS, personOnly, withClaudeDeny, withoutHarness } from "../src/core/guardrails.ts";
import { guardLines, writeClaudeGuard } from "../src/guardrules.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";
import { stopHost } from "../src/shared/storehost.ts";
import { withYesSource } from "../src/shared/yes.ts";
import { assetHash } from "../src/truth/assets.ts";
import { approvalAddedBy } from "../src/truth/files.ts";
import { updateDoc } from "../src/truth/files.ts";
import { markFromBefore } from "../src/truth/yeses.ts";

const BIN = fileURLToPath(new URL("../bin/cofork.mjs", import.meta.url));
const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "strelva";

const tmp = mkdtempSync(join(tmpdir(), "tract-guard-"));
const STORE = join(tmp, "tract.pg");
// Never the real store: every run here has its own folders.
const BASE_ENV = { ...withoutHarness(process.env), XDG_DATA_HOME: join(tmp, "data"), XDG_STATE_HOME: join(tmp, "state"), TRACT_STORE: STORE, TRACT_DB: join(tmp, "tract.db"), TRACT_YOU: join(tmp, "you.tract"), TRACT_CLAUDE: "tract-test-no-agent", TRACT_PULLS: "off", TRACT_PROVE: "off", TRACT_LAUNCHCTL: "off", TRACT_STORE_IDLE_MS: "3000" };
const cli = (cwd: string, env: Record<string, string>, ...args: string[]) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, env: { ...BASE_ENV, ...env }, encoding: "utf8", timeout: 60_000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
afterAll(async () => {
  await stopHost(STORE);
});

describe("an agent harness, from its environment", () => {
  it("names each harness by a variable it sets, and a person's own terminal as none", () => {
    expect(harnessOf({ CLAUDECODE: "1" })).toBe("Claude Code");
    expect(harnessOf({ CLAUDE_CODE_ENTRYPOINT: "cli" })).toBe("Claude Code");
    expect(harnessOf({ T3CODE_THREAD_ID: "abc" })).toBe("T3 Code");
    expect(harnessOf({ CODEX_SANDBOX: "seatbelt" })).toBe("Codex");
    expect(harnessOf({ CODEX_THREAD_ID: "t" })).toBe("Codex");
    expect(harnessOf({ CURSOR_AGENT: "1" })).toBe("Cursor");
    expect(harnessOf({ GEMINI_CLI: "1" })).toBe("Gemini CLI");
    expect(harnessOf({ HOME: "/Users/x", PATH: "/bin", CODEX_HOME: "/x", TERM_PROGRAM: "vscode" })).toBeNull();
    expect(harnessOf({ CLAUDECODE: "" })).toBeNull();
    for (const v of HARNESS_VARS) expect(harnessOf({ [v.name]: "1" })).not.toBeNull();
    expect(Object.keys(withoutHarness({ CLAUDECODE: "1", HOME: "/h" }))).toEqual(["HOME"]);
  });

  it("knows which commands say yes, and that reading never does", () => {
    for (const [cmd, args] of [["facts", ["confirm", "x", "--yes"]], ["facts", ["confirm", "--all", "--yes"]], ["claims", ["confirm", "x"]], ["facts", ["drop", "x"]], ["facts", ["add", "x", "a#b"]], ["facts", ["move", "x", "a"]], ["merge", ["b"]], ["communities", ["resume", "r/x"]], ["shipped", ["dark mode"]], ["share", ["a", "b"]], ["share", ["--off", "a"]], ["budget", ["5"]], ["subjects", ["merge", "a", "b"]], ["changes", ["--start", "3"]], ["change", ["carry the ref"]], ["build", ["dark mode"]]] as const)
      expect(personOnly(cmd, [...args]), `${cmd} ${args.join(" ")}`).not.toBeNull();
    for (const [cmd, args] of [["facts", []], ["facts", ["--history", "x"]], ["facts", ["prove"]], ["branches", []], ["communities", []], ["shipped", []], ["share", []], ["budget", []], ["subjects", []], ["changes", []], ["build", []], ["status", []], ["said", ["Sam paid $49"]]] as const)
      expect(personOnly(cmd, [...args]), `${cmd} ${args.join(" ")}`).toBeNull();
  });
});

describe("the CLI inside an agent harness", () => {
  const repo = join(tmp, "repo");
  cpSync(FIXTURE, repo, { recursive: true });

  it("refuses every person-only command, --yes or not, and names the command to ask the person for", { timeout: 180_000 }, () => {
    const tries: string[][] = [
      ["facts", "confirm", "some-fact", "--yes"],
      ["facts", "confirm", "--all", "--yes"],
      ["facts", "drop", "some-fact"],
      ["merge", "solo-devs"],
      ["communities", "resume", "r/selfhosted"],
      ["shipped", "dark mode"],
      ["share", "a", "b"],
      ["budget", "500"],
      ["subjects", "merge", "a", "b"],
      ["changes", "--start", "1"],
    ];
    // Every command inside Claude Code, and the first inside each other harness.
    const runs = [...tries.map((args) => ({ env: { CLAUDECODE: "1" } as Record<string, string>, args })), ...([{ CODEX_SANDBOX: "seatbelt" }, { T3CODE_THREAD_ID: "t1" }, { CURSOR_AGENT: "1" }] as Record<string, string>[]).map((env) => ({ env, args: tries[0] ?? [] }))];
    for (const { env, args } of runs) {
      const r = cli(repo, env, ...args);
      expect(r.code, args.join(" ")).toBe(1);
      expect(r.err).toMatch(/is the person's call, and this is running inside/);
      expect(r.err).toContain("--yes doesn't change that");
      expect(r.err).toContain(`cofork ${args.map((a) => (a.includes(" ") ? `'${a}'` : a)).join(" ")}`);
    }
  });

  it("outside a harness, the person's command runs as before, and their yes is recorded as the terminal's", { timeout: 120_000 }, async () => {
    // No refusal: it gets to the store and the file. A fact that doesn't exist is skipped, as before.
    const none = cli(repo, {}, "facts", "confirm", "no-such-fact", "--yes");
    expect(none.err).not.toMatch(/person's call/);
    expect(none.code).toBe(0);
    // Without --yes and no terminal to ask on, it still says to run it again with --yes.
    const asked = cli(repo, {}, "facts", "confirm", "--all");
    expect(`${asked.out}${asked.err}`).toMatch(/--yes|Nothing to confirm/);
    const all = cli(repo, {}, "facts", "confirm", "keys", "--yes");
    expect(all.out).toMatch(/confirmed /);
    {
      const { connectStore } = await import("../src/shared/storehost.ts");
      const db = await connectStore(STORE, { sqlite: join(tmp, "tract.db") });
      try {
        const rows = await db.all("select via from truth_yeses where kind = 'fact'");
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((r) => r.via === "terminal")).toBe(true);
      } finally {
        await db.close();
      }
    }
  });
});

describe("an approval in the .tract file", () => {
  let gtm: Gtm;
  let dir: string;
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    dir = mkdtempSync(join(tmpdir(), "tract-yes-"));
    cpSync(FIXTURE, dir, { recursive: true });
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });
  const file = () => join(dir, "strelva.tract");
  const forge = (id: string, title: string, body: string) =>
    updateDoc(file(), (d) => {
      const a = d.assets[id];
      if (a) d.assets[id] = { ...a, approved: { hash: assetHash(title, body), on: new Date().toISOString() } };
    });

  it("counts only when Cofork recorded the yes: a hand-written one is approved outside Cofork, waits for a look, and can't go out", async () => {
    // Read once first, as any running Cofork has: from here on only recorded yeses count.
    await gtm.assets.list(P);
    const a = await gtm.assets.save(P, "launch-post", { kind: "post", body: "We ship client sites." });
    expect(a.approved).toBeNull();
    // An agent edits the file: the hash is public arithmetic, so it's a valid-looking approval.
    forge("launch-post", a.title, a.body);
    const now = (await gtm.assets.list(P)).find((x) => x.id === "launch-post");
    expect(now?.approved).toBeNull();
    expect(now?.outside?.hash).toBe(a.hash);
    // Nothing can be sent or published on it.
    await expect(gtm.assets.deliver(P, "launch-post", "copied")).rejects.toThrow(/Approve it first/);
    // The Inbox says so, in plain words.
    const w = (await gtm.waiting(P)).find((t) => t.id === "copy-launch-post");
    expect(w?.title).toMatch(/was approved outside Cofork/);
    expect(w?.sub).toMatch(/Needs your look/);
    // The person's own yes, in Cofork, makes it count, and says where it came from.
    const yes = await withYesSource({ via: "app", flagged: false }, () => gtm.assets.approve(P, "launch-post", a.hash, "test"));
    expect(yes.approved).not.toBeNull();
    expect(yes.outside).toBeUndefined();
    const row = await gtm.store.one("select via, flagged from truth_yeses where kind = 'copy' and target = 'launch-post'");
    expect(row).toMatchObject({ via: "app", flagged: 0 });
    await gtm.assets.deliver(P, "launch-post", "copied");
  });

  it("a teammate's yes that arrived in their own commit counts; the same name written here by hand doesn't", async () => {
    const git = (...a: string[]) => execFileSync("git", ["-C", dir, "-c", "commit.gpgsign=false", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    git("init", "-q");
    git("config", "user.name", "Ben");
    git("config", "user.email", "ben@example.com");
    git("add", "-A");
    git("commit", "-qm", "start");
    await gtm.assets.list(P);
    const a = await gtm.assets.save(P, "launch-post", { kind: "post", body: "We ship client sites." });
    const b = await gtm.assets.save(P, "second-post", { kind: "post", body: "Sites in a week." });
    // Ana's Cofork approved launch-post and she committed it; this clone pulls it.
    updateDoc(file(), (d) => {
      const x = d.assets["launch-post"];
      if (x) d.assets["launch-post"] = { ...x, approved: { hash: a.hash, on: new Date().toISOString(), by: "Ana" } };
    });
    git("add", "-A");
    git("-c", "user.name=Ana", "-c", "user.email=ana@example.com", "commit", "-qm", "Ana approves the launch post");
    // An agent here writes Ana's name on second-post without any commit of hers.
    updateDoc(file(), (d) => {
      const x = d.assets["second-post"];
      if (x) d.assets["second-post"] = { ...x, approved: { hash: b.hash, on: new Date().toISOString(), by: "Ana" } };
    });
    const list = await gtm.assets.list(P);
    const ana = list.find((x) => x.id === "launch-post");
    expect(ana?.approved?.by).toBe("Ana");
    expect(ana?.outside).toBeUndefined();
    const forged = list.find((x) => x.id === "second-post");
    expect(forged?.approved).toBeNull();
    expect(forged?.outside).toBeDefined();
    // Ben publishes it and commits: the same hash lands in another field, and it's still Ana's yes.
    updateDoc(file(), (d) => {
      const x = d.assets["launch-post"];
      if (x) d.assets["launch-post"] = { ...x, published: { hash: a.hash, on: new Date().toISOString(), file: "content/post.md" } };
    });
    git("commit", "-qam", "Ben publishes");
    expect(approvalAddedBy(dir, file(), "launch-post", a.hash)).toBe("Ana");
    // Committed by Ben (this machine's person) under Ana's name in the file: still not Ana's yes.
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", "agent commit");
    expect((await gtm.assets.list(P)).find((x) => x.id === "second-post")?.outside).toBeDefined();
  });

  it("a template's forged approval approves none of its items", async () => {
    await gtm.assets.list(P);
    const t = await gtm.assets.save(P, "invite", { kind: "post", title: "", body: "Hi {item.name}, would you try it?", items: [{ with: { name: "Ana" } }, { with: { name: "Ben" } }] });
    forge("invite", t.title, t.body);
    const now = (await gtm.assets.list(P)).find((x) => x.id === "invite");
    expect(now?.approved).toBeNull();
    expect(now?.items.every((i) => i.state === "waiting")).toBe(true);
    await expect(gtm.assets.deliver(P, "invite", "copied", now?.items[0]?.key)).rejects.toThrow(/Approve the template first/);
  });

  it("approvals in the file of a product Cofork knew before are kept once, recorded as from before; a new product's aren't", async () => {
    // A file approved before this change: written before Cofork ever read this product's copy.
    const fresh = await createGtm(await memoryStore());
    try {
      const d2 = mkdtempSync(join(tmpdir(), "tract-before-"));
      cpSync(FIXTURE, d2, { recursive: true });
      updateDoc(join(d2, "strelva.tract"), (d) => {
        d.assets["old-post"] = { kind: "post", title: "", body: "Approved long ago.", approved: { hash: assetHash("", "Approved long ago."), on: "2026-11-01T00:00:00.000Z" } } as (typeof d.assets)[string];
      });
      await fresh.truth.register(d2);
      // What the migration leaves on a product Cofork already knew.
      await markFromBefore(fresh.store, P);
      const old = (await fresh.assets.list(P)).find((x) => x.id === "old-post");
      expect(old?.approved).not.toBeNull();
      expect(await fresh.store.one("select via from truth_yeses where target = 'old-post'")).toMatchObject({ via: "before" });
      // Only once: a hand edit after that first read is not grandfathered.
      updateDoc(join(d2, "strelva.tract"), (d) => {
        d.assets["new-post"] = { kind: "post", title: "", body: "Never approved.", approved: { hash: assetHash("", "Never approved."), on: new Date().toISOString() } } as (typeof d.assets)[string];
      });
      const forged = (await fresh.assets.list(P)).find((x) => x.id === "new-post");
      expect(forged?.approved).toBeNull();
      expect(forged?.outside).toBeDefined();
      // A product Cofork never saw before (a cloned repo, a file an agent wrote) keeps none of its file's approvals.
      const other = await createGtm(await memoryStore());
      try {
        await other.truth.register(d2);
        const seen = (await other.assets.list(P)).find((x) => x.id === "old-post");
        expect(seen?.approved).toBeNull();
        expect(seen?.outside).toBeDefined();
      } finally {
        await other.close();
      }
    } finally {
      await fresh.close();
    }
  });
});

describe("a yes over the API", () => {
  let gtm: Gtm;
  const KEY = "k".repeat(32);
  const PORT = 4862;
  const BASE = `http://127.0.0.1:${PORT}`;
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    const dir = mkdtempSync(join(tmpdir(), "tract-api-yes-"));
    cpSync(FIXTURE, dir, { recursive: true });
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });
  const approve = async (headers: Record<string, string>) => {
    const a = await gtm.assets.save(P, "launch-post", { kind: "post", body: "We ship client sites." });
    const app = createApp(gtm, null, null, { key: KEY, port: PORT });
    return app.request(`${BASE}/api/products/${P}/assets/launch-post/approve`, { method: "POST", headers: { "x-tract-key": KEY, "content-type": "application/json", origin: BASE, ...headers }, body: JSON.stringify({ hash: a.hash, override: "test" }) });
  };

  it("from the app's page (the browser's marks) is recorded as the app's, with nothing flagged", async () => {
    expect((await approve({ "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors" })).status).toBe(200);
    expect(await gtm.store.one("select via, flagged from truth_yeses where target = 'launch-post'")).toMatchObject({ via: "app", flagged: 0 });
    expect((await gtm.activity.list(P)).some((e) => e.who === "Not the app")).toBe(false);
  });

  it("from anything else with the launch key (curl, a script, an agent) goes through, recorded and flagged in Activity", async () => {
    expect((await approve({})).status).toBe(200);
    expect(await gtm.store.one("select via, flagged from truth_yeses where target = 'launch-post'")).toMatchObject({ via: "api", flagged: 1 });
    const flagged = (await gtm.activity.list(P)).find((e) => e.who === "Not the app");
    expect(flagged?.said).toMatch(/Copy was approved through Cofork's API, not from the app's page/);
  });

  it("a refused one isn't flagged as done", async () => {
    const app = createApp(gtm, null, null, { key: KEY, port: PORT });
    const r = await app.request(`${BASE}/api/products/${P}/assets/nope/approve`, { method: "POST", headers: { "x-tract-key": KEY, "content-type": "application/json" }, body: JSON.stringify({ hash: "0".repeat(16) }) });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect((await gtm.activity.list(P)).some((e) => e.who === "Not the app")).toBe(false);
  });
});

describe("the harness's own rules (cofork guard, cofork start)", () => {
  it("writes Claude Code's deny rules into the repo's settings, keeping what's there, once", () => {
    const repo = mkdtempSync(join(tmpdir(), "tract-claude-"));
    mkdirSync(join(repo, ".claude"));
    writeFileSync(join(repo, ".claude", "settings.json"), JSON.stringify({ model: "opus", permissions: { allow: ["Bash(pnpm test)"], deny: ["Read(./.env)"] }, hooks: { Stop: [] } }));
    const first = writeClaudeGuard(repo);
    expect("added" in first && first.added).toEqual([...CLAUDE_DENY]);
    const s = JSON.parse(readFileSync(join(repo, ".claude", "settings.json"), "utf8")) as { model: string; hooks: unknown; permissions: { allow: string[]; deny: string[] } };
    expect(s.model).toBe("opus");
    expect(s.hooks).toEqual({ Stop: [] });
    expect(s.permissions.allow).toEqual(["Bash(pnpm test)"]);
    expect(s.permissions.deny).toEqual(["Read(./.env)", ...CLAUDE_DENY]);
    expect(s.permissions.deny).toContain("Edit(**/*.tract)");
    expect(s.permissions.deny).toContain("Bash(cofork facts confirm *)");
    expect(s.permissions.deny).toContain("Bash(cofork merge *)");
    // A copy installed under the old name can't be used to get past them.
    expect(s.permissions.deny).toContain("Bash(tract merge *)");
    const again = writeClaudeGuard(repo);
    expect("added" in again && again.added).toEqual([]);
    expect(guardLines(again)[0]).toMatch(/already has rules/);
  });

  it("makes the file when there's none, and leaves a broken one alone", () => {
    const repo = mkdtempSync(join(tmpdir(), "tract-claude-"));
    expect(guardLines(writeClaudeGuard(repo))[0]).toMatch(/Told Claude Code not to say yes for you here/);
    const broken = mkdtempSync(join(tmpdir(), "tract-claude-"));
    mkdirSync(join(broken, ".claude"));
    writeFileSync(join(broken, ".claude", "settings.json"), "{ not json");
    const r = writeClaudeGuard(broken);
    expect("error" in r).toBe(true);
    expect(readFileSync(join(broken, ".claude", "settings.json"), "utf8")).toBe("{ not json");
    expect(() => withClaudeDeny({ permissions: { deny: "Bash" } })).toThrow(/isn't a list/);
  });

  it("cofork guard prints what it wrote", () => {
    const repo = mkdtempSync(join(tmpdir(), "tract-claude-"));
    const r = cli(repo, {}, "guard");
    expect(r.code).toBe(0);
    expect(r.out).toContain("deny Edit(**/*.tract)");
  });
});
