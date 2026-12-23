// The branches view (docs/intent.md): main and its branches drawn from what they are. Two branches
// with real-looking people, one with a prediction and a reply, one without. The person reads what
// waits, writes the missing prediction in its row (it lands in the .tract file), opens the Find people
// step to read who's there and what they said, and thinks in a note that lands in a JSON Canvas file,
// which an edit from outside (Obsidian, an agent) redraws.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { withoutHarness } from "../src/core/guardrails.ts";
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const CANVAS = `${REPO}/strelva.canvas`;
const P = "strelva";
const BIN = new URL("../bin/tract.mjs", import.meta.url).pathname;
const ENV = { TRACT_DB: `${RUN_DIR}tract.db`, TRACT_STORE: `${RUN_DIR}tract.pg`, TRACT_YOU: `${RUN_DIR}you.tract`, TRACT_CLAUDE: "tract-test-no-agent", TRACT_PULLS: "off", TRACT_LAUNCHCTL: "off", TRACT_PROVE: "off" };
// The person's own terminal: no agent harness around it, so person-only commands run (src/core/guardrails.ts).
const PERSON = withoutHarness(process.env);
const tract = (...args: string[]): string => execFileSync(process.execPath, [BIN, ...args], { cwd: REPO, encoding: "utf8", env: { ...PERSON, ...ENV } });
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
const agent = (gtm: Gtm) => {
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return async (name: string, args: Record<string, unknown>) => JSON.parse((await (tools[name] as Tool).handler(args)).content[0]?.text ?? "{}") as Record<string, unknown>;
};

const PEOPLE = [
  { name: "Rhea Lund", email: "rhea@lund.example", says: "Every client site I ship waits a week on approval emails" },
  { name: "Omar Haddad", email: "omar@haddad.example", says: "Clients approve in Slack, in email, in calls. I lose track of what they said yes to" },
  { name: "Priya Nair", email: "priya@nair.example", says: "I chase sign-off on every launch, it's half my week" },
  { name: "Tom Becker", email: "tom@becker.example", says: "Our agency has no single place clients approve a build" },
  { name: "Lena Ortiz", email: "lena@ortiz.example", says: "Approval rounds are why our sites ship late" },
];

let before = "";
test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  const gtm = await createGtm(await storeOf(), () => Promise.resolve([]));
  const call = agent(gtm);
  try {
    // A branch with five people who said it, a prediction, one first touch out and a reply back.
    const a = (await call("fork_gtm", { product: P, name: "Agencies at $49", agent: "Claude" })).page as string;
    await gtm.truth.setGtmOffer(P, a, { message: "Clients approve the build from one link", price: "$49 a month" });
    let arch = await gtm.truth.architecture(P);
    await gtm.truth.saveProduction(P, { ...arch, nodes: [...arch.nodes, { id: "agency-leads", kind: "audience", label: "Agency leads", status: "idea", find: "agency leads who say client approvals stall launches", at: [60, 60] }] });
    const ids: number[] = [];
    for (const [i, p] of PEOPLE.entries()) {
      const r = await call("add_signal", { product: P, kind: "person", title: "Approvals stall launches", evidence: p.says, source_url: `https://bsky.app/profile/p${i}.example/post/1`, source_name: "Bluesky", themes: ["approvals"], entity: { kind: "person", name: p.name, email: p.email }, card: "agency-leads", agent: "Claude" });
      ids.push(((r.added ?? r.duplicate) as { id: number }).id);
    }
    await gtm.truth.setBet(P, { stage: "testing", says: "Agency leads reply when asked about approvals: 3 of 5 reply", primary: "", log: [], test: { by: "2027-01-20", pass: "3 replies" } });
    await call("suggest_asset", { product: P, asset_id: "agency-rhea-first", kind: "email", to: PEOPLE[0]?.email, replies: [ids[0]], title: "Your approvals post", body: "You said every client site waits a week on approval emails. What does that week cost you?", why: "They asked.", agent: "Claude" });
    await gtm.assets.decide(P, "agency-rhea-first", true);
    const all = (await (await request.get(`/api/products/${P}/assets`)).json()) as { id: string; hash: string; reads: string }[];
    const copy = all.find((x) => x.id === "agency-rhea-first");
    expect((await request.post(`/api/products/${P}/assets/agency-rhea-first/approve`, { data: { hash: copy?.hash, reads: copy?.reads } })).ok()).toBe(true);
    expect((await request.post(`/api/products/${P}/assets/agency-rhea-first/delivered`, { data: { via: "copied" } })).ok()).toBe(true);
    expect(tract("said", "Rhea Lund replied: that week costs me two launches a month", "--product", P)).toContain("Rhea Lund");

    // A second branch, forked from main, its people found, no prediction yet.
    await gtm.truth.openPage(P, "main");
    const b = (await call("fork_gtm", { product: P, name: "Freelancers", agent: "Claude" })).page as string;
    await gtm.truth.setGtmOffer(P, b, { message: "One link your client approves", price: "$12 a month" });
    arch = await gtm.truth.architecture(P);
    await gtm.truth.saveProduction(P, { ...arch, nodes: [...arch.nodes, { id: "freelance-devs", kind: "audience", label: "Freelance devs", status: "idea", find: "freelancers who wait on client sign-off", at: [60, 260] }] });
    for (const [i, p] of [{ name: "Kai Moreno", email: "kai@moreno.example", says: "Waiting on my client to sign off, again" }, { name: "Ana Silva", email: "ana@silva.example", says: "Freelancing is 40% chasing approvals" }].entries())
      await call("add_signal", { product: P, kind: "person", title: "Waiting on sign-off", evidence: p.says, source_url: `https://reddit.com/r/freelance/comments/x${i}`, source_name: "Reddit", themes: ["approvals"], entity: { kind: "person", name: p.name, email: p.email }, card: "freelance-devs", agent: "Claude" });
  } finally {
    await gtm.close();
  }
  if (existsSync(CANVAS)) rmSync(CANVAS);
});

test.afterAll(() => {
  writeFileSync(FILE, before);
  if (existsSync(CANVAS)) rmSync(CANVAS);
});

test.use({ viewport: { width: 1440, height: 900 }, video: { mode: "on", size: { width: 1440, height: 900 } } });

test("the branches view: each branch on its own steps, a prediction written in its row, people in their step, and notes in a canvas file both ways", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/#/p/strelva");
  await page.evaluate(() => localStorage.setItem("tract:layout", "branches"));
  await page.reload();

  const view = page.getByRole("region", { name: "Branches", exact: true });
  await expect(view).toBeVisible();
  // How your predictions have done: none called yet, or the ones another test already merged.
  await expect(view).toContainText(/No prediction has reached its date yet|branch(es)? called: you predicted/);
  // The agent's setup is said once, above the rows.
  await expect(view.getByText("No agent is connected.")).toHaveCount(1);
  await expect(view.getByRole("group", { name: /^Main: / })).toBeVisible();

  // Each branch is on its own step: five found, one told, so this one is at its result, open already.
  const agencies = view.getByRole("group", { name: "Branch: Agencies at $49" });
  const step = (row: typeof agencies, name: string) => row.getByRole("tab", { name: new RegExp(`^${name}`) });
  await expect(step(agencies, "Predict, done")).toContainText("3 replies by Jan 20");
  await expect(step(agencies, "Find people, done")).toContainText("5 people found");
  await expect(step(agencies, "Send, done")).toContainText("1 person told");
  await expect(step(agencies, "Result")).toHaveAttribute("aria-current", "step");
  await expect(agencies.getByLabel("Found: 5")).toBeVisible();
  await expect(agencies.getByLabel("Told: 1")).toBeVisible();
  await page.waitForTimeout(1200);

  // The branch with no prediction is at Predict, whoever was found for it. The waiting list goes to
  // the form in its row; saving lands in the .tract file and the row moves on to its next step.
  const freelancers = view.getByRole("group", { name: "Branch: Freelancers" });
  await expect(step(freelancers, "Predict")).toHaveAttribute("aria-current", "step");
  await expect(step(freelancers, "Find people, done")).toContainText("2 people found");
  const toWrite = page.getByRole("button", { name: "Write the prediction for Freelancers" });
  await toWrite.click();
  const form = page.getByRole("form", { name: "Prediction for Freelancers" });
  await expect(form).toHaveCount(1);
  await expect(form.getByLabel("How many")).toBeFocused();
  await form.getByLabel("What has to be true (optional)").fill("Freelancers say yes: 1 of 2 reply");
  await form.getByLabel("How many").fill("1");
  await form.getByLabel("Of what").fill("reply");
  await form.getByLabel("By").fill("2027-01-31");
  await page.waitForTimeout(400);
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(step(freelancers, "Predict, done")).toContainText("1 reply by Jan 31");
  await expect(step(freelancers, "Send")).toHaveAttribute("aria-selected", "true");
  await expect(freelancers.getByRole("button", { name: "Draft first messages on Freelancers" })).toBeVisible();
  await expect(toWrite).toHaveCount(0);
  await expect.poll(() => readFileSync(FILE, "utf8").includes("Freelancers say yes: 1 of 2 reply")).toBe(true);
  await page.waitForTimeout(1200);

  // Any step opens on a click: who was found, and what they said where they said it.
  await step(agencies, "Find people").click();
  await expect(agencies.getByText("Omar Haddad")).toBeVisible();
  await expect(agencies.getByText("“Clients approve in Slack, in email, in calls. I lose track of what they said yes to”")).toBeVisible();
  await agencies.getByRole("button", { name: "Show all 5" }).click();
  await expect(agencies.getByText("Lena Ortiz")).toBeVisible();
  await page.waitForTimeout(1200);
  // What went out, one click from its words.
  await step(agencies, "Send").click();
  await expect(agencies.getByRole("button", { name: /^Your approvals post/ })).toContainText("Out");

  // A note: written under the rows, saved as JSON Canvas beside the .tract file.
  await page.getByRole("button", { name: "Add a note" }).click();
  await page.getByRole("textbox", { name: "Your note" }).fill("Agencies reply faster than freelancers? Ask Rhea what two lost launches cost.");
  await page.waitForTimeout(400);
  await view.getByRole("heading", { name: "Your notes" }).click();
  await expect.poll(() => (existsSync(CANVAS) ? readFileSync(CANVAS, "utf8") : ""), { timeout: 10_000 }).toContain("Ask Rhea what two lost launches cost");
  const saved = JSON.parse(readFileSync(CANVAS, "utf8")) as { nodes: { id: string; type: string; x: number; y: number; width: number; height: number; text?: string }[]; edges: unknown[] };
  expect(saved.nodes[0]).toMatchObject({ type: "text", width: 220, height: 120 });

  // Edited from outside (Obsidian, an agent's file tools): the notes redraw with it.
  const first = saved.nodes[0];
  writeFileSync(CANVAS, JSON.stringify({ nodes: [...saved.nodes, { id: "from-obsidian-01", type: "text", x: first?.x ?? 0, y: (first?.y ?? 0) + 150, width: 220, height: 100, text: "Written in Obsidian" }], edges: [] }, null, "\t"));
  await expect(page.getByLabel("Your note: Written in Obsidian")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(2000);

  // Writing while a slow save is still out: each edit waits for the one before it, and clicking
  // away to finish keeps what was typed. Nothing is refused and nothing reverts.
  await page.route(`**/api/products/${P}/scratch`, async (route) => {
    if (route.request().method() === "PUT") await new Promise((r) => setTimeout(r, 1200));
    await route.continue();
  });
  const edit = async (from: string, to: string) => {
    await page.getByLabel(`Your note: ${from}`).click();
    const box = page.getByRole("textbox", { name: "Your note" });
    await box.fill(to);
    await view.getByRole("heading", { name: "Your notes" }).click();
    await expect(box).toHaveCount(0);
    await expect(page.getByLabel(`Your note: ${to}`)).toBeVisible();
  };
  await edit("Written in Obsidian", "First thought");
  await page.waitForTimeout(700);
  await edit("First thought", "Second thought");
  await expect.poll(() => readFileSync(CANVAS, "utf8"), { timeout: 10_000 }).toContain("Second thought");
  await page.waitForTimeout(1500);
  await expect(page.getByText(/changed since you opened it/)).toHaveCount(0);
  await expect(page.getByLabel("Your note: Second thought")).toBeVisible();
  await page.unroute(`**/api/products/${P}/scratch`);
});

// A person starts a branch from the app, the same one change from main an agent's branch_from_main
// makes: before, the view said "Fork one from main" with no control to do it.
test("a person starts a branch from main in the app: one change, who to look for, and it lands in the file", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await page.evaluate(() => localStorage.setItem("tract:layout", "branches"));
  await page.reload();
  await page.getByRole("region", { name: "Branches", exact: true }).getByRole("button", { name: "New branch" }).click();
  const form = page.getByRole("form", { name: "New branch from main" });
  await form.getByLabel("Branch name").fill("Solo founders");
  await form.getByRole("radio", { name: "Buyer" }).click();
  await form.getByLabel("The new buyer").fill("Solo founders shipping client sites");
  await form.getByLabel("Who to look for").fill("solo founders asking how to get client sign-off faster");
  await form.getByRole("button", { name: "Start the branch" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole("group", { name: "Branch: Solo founders" }).getByText("New buyer: Solo founders shipping client sites")).toBeVisible();
  await expect.poll(() => readFileSync(FILE, "utf8").includes("name: Solo founders shipping client sites"), { timeout: 5000 }).toBe(true);
  // Main stays open: the top bar still says so.
  await expect(page.getByRole("button", { name: /^Branch: / })).toBeVisible();
});
