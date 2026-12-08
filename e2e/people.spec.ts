// Where people stand, from the portfolio home: the product row's quiet line ("3 asked · 1 paid")
// opens the list, grouped by stage, each person with the evidence behind it; and three asks a commit's
// words name are one question on the ranked list, which the person answers before anything is drafted. Seeded the way an agent and a tool would, through
// the same store the server uses.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { expect, test } from "@playwright/test";
import { fakeGh } from "../tests/kitshop.ts";
import { createAgentRunner, type QueryFn } from "../src/canvas/runner.ts";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { localDay } from "../src/core/dates.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });
const daysAgo = (n: number) => localDay(Date.now() - n * 86_400_000);
const git = (...a: string[]) => execFileSync("git", ["-C", REPO, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
});

test("the portfolio row says where people stand, and opens the list with each one's evidence", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  try {
    const askers = [
      { name: "Ana Ruiz", email: "ana@agency.test", org: "Ruiz & Co", said: "Is there a way to export a site's report to CSV? My clients live in spreadsheets." },
      { name: "Ben Ode", email: "ben@agency.test", org: "Ode Studio", said: "CSV export would save me an hour every Monday." },
      { name: "Cyrus Vale", email: "cyrus@studio.test", org: undefined, said: "Any plans for exporting reports as CSV?" },
    ];
    for (const [i, a] of askers.entries())
      await gtm.signal.addSignal({ product: "strelva", kind: "inbound", title: "Asks for CSV export", evidence: a.said, sourceName: "Gmail", themes: ["csv export"], observedAt: daysAgo(9 - i * 2), entity: { kind: "person", name: a.name, email: a.email, ...(a.org ? { org: a.org } : {}) } });
    // A tool ties results to people by their email, here on this machine.
    await gtm.recordOutcome({ product: "strelva", ref: "launch-post", kind: "payment", value: 295, currency: "USD", observedAt: daysAgo(2), source: "Stripe", sourceRef: "cs_e2e_dee", createdBy: "claude" }, { name: "Dee Park", email: "dee@shop.test" });
    await gtm.recordOutcome({ product: "strelva", ref: "launch-post", kind: "signup", observedAt: daysAgo(1), source: "PostHog", sourceRef: "ph_e2e_eli", createdBy: "claude" }, { name: "Eli Moss", email: "eli@shop.test" });
    // It ships.
    // Not a .ts file: the run folder sits inside the repo, where lint would read it.
    writeFileSync(`${REPO}/EXPORT.md`, "Reports export to CSV from any report's menu.\n");
    git("add", "EXPORT.md");
    git("commit", "-q", "-m", "Export reports to CSV");

    await page.goto("/");
    // Three asks a commit's words name: one question, not three finds, and never "it shipped" on words alone.
    const decisions = page.getByRole("list", { name: "Decisions, first things first" });
    await expect(decisions.getByText("Looks like csv export may have shipped: say so?")).toBeVisible();
    await expect(decisions.getByText("3 people asked for csv export. It shipped")).toHaveCount(0);
    const line = page.getByRole("table").getByRole("button", { name: "3 asked · 1 tried · 1 paid" });
    await expect(line).toBeVisible();
    await line.click();
    const sheet = page.getByRole("dialog", { name: "People · Strelva" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "Asked · 3" })).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "Paid · 1" })).toBeVisible();
    await expect(sheet.getByText("Paid $295").first()).toBeVisible();
    // Opening someone shows every piece of evidence behind their stage.
    await sheet.locator("summary", { hasText: "Ana Ruiz" }).click();
    const ana = sheet.getByRole("list", { name: "What happened with Ana Ruiz" });
    await expect(ana.getByText("ana@agency.test")).toBeVisible();
    await expect(ana.getByText(/^“Is there a way to export/)).toBeVisible();
    // A result in one sentence: a name two people share asks which one; the pick records it on their thread.
    await gtm.signal.addSignal({ product: "strelva", kind: "inbound", title: "Asks for CSV export", evidence: "CSV please.", sourceName: "Gmail", themes: [], observedAt: daysAgo(1), entity: { kind: "person", name: "Dee Lane", email: "dee.lane@e2e.test" } });
    await sheet.getByLabel("What came back").fill("Dee signed up via launch-post");
    await sheet.getByLabel("What came back").press("Enter");
    const which = sheet.getByRole("group", { name: "Which Dee?" });
    await expect(which).toBeVisible();
    await which.getByRole("button", { name: /Dee Park/ }).click();
    await expect(sheet.getByText("Recorded: A signup from Dee Park · launch-post")).toBeVisible();
    await sheet.locator("summary", { hasText: "Dee Park" }).click();
    await expect(sheet.getByRole("list", { name: "What happened with Dee Park" }).getByText("Signed up")).toBeVisible();
    await page.screenshot({ path: "e2e/.run/people.png" });
    // The row opens the product as before.
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // The person says so, where the question is: "it shipped" is drafted to the three of them.
    await page.goto("/#/p/strelva");
    await page.getByRole("button", { name: /^To look at:/ }).click();
    const inbox = page.getByRole("region", { name: "Inbox" });
    await inbox.getByRole("button", { name: "Looks like csv export may have shipped: say so?" }).click();
    const item = page.getByRole("complementary", { name: "Waiting on you" });
    await expect(item.getByRole("button", { name: "Not yet" })).toBeVisible();
    await page.screenshot({ path: "e2e/.run/maybe-shipped.png" });
    // Held a few seconds with Undo, then sent: one merged change, its replies drafted.
    await item.getByRole("button", { name: "Yes, it shipped" }).click();
    await expect.poll(async () => (await gtm.changes.list("strelva")).find((c) => c.theme === "csv export")?.replies.length ?? 0, { timeout: 15_000 }).toBe(1);
    await expect.poll(async () => (await gtm.waiting("strelva")).some((t) => t.title === "3 people asked for csv export. It shipped; the replies are drafted")).toBe(true);
    await page.screenshot({ path: "e2e/.run/maybe-shipped-yes.png" });
  } finally {
    for (const x of (await gtm.changes.list("strelva")).filter((c) => c.theme === "csv export")) for (const id of x.replies) await gtm.assets.remove("strelva", id).catch(() => undefined);
    await gtm.store.run("delete from code_changes where product = 'strelva' and theme = 'csv export'");
    await gtm.store.run("delete from signal_outcome_people where outcome in (select id from signal_outcomes where product = 'strelva' and source_ref like '%_e2e_%')");
    await gtm.store.run("delete from signal_outcomes where product = 'strelva' and source_ref like '%_e2e_%'");
    await gtm.store.run("delete from signal_outcome_people where outcome in (select id from signal_outcomes where product = 'strelva' and source = 'you' and kind = 'signup' and ref = 'launch-post')");
    await gtm.store.run("delete from signal_outcomes where product = 'strelva' and source = 'you' and kind = 'signup' and ref = 'launch-post'");
    await gtm.store.run("update signals set status = 'dismissed' where product = 'strelva' and title = 'Asks for CSV export'");
    await gtm.close();
  }
});

// Step 10 of docs/done.md: an ask becomes a pull request, and merging it drafts "it shipped" to exactly
// the people who asked. The person's Build it runs the same call the app's button makes, here with a
// fake agent and a fake gh against a local bare origin: nothing reaches GitHub or Claude.
test("an ask is built from the People list, and its merge drafts 'it shipped' to exactly those askers", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  const origin = mkdtempSync(join(tmpdir(), "tract-e2e-origin-"));
  const gh = fakeGh();
  const said = ["Could it post alerts to Slack?", "Slack alerts when a page breaks, please."];
  try {
    git("commit", "-q", "--allow-empty", "-m", "Start");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main"], { cwd: origin });
    git("remote", "add", "origin", origin);
    git("push", "-q", "origin", "HEAD:refs/heads/main");
    for (const [i, s] of said.entries())
      await gtm.signal.addSignal({ product: "strelva", kind: "inbound", title: "Asks for Slack alerts", evidence: s, sourceName: "Gmail", themes: ["slack alerts"], observedAt: daysAgo(3 - i), entity: { kind: "person", name: ["Gil Hart", "Ivy Moe"][i] ?? "", email: ["gil@agency.test", "ivy@agency.test"][i] ?? "" } });

    // Where asks show: the product's Inbox offers Build it on the ask.
    await page.goto("/#/p/strelva");
    await page.getByRole("button", { name: /^To look at:/ }).click();
    await page.getByRole("region", { name: "Inbox" }).getByRole("button", { name: "2 people asked about slack alerts" }).click();
    await expect(page.getByRole("button", { name: "Build it" })).toBeVisible();
    await page.getByRole("button", { name: "Build it" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: "e2e/.run/ask-inbox.png" });

    // And the People list, with the theme, their words and Build it.
    await page.goto("/");
    const sheet = async () => {
      await page.getByRole("table").getByRole("button", { name: /asked/ }).click();
      const s = page.getByRole("dialog", { name: "People · Strelva" });
      await expect(s).toBeVisible();
      return s;
    };
    let people = await sheet();
    const row = () => people.getByRole("listitem").filter({ hasText: "slack alerts · 2 people" });
    await expect(row().getByRole("button", { name: "Build slack alerts" })).toBeVisible();
    await expect(row().getByText(new RegExp(`^“(${said.map((x) => x.replace(/[.?]/g, "\\$&")).join("|")})”$`))).toBeVisible();
    await page.screenshot({ path: "e2e/.run/ask-people.png" });

    // The person's yes, with a fake agent that adds the alerts and names its pull request.
    const query: QueryFn = ({ options = {} }) =>
      (async function* () {
        writeFileSync(join(options.cwd ?? "", "ALERTS.md"), "Alerts go to Slack when a page breaks.\n");
        yield { type: "result", subtype: "success", is_error: false, duration_ms: 10, duration_api_ms: 10, num_turns: 1, result: "", total_cost_usd: 0.2, usage: {}, modelUsage: {}, permission_denials: [], stop_reason: null, uuid: "0", session_id: "s", structured_output: { title: "Send alerts to Slack", summary: "ALERTS.md: alerts go to Slack.", tested: "Nothing to run." } } as unknown as SDKMessage;
      })();
    const runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query });
    const c = await gtm.buildAsk("strelva", "slack alerts", runner);
    await gtm.changes.settled(c.id);
    expect((await gtm.changes.get(c.id)).status).toBe("waiting");
    await page.keyboard.press("Escape");
    people = await sheet();
    await expect(row().getByText("Built. Waiting on your merge")).toBeVisible();
    await expect(row().getByRole("button", { name: "Open the PR" })).toHaveAttribute("href", "https://github.com/example/kitshop/pull/12");

    // The person merges on GitHub; the watch sees it, and the replies are drafted at once.
    gh.state("MERGED");
    await gtm.changes.refresh("strelva");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("list", { name: "Decisions, first things first" }).getByText("2 people asked for slack alerts. It shipped; the replies are drafted")).toBeVisible();
    people = await sheet();
    await expect(row().getByText("Shipped. 2 replies wait for your yes")).toBeVisible();
    await page.screenshot({ path: "e2e/.run/ask-to-ship.png" });
    const reply = (await gtm.assets.list("strelva")).find((a) => a.id === `asked-slack-alerts-${c.id}`);
    expect(reply?.items.map((i) => i.to)).toEqual(["gil@agency.test", "ivy@agency.test"]);
    expect(reply?.body).toContain("It shipped: Send alerts to Slack.");
  } finally {
    delete process.env.TRACT_GH;
    const made = (await gtm.changes.list("strelva")).filter((x) => x.theme === "slack alerts");
    for (const x of made) for (const id of x.replies) await gtm.assets.remove("strelva", id).catch(() => undefined);
    await gtm.store.run("delete from code_changes where product = 'strelva' and theme = 'slack alerts'");
    await gtm.store.run("update signals set status = 'dismissed' where product = 'strelva' and title = 'Asks for Slack alerts'");
    git("remote", "remove", "origin");
    await gtm.close();
  }
});
