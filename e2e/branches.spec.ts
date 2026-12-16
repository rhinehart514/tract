// The branches view (docs/intent.md): main and its branches drawn from what they are. Two branches
// with real-looking people, one with a prediction and a reply, one without. The person reads what
// waits, writes the missing prediction from the lane (it lands in the .tract file), zooms into a stage
// to read who's there and what they said, and thinks in a note that lands in a JSON Canvas file, which
// an edit from outside (Obsidian, an agent) redraws.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const tract = (...args: string[]): string => execFileSync(process.execPath, [BIN, ...args], { cwd: REPO, encoding: "utf8", env: { ...process.env, ...ENV } });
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

test("the branches view: lanes from the file, a prediction written from its lane, people by zoom, and notes in a canvas file both ways", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/#/p/strelva");
  await page.evaluate(() => localStorage.setItem("tract:layout", "branches"));
  await page.reload();

  const view = page.getByRole("region", { name: "Branches", exact: true });
  await expect(view).toBeVisible();
  // It opens on what waits on you, and how your predictions have done.
  const decisions = page.getByRole("region", { name: "What your branches need" });
  await expect(decisions).toBeVisible();
  await expect(decisions.getByRole("button", { name: "Write what you expect from Freelancers" })).toBeVisible();
  // How your predictions have done: none called yet, or the ones another test already merged.
  await expect(decisions).toContainText(/No branch called yet|branch(es)? called: you predicted/);

  // Each branch is a lane drawn from what happened: five said it, one was told.
  const agencies = view.getByRole("group", { name: "Branch: Agencies at $49" });
  await expect(agencies.getByLabel("Said it: 5")).toBeVisible();
  await expect(agencies.getByLabel("Told: 1")).toBeVisible();
  await expect(view.getByRole("group", { name: /^Main: / })).toBeVisible();
  await page.waitForTimeout(1800);

  // The branch with no prediction: write it from its lane; it lands in the .tract file and redraws.
  const freelancers = view.getByRole("group", { name: "Branch: Freelancers" });
  await expect(freelancers.getByLabel("Said it: 2")).toBeVisible();
  await freelancers.getByRole("button", { name: "Write the prediction" }).click();
  const form = page.getByRole("form", { name: "Prediction for Freelancers" });
  await form.getByRole("button", { name: "Edit" }).click();
  await form.getByLabel("What you expect").fill("Freelancers say yes: 1 of 2 reply");
  await form.getByLabel("Pass line").fill("1 reply");
  await form.getByLabel("By").fill("2027-01-31");
  await page.waitForTimeout(400);
  await form.getByRole("button", { name: "Use it" }).click();
  await expect(freelancers.getByText(/Predicts 1 reply/)).toBeVisible();
  await expect(decisions.getByRole("button", { name: "Write what you expect from Freelancers" })).toHaveCount(0);
  await expect.poll(() => readFileSync(FILE, "utf8").includes("Freelancers say yes: 1 of 2 reply")).toBe(true);
  await page.waitForTimeout(1500);

  // Zoom into a stage: its people by name, and what they said where they said it.
  await agencies.getByRole("button", { name: "Zoom in on Said it" }).click();
  const omar = agencies.getByRole("button", { name: "Omar Haddad" });
  await expect(omar).toBeVisible();
  await page.waitForTimeout(500);
  await page.waitForTimeout(1200);
  await omar.click();
  await expect(page.getByText("“Clients approve in Slack, in email, in calls. I lose track of what they said yes to”")).toBeVisible();
  await page.waitForTimeout(1800);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Fit" }).click();
  await page.waitForTimeout(500);

  // A note: written on the canvas, saved as JSON Canvas beside the .tract file.
  await page.getByRole("button", { name: "Add a note" }).click();
  await page.getByRole("textbox", { name: "Your note" }).fill("Agencies reply faster than freelancers? Ask Rhea what two lost launches cost.");
  await page.waitForTimeout(400);
  await decisions.click({ position: { x: 10, y: 10 } });
  await expect.poll(() => (existsSync(CANVAS) ? readFileSync(CANVAS, "utf8") : ""), { timeout: 10_000 }).toContain("Ask Rhea what two lost launches cost");
  const saved = JSON.parse(readFileSync(CANVAS, "utf8")) as { nodes: { id: string; type: string; x: number; y: number; width: number; height: number; text?: string }[]; edges: unknown[] };
  expect(saved.nodes[0]).toMatchObject({ type: "text", width: 220, height: 120 });

  // Edited from outside (Obsidian, an agent's file tools): the canvas redraws with it.
  const first = saved.nodes[0];
  writeFileSync(CANVAS, JSON.stringify({ nodes: [...saved.nodes, { id: "from-obsidian-01", type: "text", x: first?.x ?? 0, y: (first?.y ?? 0) + 150, width: 220, height: 100, text: "Written in Obsidian" }], edges: [] }, null, "\t"));
  await expect(page.getByLabel("Your note: Written in Obsidian")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(2000);
});
