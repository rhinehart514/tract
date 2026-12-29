// The workspace (docs/adr/0043): a business opens on it, a person changes it by hand and by key, and an
// agent changes it from outside while they watch.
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
const input = (page: Page) => page.getByRole("combobox", { name: "Ask, find or do" });
// What the input offers. Cards hold lists of their own, so it's asked for by name.
const meant = (page: Page) => page.getByRole("listbox", { name: "What that could mean" }).getByRole("option").first();
const open = async (page: Page, hash = "/#/in/acme") => {
  await page.goto(hash);
  await expect(card(page, "ideas")).toBeVisible();
};
const shot = (page: Page, name: string) => page.screenshot({ path: `${RUN_DIR}workspace-${name}.png` });
const clean = async (page: Page) => {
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

test("before anything has happened, a business offers ways to begin", async ({ page }) => {
  await page.goto("/#/in/acme");
  await expect(page.getByRole("list", { name: "Start with" }).getByRole("button").first()).toBeVisible();
  await expect(card(page, "loops")).toHaveCount(0);
  // Arranged by somebody, everything in it is there whether or not it holds anything yet.
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ drop: "numbers" }, { set: { id: "ideas", fold: false } }, { set: { id: "work", w: 6, fold: false } }, { set: { id: "loops", w: 6, fold: false } }] } });
  await expect(card(page, "loops")).toBeVisible();
});

test("a business opens on its workspace, and the rail opens its workspaces", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Acme");
  for (const id of ["ideas", "waiting", "work", "loops"]) await expect(card(page, id)).toBeVisible();
  const rail = page.getByRole("complementary", { name: "Businesses" });
  await expect(rail.getByRole("link", { name: "Main" })).toHaveAttribute("aria-current", "page");
  await page.waitForTimeout(400);
  await shot(page, "rest");
  await clean(page);
  await page.keyboard.press("[");
  await expect(rail).toBeHidden();
  await page.keyboard.press("[");
  await expect(rail).toBeVisible();
  // All of it is still a place of its own, and Back comes home.
  await rail.getByRole("link", { name: "All of it" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Acme");
  await page.goBack();
  await expect(card(page, "ideas")).toBeVisible();
});

test("a surface is added from the input, and undone", async ({ page }) => {
  await open(page);
  await expect(card(page, "waiting").getByRole("option").first()).toBeVisible();
  await input(page).fill("add a note");
  await expect(meant(page)).toContainText("Add page of notes");
  await page.keyboard.press("Enter");
  await expect.poll(() => order()).toContain("notes");
  await expect(card(page, "notes")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(card(page, "notes")).toHaveCount(0);
  await expect.poll(() => order()).not.toContain("notes");
});

test("a card is dragged by its head, resized by its edge, and each undone", async ({ page }) => {
  await open(page);
  await page.waitForTimeout(300);
  const from = await box(page, "loops");
  const to = await box(page, "ideas");
  await page.mouse.move(from.x + 60, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 40, to.y + 60, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => order()).toEqual(["loops", "ideas", "waiting", "work"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => order()).toEqual(["ideas", "waiting", "work", "loops"]);

  await page.waitForTimeout(400);
  await page.getByRole("main").evaluate((e) => e.scrollTo(0, e.scrollHeight));
  const before = await box(page, "work");
  await page.mouse.move(before.x + before.width - 3, before.y + 90);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width + 200, before.y + 90, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await surfaces()).find((s) => s.id === "work")?.w).toBeGreaterThan(6);
  await expect.poll(async () => (await box(page, "work")).width).toBeGreaterThan(before.width + 100);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await surfaces()).find((s) => s.id === "work")?.w).toBe(6);
});

test("what has nothing for anyone folds itself under the rest, and opens where it's dropped", async ({ page }) => {
  const set = (fold: false | null) => bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: ["ideas", "work", "loops"].map((id) => ({ set: { id, fold } })) } });
  await set(null);
  await open(page);
  await expect(card(page, "loops")).toContainText("Nothing runs by itself yet.");
  await expect(card(page, "waiting").getByRole("option").first()).toBeVisible();
  await expect.poll(async () => (await box(page, "loops")).height).toBeLessThan(100);
  await page.waitForTimeout(400);
  const [from, to] = [await box(page, "loops"), await box(page, "waiting")];
  await page.mouse.move(from.x + 60, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 40, to.y + 60, { steps: 12 });
  await page.mouse.up();
  await expect(card(page, "loops").getByRole("button", { name: /^Fold / })).toHaveCount(1);
  await expect.poll(async () => ((o) => o.indexOf("loops") < o.indexOf("waiting"))(await order())).toBe(true);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => order()).toEqual(["ideas", "waiting", "work", "loops"]);
  await set(false);
});

test("by keys alone: move, rename, full screen, pick two and compare", async ({ page }) => {
  await open(page);
  await card(page, "ideas").focus();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "waiting")).toBeFocused();
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(async () => (await order())[0]).toBe("waiting");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await order())[0]).toBe("ideas");
  await card(page, "waiting").focus();
  await page.keyboard.press("f");
  await expect.poll(async () => (await box(page, "waiting")).width).toBeGreaterThan(700);
  await page.keyboard.press("Escape");
  await card(page, "waiting").getByRole("heading", { level: 2 }).dblclick();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Yours to decide");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await surfaces()).find((s) => s.id === "waiting")?.name).toBe("Yours to decide");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await card(page, "work").focus();
  await page.keyboard.press(" ");
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "loops")).toBeFocused();
  await page.keyboard.press("Shift+ ");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "2 picked" })).toBeVisible();
  await shot(page, "picked");
  await page.keyboard.press("c");
  await expect.poll(async () => (await surfaces()).some((s) => s.shows === "compare")).toBe(true);
  await expect(page.locator("[data-surface]")).toHaveCount(5);
  await clean(page);
});

test("a card is taken away and put back", async ({ page }) => {
  await open(page);
  await card(page, "loops").focus();
  await page.keyboard.press("Backspace");
  await expect(card(page, "loops")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(card(page, "loops")).toBeVisible();
});

test("said plainly, it's done here and undone, with no agent", async ({ page }) => {
  await bot.say({ id: newId(), space: "acme", is: "want", act: "arrange", on: "acme/workspace/main", input: { ops: [{ put: { id: "sums", shows: "model", name: "What it takes", model: { months: 12, inputs: [{ id: "shops", name: "Shops asked", value: 20, min: 5, max: 60 }, { id: "price", name: "Price of a box", value: 42, min: 25, max: 70, unit: "$" }], outputs: [{ id: "in", name: "Comes in", is: "shops * price", unit: "$" }] } } }] } });
  await open(page);
  const price = page.getByRole("textbox", { name: "Price of a box value" });
  await input(page).fill("what if we charged 60");
  await expect(meant(page)).toHaveText("Price of a box: $42 to $60");
  await page.keyboard.press("Enter");
  await expect(price).toHaveValue("$60");
  await expect(card(page, "sums")).toBeInViewport();
  // The slider still has the keyboard after a drag, and undo still undoes.
  const slider = page.getByRole("slider", { name: "Shops asked" });
  await slider.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  const b = await slider.boundingBox();
  if (!b) throw new Error("no slider");
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.8, b.y + b.height / 2, { steps: 6 });
  await page.mouse.up();
  const shops = page.getByRole("textbox", { name: "Shops asked value" });
  await expect(shops).not.toHaveValue("20");
  await page.waitForTimeout(400);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(shops).toHaveValue("20");
  await expect(price).toHaveValue("$60");
  await card(page, "sums").getByRole("button", { name: "Keep" }).click();
  await expect(card(page, "sums").getByRole("button", { name: "Keep" })).toHaveCount(0);
  await expect(price).toHaveValue("$60");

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
  await expect(card(page, "pricing").locator('[data-agent="Claude"]')).toBeVisible();
  await expect(page.getByRole("list", { name: "Agents here" })).toContainText("Claude");
  await page.waitForTimeout(400);
  await shot(page, "agent");
  // What changed is kept a press away, not beside everything all the time.
  await expect(page.getByRole("complementary", { name: "Inspector" })).toHaveCount(0);
  await page.getByRole("button", { name: "Inspector", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toContainText("Added “Pricing, three ways”.");
});

test("a file dropped anywhere becomes rows, and says what it comes to when it's folded", async ({ page }) => {
  await open(page);
  const data = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File(["Customer,Spent\nAnn,$1200\nBo,$300\n"], "customers.csv", { type: "text/csv" }));
    return d;
  });
  const sheet = page.locator("[data-surface]", { hasText: "customers.csv" });
  for (const type of ["dragenter", "dragover", "drop"]) await card(page, "ideas").dispatchEvent(type, { dataTransfer: data });
  await expect(sheet.getByRole("option", { name: /Ann/ })).toBeVisible();
  // Nothing in it has a state, so no column is spent on one.
  await expect(sheet.getByRole("button", { name: "Sort by State" })).toHaveCount(0);
  await page.getByRole("button", { name: /^At a glance/ }).click();
  await expect(sheet).toContainText("2 rows. Spent: $1,500 in all, $750 in the middle.");
  await expect(sheet.getByRole("option")).toHaveCount(0);
  await shot(page, "glance");
  await clean(page);
  await page.getByRole("button", { name: /^At a glance/ }).click();
  await expect(sheet.getByRole("option", { name: /Ann/ })).toBeVisible();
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
  await page.getByLabel("Files to open here").setInputFiles([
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
  await card(page, "offer").getByRole("heading", { level: 2 }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Put it live" }).click();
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
  await card(page, "loops").focus();
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(page.getByRole("button", { name: "Not saved yet" })).toBeVisible();
  const was = await order();
  await shot(page, "offline");
  await page.unroute("**/tract/v0/say");
  await expect(page.getByRole("button", { name: "Not saved yet" })).toHaveCount(0);
  await expect.poll(() => order()).not.toEqual(was);
});

test("a sentence makes a workspace, which starts empty", async ({ page }) => {
  await open(page);
  await input(page).fill("a workspace for reaching schools");
  await expect(meant(page)).toContainText("New workspace: Reaching schools");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/workspace%2Freaching-schools/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reaching schools");
  await expect(page.getByRole("list", { name: "Start with" }).getByRole("button")).toHaveCount(5);
  await shot(page, "empty");
  await clean(page);
  // It's the one opened again from the business.
  await page.goto("/#/");
  await page.goto("/#/in/acme");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reaching schools");
  await page.goto("/#/in/acme?at=workspace%2Fnew");
  await expect(page.getByRole("combobox", { name: "What's it for?" })).toBeFocused();
});

test("an error says so and offers another try", async ({ page }) => {
  await page.route("**/tract/v0/look", (r) => r.fulfill({ status: 500, json: { code: "internal", says: "The store is busy." } }));
  await page.goto("/#/in/acme?at=workspace%2Fmain");
  await expect(page.getByText("The store is busy.").first()).toBeVisible();
  await shot(page, "error");
  await page.unroute("**/tract/v0/look");
  await page.getByRole("button", { name: "Try again" }).first().click();
  await expect(card(page, "ideas")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("one column, the rail a drawer, the input at the bottom", async ({ page }) => {
    await open(page, "/#/in/acme?at=workspace%2Fmain");
    await page.waitForTimeout(400);
    const [a, b] = [await box(page, "pricing"), await box(page, "ideas")];
    expect(a.width).toBeGreaterThan(340);
    expect(b.x).toBe(a.x);
    expect(b.y).toBeGreaterThan(a.y + a.height - 1);
    await expect(input(page)).toBeInViewport();
    await shot(page, "phone");
    await clean(page);
    await page.getByRole("button", { name: "Show the rail" }).tap();
    await expect(page.getByRole("dialog", { name: "Businesses" }).getByRole("link", { name: "Main" })).toBeVisible();
    await shot(page, "phone-rail");
    await page.keyboard.press("Escape");
    await card(page, "ideas").getByRole("heading", { level: 2 }).tap();
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
    await shot(page, "phone-picked");
  });
});
