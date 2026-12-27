// The v1 test (docs/done.md): a stranger's branch gets its first merge. Every step on the real server,
// the real CLI and the agent tools (the same handlers `tract mcp` serves), with only the outside world
// stubbed: people who said they have the problem, a fake agent and a fake gh for a build, and what came
// back said in one sentence. Step 1 installs the packed npm tarball, which is too slow for this run: it is
// scripts/stranger-install.ts (`pnpm test:stranger-install`, its own step in CI), and it repeats
// steps 13 to 15 against the installed copy.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { createAgentRunner, type QueryFn } from "../src/canvas/runner.ts";
import { localDay } from "../src/core/dates.ts";
import { withoutHarness } from "../src/core/guardrails.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { fakeGh } from "../tests/kitshop.ts";

const REPO = `${RUN_DIR}strelva`;
const P = "strelva";
const BRANCH = "Solo devs at $19";
const BIN = new URL("../bin/tract.mjs", import.meta.url).pathname;
const ENV = { TRACT_DB: `${RUN_DIR}tract.db`, TRACT_STORE: `${RUN_DIR}tract.pg`, TRACT_YOU: `${RUN_DIR}you.tract`, TRACT_CLAUDE: "tract-test-no-agent", TRACT_PULLS: "off", TRACT_LAUNCHCTL: "off", TRACT_PROVE: "off" };
// The person's own terminal: no agent harness around it, so person-only commands run (src/core/guardrails.ts).
const PERSON = withoutHarness(process.env);
// The CLI a stranger runs, on the same store the app serves.
const tractIn = (cwd: string, env: Record<string, string>, ...args: string[]): string => execFileSync(process.execPath, [BIN, ...args], { cwd, encoding: "utf8", env: { ...PERSON, ...ENV, ...env } });
const tract = (...args: string[]): string => tractIn(REPO, {}, ...args);
// A command that says what's red exits non-zero: what it printed either way.
const tractSays = (...args: string[]): string => {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: REPO, encoding: "utf8", env: { ...PERSON, ...ENV } });
  return `${r.stdout}${r.stderr}`;
};
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });
const git = (...a: string[]) => execFileSync("git", ["-C", REPO, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
// An agent's tools, as `tract mcp` serves them.
const agent = (gtm: Gtm) => {
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return async (name: string, args: Record<string, unknown>) => JSON.parse((await (tools[name] as Tool).handler(args)).content[0]?.text ?? "{}") as Record<string, unknown>;
};

// A find's id, new or already there.
const idOf = (r: Record<string, unknown>): number => ((r.added ?? r.duplicate) as { id: number } | undefined)?.id ?? 0;

const command = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
};

// What the app's copy panel reads and its buttons call: the copy with its checks, the person's yes,
// and "it's out".
type Copy = { id: string; hash: string; reads: string; gtm: string | null; verdict: { checks: { id: string; ok: boolean; value: string }[] } };
const copyOf = async (request: APIRequestContext, id: string): Promise<Copy> => {
  const all = (await (await request.get(`/api/products/${P}/assets`)).json()) as Copy[];
  const a = all.find((x) => x.id === id);
  if (!a) throw new Error(`no copy called ${id}`);
  return a;
};
const approve = async (request: APIRequestContext, id: string, override?: string) => {
  const a = await copyOf(request, id);
  return request.post(`/api/products/${P}/assets/${id}/approve`, { data: { hash: a.hash, reads: a.reads, ...(override ? { override } : {}) } });
};
const sendOut = async (request: APIRequestContext, id: string) => {
  const r = await approve(request, id);
  expect(r.ok(), await r.text()).toBe(true);
  expect((await request.post(`/api/products/${P}/assets/${id}/delivered`, { data: { via: "copied" } })).ok()).toBe(true);
};

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
});

test("step 2, main: a draft red only on a docs-backed fact is confirmed from its copy panel, and goes green", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  try {
    // Code-backed facts lock themselves; one only the docs back waits for the person.
    const f = await gtm.truth.addFact(P, "Owners approve without an account", "DECISIONS.md#Owners take part without signing up");
    expect(f.status).toBe("unverified");
    await gtm.assets.save(P, "stranger-owners", { kind: "post", card: "home", title: "Stranger owners note", body: `Your clients approve changes by email. {${f.id}}.` });
    expect(tractSays("ci")).toContain(`tract facts confirm ${f.id}`);
    await page.goto("/#/p/strelva");
    await page.getByRole("button", { name: /^Stranger owners note/ }).first().click();
    const copy = page.locator("aside[data-canvas-panel]");
    const checks = copy.getByRole("region", { name: "Checks" });
    await expect(checks.getByText("Facts confirmed")).toBeVisible({ timeout: 5000 });
    await expect(copy.getByRole("button", { name: /^(Yes, )?[Aa]pprove and open X$/ })).toBeDisabled();
    const fact = checks.getByRole("group", { name: `Fact: ${f.text}` });
    await fact.getByRole("button", { name: "It's true" }).click();
    await expect.poll(async () => (await gtm.truth.offer(P)).claims.find((c) => c.id === f.id)?.status, { timeout: 5000 }).toBe("verified");
    await expect(checks.getByText("Facts confirmed")).toBeHidden({ timeout: 5000 });
    await expect(copy.getByRole("button", { name: /^(Yes, )?[Aa]pprove and open X$/ })).toBeEnabled();
  } finally {
    await gtm.assets.remove(P, "stranger-owners").catch(() => undefined);
    await gtm.close();
  }
});

test("steps 3, 4, 6, 8, 9 and 12: fork, find a person, no first touch before the prediction, a reply, a payment, merge into main", async ({ page, request }) => {
  test.setTimeout(120_000);
  const gtm = await createGtm(await storeOf(), () => Promise.resolve([]));
  const call = agent(gtm);
  try {
    // Step 3, branch: an agent forks main and gives the branch its own buyer and price; the person keeps it.
    const forked = await call("fork_gtm", { product: P, name: BRANCH, agent: "Claude" });
    const id = forked.page as string;
    await gtm.truth.setGtmOffer(P, id, { message: "Ship a client site your agent built, approved from one link", price: "$19 a month" });

    // Step 4, people: the branch's own card says who to look for; the agent pins a person to it.
    const arch = await gtm.truth.architecture(P);
    await gtm.truth.saveProduction(P, { ...arch, nodes: [...arch.nodes, { id: "solo-devs", kind: "audience", label: "Solo devs shipping client sites", status: "idea", find: "solo developers who say client approvals stall their launches", at: [60, 60] }] });
    const found = await call("add_signal", { product: P, kind: "person", title: "Client approvals stall my launches", evidence: "Every client site I ship waits a week on approval emails", source_url: "https://bsky.app/profile/rae.example/post/1", source_name: "Bluesky", themes: ["approvals"], entity: { kind: "person", name: "Rae Lin", email: "rae@lin.example" }, card: "solo-devs", agent: "Claude" });
    const signal = ((found.added ?? found.duplicate) as { id: number }).id;
    expect(found.pinned).toBe("solo-devs");
    expect(signal).toBeGreaterThan(0);

    // The branch shows its person; nothing has gone out yet.
    let b = (await gtm.branches(P)).find((x) => x.id === id);
    expect(b).toMatchObject({ people: 1, stages: { asked: 1 }, status: "draft" });

    // Steps 5 and 6: the agent drafts a first touch, their words and one question, and the person takes it.
    await call("suggest_asset", { product: P, asset_id: "rae-first", kind: "email", to: "rae@lin.example", replies: [signal], title: "Your approvals post", body: "You said every client site waits a week on approval emails. What does that week cost you?", why: "She asked.", agent: "Claude" });
    await gtm.assets.decide(P, "rae-first", true);
    expect((await copyOf(request, "rae-first")).gtm).toBe(id);

    // Step 3: the branch can't launch without a prediction. The yes is refused, and no reason gets past it.
    expect((await copyOf(request, "rae-first")).verdict.checks.find((c) => c.id === "branch_prediction")).toMatchObject({ ok: false, value: `${BRANCH} has no prediction yet: write the prediction first` });
    const refused = await approve(request, "rae-first", "I know what I expect");
    expect(refused.ok()).toBe(false);
    expect(await refused.text()).toContain("write the prediction first");

    // The person writes the prediction (a number, a count of whom, a date); now the yes goes through.
    await gtm.truth.setBet(P, { stage: "testing", says: "Solo devs pay $19 for one approval link", primary: "", log: [], test: { by: "2027-01-15", pass: "1 payment" } });
    expect((await copyOf(request, "rae-first")).verdict.checks.some((c) => c.id === "branch_prediction")).toBe(false);
    await sendOut(request, "rae-first");

    b = (await gtm.branches(P)).find((x) => x.id === id);
    expect(b).toMatchObject({ status: "live", stages: { asked: 1, told: 1 }, mergeable: false, prediction: { of: 1, counts: "payment" } });

    // Step 9, thread: she answers. Said in one sentence, it lands on her thread, which now waits on the person.
    expect(tract("said", "Rae Lin replied: that week costs me two launches a month", "--product", P)).toBe("Recorded 1 reply from Rae Lin, on rae-first.\n");
    expect(tract("people", P)).toMatch(/Rae Lin <rae@lin\.example>[\s\S]*! waiting on you since/);
    await page.goto("/#/waiting/boards");
    await page.getByRole("table").getByRole("button", { name: /told/ }).click();
    const people = page.getByRole("dialog", { name: "People · Strelva" });
    await expect(people.locator("summary", { hasText: "Rae Lin" }).getByText("Waiting on you")).toBeVisible();
    await page.keyboard.press("Escape");

    // Step 8, checks: she paid. The stranger says so in one sentence; it counts by the copy's ref and shows
    // on the branch against its prediction.
    expect(tract("said", "Rae Lin paid $19", "--product", P)).toContain("from Rae Lin, on rae-first.");
    expect(tract("branches", P)).toContain(`${BRANCH} · 1 person · 1 of 1`);

    // Step 12, merge: in the app, Compare shows the branch ready to merge; the person merges it.
    await page.goto("/#/p/strelva");
    await command(page, "Compare branches");
    const compare = page.getByRole("dialog", { name: /^Compare main and/ });
    const card = compare.getByRole("region", { name: BRANCH });
    await expect(card.getByText("Tract would merge.")).toBeVisible();
    await card.getByRole("button", { name: "Merge into main" }).click();
    await expect(card.getByText(/^Merged into main/)).toBeVisible();

    // Main now says what the branch proved: the product's own offer, and main's page reads it too
    // (the branch's entry in the file keeps its words either way, so the file text alone proves nothing).
    await expect.poll(async () => (await gtm.truth.offer(P)).price, { timeout: 5000 }).toBe("$19 a month");
    expect((await gtm.truth.offer(P)).primaryPromise).toBe("Ship a client site your agent built, approved from one link");
    const { pages } = await gtm.truth.pages(P);
    const main = pages.find((x) => x.id === "main") ?? pages[0];
    expect(main?.offer).toMatchObject({ price: "$19 a month", promise: "Ship a client site your agent built, approved from one link" });
    expect(tract("branches", P)).toContain("merged");
  } finally {
    await gtm.close();
  }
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
    await expect(draft(1)).rejects.toThrow(/Tract hasn't read r\/selfhosted's rules yet: read its rule on self-promotion and call record_community_rule/);
    await call("record_community_rule", { community: "reddit.com/r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", read_on: localDay(), agent: "Claude" });
    const first = await draft(1);
    const checks = (await copyOf(request, first)).verdict.checks;
    expect(checks.find((c) => c.id === "first_touch")).toMatchObject({ ok: true });
    expect(checks.find((c) => c.id === "community_rules")).toMatchObject({ ok: true, value: expect.stringMatching(/^read .*“No spam or excessive self-promotion\.”$/) });

    // Step 6 and 7: each has its own yes. Five go out today; the sixth is held, and no reason gets past it.
    await sendOut(request, first);
    for (const n of [2, 3, 4, 5]) await sendOut(request, await draft(n));
    const sixth = await draft(6);
    expect((await copyOf(request, sixth)).verdict.checks.find((c) => c.id === "first_touch_cap")?.value).toBe("5 first touches in r/selfhosted today; the next can go tomorrow");
    const held = await approve(request, sixth, "it's fine");
    expect(held.ok()).toBe(false);
    expect(await held.text()).toContain("5 first touches in r/selfhosted today");

    // A removal, typed in by hand, pauses the community for every branch until the person resumes it.
    tract("outcomes", "add", first, "removed", "--product", P);
    expect((await copyOf(request, sixth)).verdict.checks.find((c) => c.id === "community_paused")?.value).toMatch(/^Paused: a post was removed on /);
    expect(tract("communities", P)).toContain("r/selfhosted: a post was removed");
    // Resuming is the person's call: the same command from an agent's shell refuses and names it for them.
    const agentTry = spawnSync(process.execPath, [BIN, "communities", "resume", "r/selfhosted", "--product", P], { cwd: REPO, encoding: "utf8", env: { ...PERSON, ...ENV, CLAUDECODE: "1" } });
    expect(agentTry.status).toBe(1);
    expect(agentTry.stderr).toContain("Ask the person to run it in their own terminal:\n  tract communities resume r/selfhosted --product strelva");
    expect((await copyOf(request, sixth)).verdict.checks.find((c) => c.id === "community_paused")).toBeDefined();
    expect(tract("communities", "resume", "r/selfhosted", "--product", P)).toContain("Resumed r/selfhosted");
    expect((await copyOf(request, sixth)).verdict.checks.some((c) => c.id === "community_paused")).toBe(false);
  } finally {
    for (const id of ids) await gtm.assets.remove(P, id).catch(() => undefined);
    await gtm.store.run("delete from signal_outcomes where product = 'strelva' and ref like 'selfhost-%'");
    await gtm.store.run("update signals set status = 'dismissed' where product = 'strelva' and title like 'Friday exports (%'");
    await gtm.close();
  }
});

// Step 10: the person's Build it runs the same call the app's button makes, with a fake agent and a fake
// gh against a local bare origin. Nothing reaches GitHub or Claude.
test("step 10: an ask is built, and its merge drafts 'it shipped' to exactly those askers, which counts back on their branch", async ({ page, request }) => {
  test.setTimeout(90_000);
  const gtm = await createGtm(await storeOf());
  const call = agent(gtm);
  const origin = mkdtempSync(join(tmpdir(), "tract-stranger-origin-"));
  const gh = fakeGh();
  let change = 0;
  try {
    git("commit", "-q", "--allow-empty", "-m", "Start");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main"], { cwd: origin });
    git("remote", "add", "origin", origin);
    git("push", "-q", "origin", "HEAD:refs/heads/main");

    // Two people on a branch of their own asked for the same thing; someone else asked for something else.
    const branch = (await call("fork_gtm", { product: P, name: "Agencies", agent: "Claude" })).page as string;
    await gtm.truth.setBet(P, { stage: "testing", says: "Agencies pay once their asks ship", primary: "", log: [], test: { by: "2027-01-15", pass: "1 payment" } });
    const arch = await gtm.truth.architecture(P);
    await gtm.truth.saveProduction(P, { ...arch, nodes: [...arch.nodes, { id: "agency-asks", kind: "audience", label: "Agencies who asked", status: "idea", at: [80, 80] }] });
    const ask = async (name: string, email: string, said: string, theme: string) =>
      idOf(await call("add_signal", { product: P, kind: "person", title: said, evidence: said, source_name: "Gmail", themes: [theme], entity: { kind: "person", name, email }, card: "agency-asks", agent: "Claude" }));
    const gil = await ask("Gil Hart", "gil@agency.test", "Could it post webhook alerts to our channel?", "webhook alerts");
    const ivy = await ask("Ivy Moe", "ivy@agency.test", "Webhook alerts when a page breaks, please.", "webhook alerts");
    const other = await ask("Jo Park", "jo@agency.test", "Any plans for a PDF report?", "pdf report");

    // The person's Build it, with a fake agent that makes the change and names its pull request.
    const query: QueryFn = ({ options = {} }) =>
      (async function* () {
        writeFileSync(join(options.cwd ?? "", "WEBHOOKS.md"), "Alerts post to a webhook when a page breaks.\n");
        yield { type: "result", subtype: "success", is_error: false, duration_ms: 10, duration_api_ms: 10, num_turns: 1, result: "", total_cost_usd: 0.2, usage: {}, modelUsage: {}, permission_denials: [], stop_reason: null, uuid: "0", session_id: "s", structured_output: { title: "Post alerts to a webhook", summary: "WEBHOOKS.md: alerts post to a webhook.", tested: "Nothing to run." } } as unknown as SDKMessage;
      })();
    const runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query });
    const c = await gtm.buildAsk(P, "webhook alerts", runner);
    change = c.id;
    expect(c).toMatchObject({ theme: "webhook alerts", answers: [gil, ivy] });
    await gtm.changes.settled(c.id);
    expect(await gtm.changes.get(c.id)).toMatchObject({ status: "waiting", pr: { url: "https://github.com/example/kitshop/pull/12" } });

    // The person merges on GitHub; the watch sees it, and "it shipped" is drafted to exactly those askers.
    gh.state("MERGED");
    await gtm.changes.refresh(P);
    const id = `asked-webhook-alerts-${c.id}-${branch}`;
    const reply = (await gtm.assets.list(P)).find((a) => a.id === id);
    expect(reply).toMatchObject({ gtm: branch, replies: [gil, ivy] });
    expect(reply?.items.map((i) => i.to)).toEqual(["gil@agency.test", "ivy@agency.test"]);
    expect(reply?.body).toContain("It shipped: Post alerts to a webhook.");
    expect((await gtm.assets.list(P)).some((a) => a.replies.includes(other))).toBe(false);
    await page.goto("/#/waiting/boards");
    await expect(page.getByRole("list", { name: "Decisions, first things first" }).getByText(/2 people asked for webhook alerts \(Agencies\)\. It shipped; the replies are drafted/)).toBeVisible();

    // Each item gets the person's yes (anyone never told keeps their own), and goes out.
    const now = (await gtm.assets.list(P)).find((a) => a.id === id);
    for (const i of now?.items ?? []) expect((await request.post(`/api/products/${P}/assets/${id}/items/${i.key}/approve`, { data: { hash: i.hash } })).ok()).toBe(true);
    for (const i of now?.items ?? []) expect((await request.post(`/api/products/${P}/assets/${id}/delivered`, { data: { via: "copied", item: i.key } })).ok()).toBe(true);

    // Gil pays through his reply's link: it counts on the branch his people are on.
    tract("outcomes", "add", id, "payment", "49", "--currency", "USD", "--product", P);
    expect((await gtm.branches(P)).find((x) => x.id === branch)).toMatchObject({ results: { payment: 1 }, mergeable: true });
  } finally {
    delete process.env.TRACT_GH;
    const made = (await gtm.changes.list(P)).filter((x) => x.id === change);
    for (const x of made) for (const r of x.replies) await gtm.assets.remove(P, r).catch(() => undefined);
    await gtm.store.run("delete from signal_outcomes where product = 'strelva' and ref like 'asked-webhook-alerts-%'");
    await gtm.store.run("delete from code_changes where product = 'strelva' and theme = 'webhook alerts'");
    await gtm.store.run("update signals set status = 'dismissed' where product = 'strelva' and title in ('Could it post webhook alerts to our channel?', 'Webhook alerts when a page breaks, please.', 'Any plans for a PDF report?')");
    git("remote", "remove", "origin");
    rmSync(origin, { recursive: true, force: true });
    await gtm.close();
  }
});

test("steps 13 to 15: tract start says what it did with the digest, prints no dead link, and the agent's reads survive a broken product", async ({ request }) => {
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
    if (process.platform === "darwin") expect(said).toContain("Morning digest: left off (TRACT_LAUNCHCTL=off). tract digest --on turns it on.");
    // It tells Claude Code, in the repo's own rules, not to say yes for the person.
    // The start names the file and what the rules stop; the rules themselves are in it.
    expect(said).toMatch(/\.claude\/settings\.json \(new, \d+ deny rules: agents can't confirm facts, merge, or edit the \.tract file\)/);
    const deny = (JSON.parse(readFileSync(join(repo, ".claude", "settings.json"), "utf8")) as { permissions: { deny: string[] } }).permissions.deny;
    expect(deny).toEqual(expect.arrayContaining(["Edit(**/*.tract)", "Bash(tract facts confirm *)"]));
    // Step 14: every link it prints answers.
    const links = said.match(/https?:\/\/[^\s)]+/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect((await fetch(link)).ok, link).toBe(true);
    product = (await gtm.truth.list()).find((p) => p.dir === repo || p.name === "Pagewatch")?.id ?? "";
    expect(product).not.toBe("");

    // Step 15: one product's file goes missing; the agent's first reads still return, and say which one.
    for (const f of readdirSync(repo).filter((x) => x.endsWith(".tract"))) rmSync(join(repo, f));
    const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    const list = JSON.parse((await (tools.list_products as Tool).handler({})).content[0]?.text ?? "[]") as { id: string; problem?: string }[];
    expect(list.find((p) => p.id === P)?.problem).toBeUndefined();
    expect(list.find((p) => p.id === product)?.problem).toBeTruthy();
    const portfolio = JSON.parse((await (tools.get_portfolio as Tool).handler({ detail: true })).content[0]?.text ?? "{}") as { products?: { product: string }[] };
    expect(portfolio.products?.some((p) => p.product === P)).toBe(true);
  } finally {
    if (product) await request.delete(`/api/products/${product}`);
    await gtm.close();
    rmSync(repo, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});
