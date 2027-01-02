// A workspace (docs/specs/business-lab.md): the instruments an intent put together, changed by hand, by
// key and by words, and by an agent from outside while a person watches.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { startRepo } from "../src/truth/start.ts";

const BASE = `http://127.0.0.1:${PORT}`;
let bot: Client;

const surfaces = async (ws = "main") => (((await bot.look({ at: `acme/workspace/${ws}` })).thing?.data as { surfaces: { id: string; name: string; w?: number; h?: number; shows: string }[] }).surfaces);
const order = async (ws = "main") => (await surfaces(ws)).map((s) => s.id);
const card = (page: Page, id: string) => page.locator(`[data-surface="${id}"]`);
const box = async (page: Page, id: string) => {
  const b = await card(page, id).boundingBox();
  if (!b) throw new Error(`no ${id}`);
  return b;
};
const input = (page: Page) => page.getByRole("textbox", { name: "Say what you're after" });
// What Enter will do, said over the box.
const meant = (page: Page) => page.getByRole("region", { name: "Ask or do" });
const MAIN = "/#/in/acme?at=workspace%2Fmain";
const open = async (page: Page, hash = MAIN) => {
  await page.goto(hash);
  await expect(card(page, "ideas")).toBeVisible();
};
const shot = (page: Page, name: string) => page.screenshot({ path: `${RUN_DIR}workspace-${name}.png` });
const clean = async (page: Page) => {
  // What's still fading in is looked at once it's there.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ").slice(0, 300)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  const dir = `${RUN_DIR}acme`;
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/README.md`, "Ships boxes in a day.\n");
    execFileSync("git", ["init", "-q"], { cwd: dir });
    startRepo(dir, { draft: { name: "Acme", promise: "Boxes in a day.", buyer: "Shops", offer: "Boxes", audiences: [{ id: "shops", who: "Shops" }], claims: [{ id: "day", text: "Ships in a day", source: "README.md#in a day" }] } });
  }
  expect((await request.post("/api/register", { data: { dir } })).ok()).toBe(true);
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([]));
  const { token } = await gtm.statements.addKey({ name: "Claude", is: "agent" });
  await gtm.close();
  bot = createClient({ url: `${BASE}/tract/v0`, token });
  await request.delete("/api/products/tract");
});

test("a business with nothing on record still offers ways to begin", async ({ page }) => {
  await page.goto("/#/in/acme");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Acme");
  await page.getByRole("button", { name: "Find anything" }).first().click();
  await page.getByRole("combobox", { name: "Find anything" }).fill("set a goal");
  await page.getByRole("option", { name: /^Set a goal/ }).click();
  await expect(page.getByRole("form", { name: "Set a goal" })).toBeVisible();
  // Arranged by somebody, everything in it is there whether or not it holds anything yet.
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ drop: "numbers" }, { set: { id: "ideas", fold: false } }, { set: { id: "work", w: 6, fold: false } }, { set: { id: "loops", w: 6, fold: false } }] } });
  await open(page);
  await expect(card(page, "loops")).toBeVisible();
});

test("a workspace shows its instruments under the business's name", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Acme");
  for (const id of ["ideas", "waiting", "work", "loops"]) await expect(card(page, id)).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "rest");
  await clean(page);
});

test("a surface is added from the input, and undone", async ({ page }) => {
  await open(page);
  await input(page).fill("add a note");
  await expect(meant(page)).toContainText("Add page of notes");
  await page.keyboard.press("Enter");
  await expect.poll(() => order()).toContain("page-of-notes");
  await expect(card(page, "page-of-notes")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(card(page, "page-of-notes")).toHaveCount(0);
  await expect.poll(() => order()).not.toContain("page-of-notes");
});

test("a card is dragged by its grip, resized by its edge, and each undone", async ({ page }) => {
  // Tall enough that where it's from and where it's going are both on screen.
  await page.setViewportSize({ width: 1440, height: 2400 });
  await open(page);
  await page.waitForTimeout(300);
  await card(page, "loops").scrollIntoViewIfNeeded();
  await card(page, "loops").hover();
  const grip = await card(page, "loops").getByRole("button", { name: /^Move / }).boundingBox();
  if (!grip) throw new Error("no grip");
  const to = await box(page, "ideas");
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 40, to.y + 8, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => ((o) => o.indexOf("loops") < o.indexOf("waiting"))(await order())).toBe(true);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => order()).toEqual(["ideas", "waiting", "work", "loops"]);

  await page.waitForTimeout(400);
  await page.getByRole("main").evaluate((e) => e.scrollTo(0, e.scrollHeight));
  const before = await box(page, "work");
  await page.mouse.move(before.x + before.width - 3, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width + 700, before.y + before.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await surfaces()).find((s) => s.id === "work")?.w).toBeGreaterThan(6);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await surfaces()).find((s) => s.id === "work")?.w).toBe(6);
});

test("by keys alone: move, pick two and compare", async ({ page }) => {
  await open(page);
  await card(page, "waiting").getByRole("button", { name: /^Move / }).focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await order())[0]).toBe("waiting");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await order())[0]).toBe("ideas");

  await card(page, "work").getByRole("heading", { level: 2 }).getByRole("button").focus();
  await page.keyboard.press("Enter");
  await card(page, "loops").getByRole("heading", { level: 2 }).getByRole("button").focus();
  await page.keyboard.press("Shift+Enter");
  await expect(meant(page)).toContainText("2 picked");
  await shot(page, "picked");
  await meant(page).getByRole("button", { name: "Compare" }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await surfaces()).some((s) => s.shows === "compare")).toBe(true);
  await expect(page.locator("[data-surface]")).toHaveCount(5);
  await clean(page);
});

test("a card is taken away and put back", async ({ page }) => {
  await open(page);
  await card(page, "loops").getByRole("button", { name: /^Take away / }).focus();
  await page.keyboard.press("Enter");
  await expect(card(page, "loops")).toHaveCount(0);
  await expect(meant(page)).toContainText("⌘Z puts it back.");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(card(page, "loops")).toBeVisible();
});

test("said plainly, it's done here and undone, with no agent", async ({ page }) => {
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ put: { id: "sums", shows: "model", name: "What it takes", model: { months: 12, inputs: [{ id: "shops", name: "Shops asked", value: 20, min: 5, max: 60 }, { id: "price", name: "Price of a box", value: 42, min: 25, max: 70, unit: "$" }], outputs: [{ id: "in", name: "Comes in", is: "shops * price", unit: "$" }] } } }] } });
  await open(page);
  const price = page.getByRole("slider", { name: "Price of a box" });
  await input(page).fill("what if we charged 60");
  await expect(meant(page)).toContainText("Price of a box: $42 to $60");
  await page.keyboard.press("Enter");
  await expect(price).toHaveValue("60");
  await expect(card(page, "sums")).toBeInViewport();
  // The slider still has the keyboard after a drag, and undo still undoes.
  const shops = page.getByRole("slider", { name: "Shops asked" });
  await shops.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  const b = await shops.boundingBox();
  if (!b) throw new Error("no slider");
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.8, b.y + b.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(shops).not.toHaveValue("20");
  await page.waitForTimeout(400);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(shops).toHaveValue("20");
  await expect(price).toHaveValue("60");

  await input(page).fill("delete what it takes");
  await page.keyboard.press("Enter");
  await expect(card(page, "sums")).toHaveCount(0);
  await input(page).fill("undo that");
  await page.keyboard.press("Enter");
  await expect(card(page, "sums")).toBeVisible();
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ drop: "sums" }] } });
});

test("an agent builds while a person watches", async ({ page }) => {
  await open(page);
  const [r] = await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ put: { id: "pricing", shows: "document", name: "Pricing, three ways", text: "# Pricing\n\nPer box, per month, or per shop." }, after: null }] } });
  expect(r?.was).toBe("done");
  await expect(card(page, "pricing")).toBeVisible();
  await expect(card(page, "pricing")).toContainText("Claude just changed this");
  await page.waitForTimeout(400);
  await shot(page, "agent");
});

test("a file dropped anywhere becomes rows", async ({ page }) => {
  await open(page);
  const data = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File(["Customer,Spent\nAnn,$1200\nBo,$300\n"], "customers.csv", { type: "text/csv" }));
    return d;
  });
  const sheet = page.locator("[data-surface]", { hasText: "customers.csv" });
  for (const type of ["dragenter", "dragover", "drop"]) await card(page, "ideas").dispatchEvent(type, { dataTransfer: data });
  await expect(sheet.getByText("Ann").first()).toBeVisible();
  await shot(page, "dropped");
  await clean(page);
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ drop: "customers-csv" }] } });
});

// A zip with nothing squeezed, which is all an Office file is.
const zipOf = (files: Record<string, string>): Buffer => {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const [n, body] = [Buffer.from(name), Buffer.from(text)];
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(body.length, 22);
    head.writeUInt16LE(n.length, 26);
    const row = Buffer.alloc(46);
    row.writeUInt32LE(0x02014b50, 0);
    row.writeUInt32LE(body.length, 20);
    row.writeUInt32LE(body.length, 24);
    row.writeUInt16LE(n.length, 28);
    row.writeUInt32LE(at, 42);
    parts.push(head, n, body);
    index.push(row, n);
    at += 30 + n.length + body.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
};
test("files as people really have them all come in, and one that can't be read is named", async ({ page }) => {
  await open(page);
  const words = (t: string) => `<c t="inlineStr"><is><t>${t}</t></is></c>`;
  // No cell says where it is, a title stands over the headers, and the money is in euros.
  const xlsx = zipOf({
    "xl/workbook.xml": '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Q3" r:id="a"/><sheet name="Old" state="veryHidden" r:id="a"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="a" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/styles.xml": '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="[$€-407]#,##0.00"/><numFmt numFmtId="171" formatCode="h:mm"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>',
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row>${words("Third quarter")}</row><row>${words("Buyer")}${words("Paid")}${words("Opens")}${words("Note")}</row><row>${words("Zoe")}<c s="1"><v>1200.5</v></c><c s="2"><v>0.5625</v></c></row><row>${words("Yan")}<c s="1"><v>99.5</v></c><c s="2"><v>0.375</v></c>${words("late")}</row></sheetData></worksheet>`,
  });
  const run = (t: string) => `<w:r><w:t>${t}</w:t></w:r>`;
  const docx = zipOf({ "word/document.xml": `<w:document xmlns:w="w" xmlns:mc="mc"><w:body><w:p>${run("Outside the box.")}<w:r><mc:AlternateContent><mc:Choice><w:txbxContent><w:p>${run("Inside the box.")}</w:p></w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent><w:p>${run("Inside the box.")}</w:p></w:txbxContent></mc:Fallback></mc:AlternateContent></w:r></w:p></w:body></w:document>` });
  const email = `<table>${"<tr><td>One of many lines</td></tr>".repeat(8)}</table><div>Pay by Friday</div><ul><li><p>Bring boots</p></li></ul>`;
  await page.getByLabel("Bring a file").setInputFiles([
    { name: "quarter.xlsx", mimeType: "", buffer: xlsx },
    { name: "locked.xlsx", mimeType: "", buffer: Buffer.from("d0cf11e0a1b11ae10000", "hex") },
    { name: "boxes.docx", mimeType: "", buffer: docx },
    { name: "note.html", mimeType: "text/html", buffer: Buffer.from(email) },
    { name: "montreal.csv", mimeType: "text/csv", buffer: Buffer.from("Name,City\nJosé,Montréal\nAna,Erie\n", "latin1") },
  ]);
  await expect(page.getByText(/locked\.xlsx: It's locked with a password/).first()).toBeVisible();
  const from = async (id: string) => (await bot.look({ at: "acme", kind: "item", where: [{ field: "from", is: id }], limit: 50 })).groups[0]?.things ?? [];
  expect((await from("quarter")).map((t) => [t.name, ...(t.values ?? []).map((v) => `${String(v.value)}${v.unit ?? ""}`)])).toEqual([["Zoe", "1200.5€", "13:30"], ["Yan", "99.5€", "09:00", "late"]]);
  expect((await from("boxes")).map((t) => t.name)).toEqual(["Outside the box.", "Inside the box."]);
  expect((await from("note")).map((t) => t.name).slice(-2)).toEqual(["Pay by Friday", "Bring boots"]);
  expect((await from("montreal")).map((t) => t.name)).toEqual(["José", "Ana"]);
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: ["quarter-xlsx", "boxes-docx", "note-html", "montreal-csv"].map((drop) => ({ drop })) } });
});

test("a page made here is put live from here, once it has said what that means", async ({ page }) => {
  await open(page);
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ put: { id: "offer", shows: "preview", name: "Holiday page", html: "<h1>A dozen for the holidays</h1><a href='https://example.com/order'>Reserve a box</a>" }, after: null }] } });
  await card(page, "offer").getByRole("heading", { level: 2 }).getByRole("button").click();
  await meant(page).getByRole("button", { name: "Do", exact: true }).click();
  await meant(page).getByRole("button", { name: "Put it live" }).click();
  await expect(page.getByRole("textbox", { name: "Name in its address" })).toHaveValue("acme-holiday-page");
  await shot(page, "go-live");
  await clean(page);
  // The first press only says what a yes would do: nothing leaves on a form alone.
  await page.locator("form").getByRole("button", { name: "Put it live" }).click();
  await expect(page.getByText(/GitHub doesn't allow a shop/).first()).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "go-live-plan");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ drop: "offer" }] } });
});

test("a change that can't be said waits, and says so", async ({ page }) => {
  await open(page);
  await page.route("**/tract/v0/say", (r) => r.abort());
  await card(page, "loops").getByRole("button", { name: /^Move / }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("main").getByText(/^Not saved yet/)).toBeVisible();
  const was = await order();
  await shot(page, "offline");
  await page.unroute("**/tract/v0/say");
  await expect(page.getByText(/^Not saved yet/)).toHaveCount(0);
  await expect.poll(() => order()).not.toEqual(was);
});

test("a sentence makes a workspace of its own", async ({ page }) => {
  await open(page);
  await input(page).fill("reach more schools");
  await expect(meant(page)).toContainText("Puts together");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/workspace%2F(?!main)/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/reach more schools/i);
  await shot(page, "composed");
  await clean(page);
});

test("an error says so and offers another try", async ({ page }) => {
  await page.route("**/tract/v0/look", (r) => r.fulfill({ status: 500, json: { code: "internal", says: "The store is busy." } }));
  await page.goto(MAIN);
  await expect(page.getByText("The store is busy.").first()).toBeVisible();
  await shot(page, "error");
  await page.unroute("**/tract/v0/look");
  await page.getByRole("button", { name: "Try again" }).first().click();
  await expect(card(page, "ideas")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("one pane at a time, a tab for each, the input at the bottom", async ({ page }) => {
    await page.goto(MAIN);
    const tabs = page.getByRole("tablist", { name: "Panes" });
    const pricing = (await card(page, "pricing").getAttribute("aria-label")) ?? "";
    await tabs.getByRole("tab", { name: pricing }).tap();
    await expect(card(page, "pricing")).toBeVisible();
    await expect(card(page, "ideas")).toBeHidden();
    expect((await box(page, "pricing")).width).toBeGreaterThan(340);
    await expect(input(page)).toBeInViewport();
    await shot(page, "phone");
    await clean(page);
    const ideas = (await card(page, "ideas").getAttribute("aria-label")) ?? "";
    await tabs.getByRole("tab", { name: ideas }).tap();
    await expect(card(page, "pricing")).toBeHidden();
    await card(page, "ideas").getByRole("heading", { level: 2 }).getByRole("button").tap();
    await expect(meant(page).getByRole("button", { name: "Ask", exact: true })).toBeVisible();
    await shot(page, "phone-picked");
  });
});
