// The branches inline in a harness thread (docs/intent.md): main and its branches drawn from what they
// are, two of them with real-looking people, one with a prediction and a reply, one without.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { withoutHarness } from "../src/core/guardrails.ts";
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const P = "strelva";
const BIN = new URL("../bin/cofork.mjs", import.meta.url).pathname;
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
    const copy = (await gtm.assets.list(P)).find((x) => x.id === "agency-rhea-first");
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
});

test.afterAll(() => {
  writeFileSync(FILE, before);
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
        <iframe id="app" title="Cofork branches" sandbox="allow-scripts" style="width:100%;height:120px;border:0;border-radius:14px;display:block"></iframe>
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
    await expect(app.getByRole("button", { name: "Branch: Freelancers" })).toContainText("No prediction yet");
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

    // Kill and merge are the person's, in Cofork: the view opens the app, never acts.
    await app.locator("section.lane").filter({ hasText: "Agencies at $49" }).getByRole("button", { name: "Open in Cofork" }).click();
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
