// Where people stand, from the portfolio home: the product row's quiet line ("3 asked · 1 paid")
// opens the list, grouped by stage, each person with the evidence behind it; and three asks a commit
// answered are one decision on the ranked list. Seeded the way an agent and a tool would, through
// the same store the server uses.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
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
    // Three asks a commit answered: one decision, not three finds.
    await expect(page.getByRole("list", { name: "Decisions, first things first" }).getByText("3 people asked for csv export. It shipped")).toBeVisible();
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
  } finally {
    await gtm.store.run("delete from signal_outcome_people where outcome in (select id from signal_outcomes where product = 'strelva' and source_ref like '%_e2e_%')");
    await gtm.store.run("delete from signal_outcomes where product = 'strelva' and source_ref like '%_e2e_%'");
    await gtm.store.run("delete from signal_outcome_people where outcome in (select id from signal_outcomes where product = 'strelva' and source = 'you' and kind = 'signup' and ref = 'launch-post')");
    await gtm.store.run("delete from signal_outcomes where product = 'strelva' and source = 'you' and kind = 'signup' and ref = 'launch-post'");
    await gtm.store.run("update signals set status = 'dismissed' where product = 'strelva' and title = 'Asks for CSV export'");
    await gtm.close();
  }
});
