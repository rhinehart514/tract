// Part of the v1 test (docs/done.md), on the real server, the real CLI and the agent tools (the same
// handlers `cofork mcp` serves): what a first touch may say and how many go out, and what `cofork start`
// leaves a stranger with. Step 1 installs the packed npm tarball: scripts/stranger-install.ts.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { localDay } from "../src/core/dates.ts";
import { withoutHarness } from "../src/core/guardrails.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const P = "strelva";
const BIN = new URL("../bin/cofork.mjs", import.meta.url).pathname;
const ENV = { TRACT_DB: `${RUN_DIR}tract.db`, TRACT_STORE: `${RUN_DIR}tract.pg`, TRACT_YOU: `${RUN_DIR}you.tract`, TRACT_CLAUDE: "tract-test-no-agent", TRACT_PULLS: "off", TRACT_LAUNCHCTL: "off", TRACT_PROVE: "off" };
// The person's own terminal: no agent harness around it, so person-only commands run (src/core/guardrails.ts).
const PERSON = withoutHarness(process.env);
// The CLI a stranger runs, on the same store the app serves.
const tractIn = (cwd: string, env: Record<string, string>, ...args: string[]): string => execFileSync(process.execPath, [BIN, ...args], { cwd, encoding: "utf8", env: { ...PERSON, ...ENV, ...env } });
const tract = (...args: string[]): string => tractIn(REPO, {}, ...args);
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
// An agent's tools, as `cofork mcp` serves them.
const agent = (gtm: Gtm) => {
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return async (name: string, args: Record<string, unknown>) => JSON.parse((await (tools[name] as Tool).handler(args)).content[0]?.text ?? "{}") as Record<string, unknown>;
};

// A find's id, new or already there.
const idOf = (r: Record<string, unknown>): number => ((r.added ?? r.duplicate) as { id: number } | undefined)?.id ?? 0;

// What the app's copy panel reads and its buttons call: the copy with its checks, the person's yes,
// and "it's out".
let reader: Gtm;
const copyOf = async (id: string) => {
  const a = (await reader.assets.list(P)).find((x) => x.id === id);
  if (!a) throw new Error(`no copy called ${id}`);
  return { ...a, verdict: await reader.assets.verdict(P, a) };
};
const approve = async (request: APIRequestContext, id: string, override?: string) => {
  const a = await copyOf(id);
  return request.post(`/api/products/${P}/assets/${id}/approve`, { data: { hash: a.hash, reads: a.reads, ...(override ? { override } : {}) } });
};
const sendOut = async (request: APIRequestContext, id: string) => {
  const r = await approve(request, id);
  expect(r.ok(), await r.text()).toBe(true);
  expect((await request.post(`/api/products/${P}/assets/${id}/delivered`, { data: { via: "copied" } })).ok()).toBe(true);
};

test.afterAll(() => reader.close());
test.beforeAll(async ({ request }) => {
  reader = await createGtm(await storeOf(), () => Promise.resolve([]));
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
});

test("steps 5 to 7: a first touch is a quote and a question, inside the community's rules, five a day, and a removal pauses it", async ({ request }) => {
  test.setTimeout(90_000);
  const gtm = await createGtm(await storeOf(), () => Promise.resolve([]));
  const call = agent(gtm);
  const ids: string[] = [];
  try {
    // A branch of its own, with its prediction written.
    await call("fork_gtm", { product: P, name: "Self-hosters", agent: "Claude" });
    await gtm.truth.setBet(P, { stage: "testing", says: "Self-hosters reply when asked about their Friday exports", primary: "", log: [], test: { by: "2027-01-15", pass: "3 replies" } });
    const find = async (n: number) =>
      idOf(await call("add_signal", { product: P, kind: "community", title: `Friday exports (${n})`, evidence: `Exporting client reports to CSV takes me an hour every Friday (${n})`, source_url: `https://www.reddit.com/r/selfhosted/comments/stranger${n}/x/`, source_name: "Reddit", agent: "Claude" }));
    const draft = async (n: number, body = `“Exporting client reports to CSV takes me an hour every Friday” What do you do with the file after?`) => {
      const id = `selfhost-${n}`;
      await call("suggest_asset", { product: P, asset_id: id, kind: "post", replies: [await find(n)], title: "", body, why: "They asked.", agent: "Claude" });
      await gtm.assets.decide(P, id, true);
      ids.push(id);
      return id;
    };

    // Step 5: a pitch with a link never reaches the person; neither does a first touch into a community
    // whose rules nobody read. The agent is told how to fix each in its own run.
    await expect(draft(1, "I built Strelva for this: https://strelva.app What do you think?")).rejects.toThrow(/it has a link; it pitches/);
    await expect(draft(1)).rejects.toThrow(/Cofork hasn't read r\/selfhosted's rules yet: read its rule on self-promotion and call record_community_rule/);
    await call("record_community_rule", { community: "reddit.com/r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", read_on: localDay(), agent: "Claude" });
    const first = await draft(1);
    const checks = (await copyOf(first)).verdict.checks;
    expect(checks.find((c) => c.id === "first_touch")).toMatchObject({ ok: true });
    expect(checks.find((c) => c.id === "community_rules")).toMatchObject({ ok: true, value: expect.stringMatching(/^read .*“No spam or excessive self-promotion\.”$/) });

    // Step 6 and 7: each has its own yes. Five go out today; the sixth is held, and no reason gets past it.
    await sendOut(request, first);
    for (const n of [2, 3, 4, 5]) await sendOut(request, await draft(n));
    const sixth = await draft(6);
    expect((await copyOf(sixth)).verdict.checks.find((c) => c.id === "first_touch_cap")?.value).toBe("5 first touches in r/selfhosted today; the next can go tomorrow");
    const held = await approve(request, sixth, "it's fine");
    expect(held.ok()).toBe(false);
    expect(await held.text()).toContain("5 first touches in r/selfhosted today");

    // A removal, typed in by hand, pauses the community for every branch until the person resumes it.
    tract("outcomes", "add", first, "removed", "--product", P);
    expect((await copyOf(sixth)).verdict.checks.find((c) => c.id === "community_paused")?.value).toMatch(/^Paused: a post was removed on /);
    expect(tract("communities", P)).toContain("r/selfhosted: a post was removed");
    // Resuming is the person's call: the same command from an agent's shell refuses and names it for them.
    const agentTry = spawnSync(process.execPath, [BIN, "communities", "resume", "r/selfhosted", "--product", P], { cwd: REPO, encoding: "utf8", env: { ...PERSON, ...ENV, CLAUDECODE: "1" } });
    expect(agentTry.status).toBe(1);
    expect(agentTry.stderr).toContain("Ask the person to run it in their own terminal:\n  cofork communities resume r/selfhosted --product strelva");
    expect((await copyOf(sixth)).verdict.checks.find((c) => c.id === "community_paused")).toBeDefined();
    expect(tract("communities", "resume", "r/selfhosted", "--product", P)).toContain("Resumed r/selfhosted");
    expect((await copyOf(sixth)).verdict.checks.some((c) => c.id === "community_paused")).toBe(false);
  } finally {
    for (const id of ids) await gtm.assets.remove(P, id).catch(() => undefined);
    await gtm.store.run("delete from signal_outcomes where product = 'strelva' and ref like 'selfhost-%'");
    await gtm.store.run("update signals set status = 'dismissed' where product = 'strelva' and title like 'Friday exports (%'");
    await gtm.close();
  }
});

test("steps 13 to 15: cofork start says what it did with the digest, prints no dead link, and the agent's reads survive a broken product", async ({ request }) => {
  test.setTimeout(60_000);
  // A stranger's fresh repo, and a home of its own so the real digest and state are never touched.
  const repo = mkdtempSync(join(tmpdir(), "tract-stranger-repo-"));
  const home = mkdtempSync(join(tmpdir(), "tract-stranger-home-"));
  writeFileSync(join(repo, "README.md"), "# Pagewatch\nPagewatch checks every client page each night and emails you what broke.\n");
  execFileSync("git", ["init", "-q"], { cwd: repo });
  const env = { HOME: home, XDG_STATE_HOME: join(home, "state"), XDG_CONFIG_HOME: join(home, "config"), XDG_DATA_HOME: join(home, "data"), TRACT_PORT: String(PORT) };
  const gtm = await createGtm(await storeOf(), () => Promise.resolve([]));
  let product = "";
  try {
    const said = tractIn(repo, env, "start", "--no-open");
    // Step 13: on a Mac, the digest is turned on, or the start says it was left off and how to turn it on.
    if (process.platform === "darwin") expect(said).toContain("Morning digest: left off (TRACT_LAUNCHCTL=off). cofork digest --on turns it on.");
    // It tells Claude Code, in the repo's own rules, not to say yes for the person.
    // The start names the file and what the rules stop; the rules themselves are in it.
    expect(said).toMatch(/\.claude\/settings\.json \(new, \d+ deny rules: agents can't confirm facts, merge, or edit the \.tract file\)/);
    const deny = (JSON.parse(readFileSync(join(repo, ".claude", "settings.json"), "utf8")) as { permissions: { deny: string[] } }).permissions.deny;
    expect(deny).toEqual(expect.arrayContaining(["Edit(**/*.tract)", "Bash(cofork facts confirm *)"]));
    // Step 14: every link it prints answers.
    const links = said.match(/https?:\/\/[^\s)]+/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect((await fetch(link)).ok, link).toBe(true);
    product = (await gtm.truth.list()).find((p) => p.dir === repo || p.name === "Pagewatch")?.id ?? "";
    expect(product).not.toBe("");

    // Step 15: one product's file goes missing; the agent's first reads still return, and say which one.
    for (const f of readdirSync(repo).filter((x) => x.endsWith(".tract"))) rmSync(join(repo, f));
    const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    const look = (await (tools.look as Tool).handler({})).content[0]?.text ?? "";
    expect(look).toContain("Strelva");
    expect(look).toContain("Pagewatch");
  } finally {
    if (product) await request.delete(`/api/products/${product}`);
    await gtm.close();
    rmSync(repo, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});
