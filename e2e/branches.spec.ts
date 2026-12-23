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
  // The agent's setup is said once, above the rows.
  await expect(view.getByText("No agent is connected.")).toHaveCount(1);
  // Main reads as what's proven, and isn't asked for a prediction while its branches carry the bets.
  const main = view.getByRole("group", { name: /^Main: / });
  await expect(main.getByText("Buyer", { exact: true })).toBeVisible();
  await expect(main.getByText("Nobody yet")).toBeVisible();
  await expect(main.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Write the prediction for Main" })).toHaveCount(0);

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
  await expect(agencies.getByRole("button", { name: /^Rhea Lund: Your approvals post, sent/ })).toBeVisible();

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

// The same branches inline in a harness thread (T3 Code draws MCP Apps): get_branches over MCP, its
// view in a sandboxed frame, spoken to the way a host does (src/mcp/branches-view.html). It reads only:
// people open in place, and the app and the agent are each one click away.
test.describe("inline in a harness thread", () => {
  // Its own recording at a thread's width (the file's video is the app's, at desktop size).
  const thread = (browser: import("@playwright/test").Browser) => browser.newContext({ viewport: { width: 760, height: 900 }, recordVideo: { dir: `${RUN_DIR}inline-video`, size: { width: 760, height: 900 } } });

  const host = async (page: import("@playwright/test").Page, theme: "light" | "dark") => {
    const gtm = await createGtm(await storeOf(), () => Promise.resolve([]));
    let result: unknown;
    try {
      const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: (a: unknown) => Promise<unknown> }> })._registeredTools;
      result = await tools.get_branches?.handler({ product: P });
    } finally {
      await gtm.close();
    }
    const html = readFileSync(new URL("../src/mcp/branches-view.html", import.meta.url), "utf8");
    const bg = theme === "dark" ? "#0f1012" : "#f5f6f8";
    const ink = theme === "dark" ? "#d9dce1" : "#16181d";
    await page.setContent(`<!doctype html><html><body style="margin:0;background:${bg};color:${ink};font:13px system-ui">
      <div style="max-width:720px;margin:0 auto;padding:20px">
        <p style="margin:0 0 6px">How are my branches doing?</p>
        <p style="margin:0 0 10px;opacity:.6">tract · get_branches</p>
        <iframe id="app" title="Tract branches" sandbox="allow-scripts" style="width:100%;height:120px;border:0;border-radius:14px;display:block"></iframe>
      </div></body></html>`);
    await page.evaluate(
      ({ html, result, theme }) => {
        const w = window as unknown as { host: { method: string; params: unknown }[] };
        w.host = [];
        (window as unknown as { raw: unknown[] }).raw = [];
        const frame = document.getElementById("app") as HTMLIFrameElement;
        const post = (m: unknown) => frame.contentWindow?.postMessage(m, "*");
        window.addEventListener("message", (e) => {
          if (e.source !== frame.contentWindow) return;
          const m = e.data as { id?: number; method: string; params: Record<string, unknown> };
          (window as unknown as { raw: unknown[] }).raw.push(m);
          w.host.push({ method: m.method, params: m.params });
          if (m.method === "ui/initialize") post({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2026-01-26", hostInfo: { name: "t3-code", version: "0" }, hostCapabilities: { openLinks: {}, message: {} }, hostContext: { theme, displayMode: "inline" } } });
          else if (m.method === "ui/notifications/initialized") {
            post({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: { product: "strelva" } } });
            post({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: result });
          } else if (m.method === "ui/notifications/size-changed") frame.style.height = `${String(m.params.height)}px`;
          else if (m.id !== undefined) post({ jsonrpc: "2.0", id: m.id, result: {} });
        });
        frame.srcdoc = html;
      },
      { html, result, theme },
    );
    return page.frameLocator("#app");
  };
  const sent = (page: import("@playwright/test").Page, method: string) => page.evaluate((m) => (window as unknown as { host: { method: string; params: unknown }[] }).host.filter((x) => x.method === m).map((x) => x.params), method);

  test("get_branches draws the branches in the thread: what waits first, each lane, its people, and a way to the app", async ({ browser }) => {
    const ctx = await thread(browser);
    const page = await ctx.newPage();
    const app = await host(page, "dark");
    // What waits on you first, then main and each branch as a lane.
    await expect(app.getByRole("heading", { name: "Strelva" })).toBeVisible();
    await expect(app.getByRole("list", { name: "What your branches need" })).toBeVisible();
    await expect(app.getByRole("button", { name: /^Main: / })).toBeVisible();
    const agencies = app.getByRole("button", { name: "Branch: Agencies at $49" });
    await expect(agencies).toContainText("5Asked");
    await expect(agencies).toContainText("1Told");
    await expect(app.getByRole("button", { name: "Branch: Freelancers" })).toContainText("0 of 1 by 2027-01-31");
    await expect(app.getByText(/No prediction has reached its date yet|branch(es)? called: you predicted/)).toBeVisible();
    await expect(app.getByText(/As of \d{4}-\d\d-\d\d \d\d:\d\d UTC/)).toBeVisible();
    // The frame grows to the page: the host was told its height.
    await expect.poll(async () => (await sent(page, "ui/notifications/size-changed")).length).toBeGreaterThan(0);
    await page.waitForTimeout(1500);

    // Open a lane: who is on it, at which stage, in their own words, and where they said it.
    await expect(agencies).toHaveAttribute("aria-expanded", "false");
    await agencies.click();
    await expect(agencies).toHaveAttribute("aria-expanded", "true");
    await expect(app.getByText("“Clients approve in Slack, in email, in calls. I lose track of what they said yes to”")).toBeVisible();
    await expect(app.getByText("Rhea Lund")).toBeVisible();
    await page.waitForTimeout(1500);
    await app.getByRole("button", { name: "Where they said it" }).first().click();
    await expect.poll(async () => JSON.stringify(await sent(page, "ui/open-link"))).toContain("https://");

    // Kill and merge are the person's, in Tract: the view opens the app, never acts.
    await app.locator("section.lane").filter({ hasText: "Agencies at $49" }).getByRole("button", { name: "Open in Tract" }).click();
    await expect.poll(async () => JSON.stringify(await sent(page, "ui/open-link"))).toMatch(/#\/p\/strelva"/);
    await app.getByRole("button", { name: "Ask about it" }).click();
    await expect.poll(async () => JSON.stringify(await sent(page, "ui/message"))).toContain("Agencies at $49");
    expect(await sent(page, "tools/call")).toEqual([]);
    // Everything the view said to its host, kept for checking against the MCP Apps schema.
    writeFileSync(`${RUN_DIR}inline-messages.json`, JSON.stringify(await page.evaluate(() => (window as unknown as { raw: unknown[] }).raw), null, 1));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${RUN_DIR}inline-dark.png`, fullPage: true });
    await ctx.close();
  });

  test("in a light thread, and on a phone", async ({ browser }) => {
    const ctx = await thread(browser);
    const page = await ctx.newPage();
    const app = await host(page, "light");
    await expect(app.getByRole("button", { name: "Branch: Agencies at $49" })).toBeVisible();
    await page.screenshot({ path: `${RUN_DIR}inline-light.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await app.getByRole("button", { name: "Branch: Agencies at $49" }).click();
    await expect(app.getByText("Omar Haddad")).toBeVisible();
    await page.screenshot({ path: `${RUN_DIR}inline-phone.png`, fullPage: true });
    await ctx.close();
  });
});

// The step a person can't hand off: read who it's to, what they said and the words that would go, say
// yes in the row, and send it yourself. Tract records that it went; the row moves on.
test("a first message is read, approved and sent from its branch's row", async ({ page, request }) => {
  const gtm = await createGtm(await storeOf(), () => Promise.resolve([]));
  try {
    const rows = await gtm.branches(P);
    const branch = rows.find((b) => b.name === "Agencies at $49");
    const omar = branch?.persons.find((p) => p.name === "Omar Haddad");
    await gtm.truth.openPage(P, branch?.id ?? "");
    await agent(gtm)("suggest_asset", { product: P, asset_id: "agency-omar-first", kind: "email", to: "omar@haddad.example", replies: omar?.finds, title: "Approvals in three places", body: "You said clients approve in Slack, in email and in calls. Which one bites you most?", why: "He asked.", agent: "Claude" });
    await gtm.truth.openPage(P, "main");
  } finally {
    await gtm.close();
  }
  await page.goto("/#/p/strelva");
  await page.evaluate(() => localStorage.setItem("tract:layout", "branches"));
  await page.reload();
  const row = page.getByRole("group", { name: "Branch: Agencies at $49" });
  await expect(row.getByRole("tab", { name: /^Send/ })).toHaveAttribute("aria-current", "step");
  await expect(row.getByText("“Clients approve in Slack, in email, in calls. I lose track of what they said yes to”")).toBeVisible();
  await expect(row.getByText("Which one bites you most?")).toBeVisible();
  await row.getByRole("button", { name: "Approve the message to Omar Haddad" }).click();
  await row.getByRole("button", { name: "Send it: Omar Haddad" }).click();
  // Nothing has gone out on the yes alone.
  const omars = async () => ((await (await request.get(`/api/products/${P}/assets`)).json()) as { id: string; approved: unknown; delivered: unknown }[]).find((a) => a.id === "agency-omar-first");
  const waiting = await omars();
  expect(waiting?.approved).toBeTruthy();
  expect(waiting?.delivered).toBeNull();
  await expect(page.getByRole("link", { name: "Open in Gmail" })).toHaveAttribute("href", /omar%40haddad\.example/);
  await page.getByRole("button", { name: "I sent it" }).click();
  await page.getByRole("button", { name: "Yes, I sent it" }).click();
  await expect(row.getByRole("tab", { name: /^Send, done/ })).toContainText("2 people told");
  await expect(row.getByRole("tab", { name: /^Result/ })).toHaveAttribute("aria-current", "step");
  await expect(row.getByLabel("Told: 2")).toBeVisible();
});
