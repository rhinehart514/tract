// The v1 test (docs/done.md): a stranger's branch gets its first merge. One run through every step on
// the real server, the real CLI and the agent tools (the same handlers `tract mcp` serves), with only
// the outside world stubbed: a person who said they have the problem, and a payment typed in by hand.
// Steps not built yet are marked `fixme` with the step they wait on, so this file is the to-do list.
import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const P = "strelva";
const BRANCH = "Solo devs at $19";
// The CLI a stranger runs, on the same store the app serves.
const tract = (...args: string[]): string =>
  execFileSync(process.execPath, [new URL("../bin/tract.mjs", import.meta.url).pathname, ...args], { cwd: REPO, encoding: "utf8", env: { ...process.env, TRACT_DB: `${RUN_DIR}tract.db`, TRACT_STORE: `${RUN_DIR}tract.pg`, TRACT_YOU: `${RUN_DIR}you.tract`, TRACT_CLAUDE: "tract-test-no-agent", TRACT_PULLS: "off", TRACT_LAUNCHCTL: "off" } });

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
// An agent's tools, as `tract mcp` serves them.
const agent = (gtm: Gtm) => {
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return async (name: string, args: Record<string, unknown>) => JSON.parse((await (tools[name] as Tool).handler(args)).content[0]?.text ?? "{}") as Record<string, unknown>;
};

const command = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
};

test("a stranger's branch: fork, find a person, first touch, a payment, merge into main", async ({ page, request }) => {
  test.setTimeout(120_000);
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([]));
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

    // Step 3, prediction: the person writes it before anything goes out.
    await gtm.truth.setBet(P, { stage: "testing", says: "Solo devs pay $19 for one approval link", primary: "", log: [], test: { by: "2027-01-15", pass: "1 payment" } });

    // Steps 5 and 6: the agent drafts a first touch, their words and one question; the person approves
    // it and sends it from their own account.
    await call("suggest_asset", { product: P, asset_id: "rae-first", kind: "email", to: "rae@lin.example", replies: [signal], title: "Your approvals post", body: "You said every client site waits a week on approval emails. What does that week cost you?", why: "She asked.", agent: "Claude" });
    await gtm.assets.decide(P, "rae-first", true);
    const draft = (await gtm.assets.list(P)).find((a) => a.id === "rae-first");
    expect(draft?.gtm).toBe(id);
    await gtm.assets.approve(P, "rae-first", draft?.hash as string, undefined, draft?.reads);
    await gtm.assets.deliver(P, "rae-first", "copied");

    b = (await gtm.branches(P)).find((x) => x.id === id);
    expect(b).toMatchObject({ status: "live", stages: { asked: 1, told: 1 }, mergeable: false, prediction: { of: 1, counts: "payment" } });

    // Step 8, checks: she paid. The stranger types it in by hand, by the copy's ref.
    tract("outcomes", "add", "rae-first", "payment", "19", "--currency", "USD", "--product", P);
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

// What a stranger needs that isn't built yet, each with its step in docs/done.md.
test.fixme("step 1: tract start from the npm tarball reaches main and a branch in under 2 minutes", () => {});
test.fixme("step 2: a draft's unconfirmed fact is confirmed from the draft itself", () => {});
test.fixme("step 9: one thread per person with promises and who's waiting", () => {});
test.fixme("step 10: an ask becomes a pull request, and merging it drafts 'it shipped' to everyone who asked", () => {});
