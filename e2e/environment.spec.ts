// The environment (docs/specs/operating-environment.md, docs/adr/0055): several panes at once, narrowed
// by what's picked, made by a sentence, changed by hand and taken back, and standing authority said in
// words and read whole before the yes.
import { createServer, type Server } from "node:http";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { localDay } from "../src/core/dates.ts";
import { addressOf, createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey, signWant } from "../src/protocol/sign.ts";
import { startRepo } from "../src/truth/start.ts";
import { hashOf } from "../web/src/now/where.ts";
import { SEALING } from "../tests/sealing.ts";

const BASE = `http://127.0.0.1:${PORT}`;
let request: APIRequestContext;
let you: Client;
let mine: (space: string, act: string, input: Record<string, unknown>) => ReturnType<Client["say"]>;
let mail: Server;
let sent = 0;

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  for (const id of ["north", "south"]) {
    const dir = `${RUN_DIR}${id}`;
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/README.md`, "Ships boxes in a day.\n");
    execFileSync("git", ["init", "-q"], { cwd: dir });
    startRepo(dir, { draft: { name: id.charAt(0).toUpperCase() + id.slice(1), promise: "Boxes in a day.", buyer: "Shops", offer: "Boxes", audiences: [{ id: "shops", who: "Shops" }], claims: [{ id: "day", text: "Ships in a day", source: "README.md#in a day" }] } });
    expect((await request.post("/api/register", { data: { dir } })).ok()).toBe(true);
  }
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name: "You" } })).json()) as { token: string };
  you = createClient({ url: `${BASE}/tract/v0`, token, key: k.key.privateKey });
  mine = async (space, act, input) => {
    const want = { id: newId(), is: "want" as const, space, act, input };
    return you.say({ ...want, signed: await signWant(k.key.privateKey, want) });
  };
  for (const space of ["north", "south"]) for (const n of [1, 2, 3]) await mine(space, "goal", { goal: `Objective ${n} of ${space}` });
  // A stand-in for a mail tool, on this computer: nothing here reaches anyone.
  mail = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString()));
    req.on("end", () => {
      if (req.method !== "POST") return void res.writeHead(405).end();
      const m = JSON.parse(body) as { id?: number; method: string; params?: { protocolVersion?: string } };
      if (m.id === undefined) return void res.writeHead(202).end();
      const reply = (result: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
      if (m.method === "initialize") return void reply({ protocolVersion: m.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "mail", version: "1" } });
      if (m.method === "tools/list") return void reply({ tools: [{ name: "send_message", inputSchema: { type: "object" } }] });
      sent++;
      reply({ content: [{ type: "text", text: "sent" }] });
    });
  });
  await new Promise<void>((r) => mail.listen(0, "127.0.0.1", r));
  const port = (mail.address() as { port: number }).port;
  const [c] = await mine("~", "connect", { kind: "mcp", id: "mail", name: "Mail", url: `http://127.0.0.1:${port}/mcp`, maps: { send_message: { channel: "email", to: ["to"], says: ["text"] } } });
  if (c?.was !== "waiting") throw new Error(JSON.stringify(c));
  expect((await you.answer({ space: "~", at: c.at, digest: c.digest }, true)).was).toBe("done");
});
test.afterAll(async () => {
  mail?.close();
  await request.dispose();
});

test("the sentence makes three linked panes, and picking narrows the others until it's let go", async ({ page }) => {
  await page.goto("/#/?at=env%2Fpeople");
  const box = page.getByRole("textbox", { name: "Say what you're after" });
  await box.fill("a place to plan Q1: objectives beside the money and the people who replied");
  await box.press("Enter");
  await expect(page).toHaveURL(/workspace/);
  for (const name of ["Objectives", "Money", "People who replied"]) await expect(page.getByRole("region", { name })).toBeVisible();
  await expect(page.getByText(/Didn't read/)).toHaveCount(0);
  await page.getByRole("region", { name: "Objectives" }).getByRole("row").first().click();
  await expect(page.getByRole("button", { name: /^Stop narrowing/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Money" })).toContainText("Nothing on record ties these to");
  await page.getByRole("button", { name: /^Stop narrowing/ }).click();
  await expect(page.getByRole("region", { name: "Money" })).not.toContainText("Nothing on record ties these to");
});

test("many objectives are paused at once, kept picked in another form, and put back", async ({ page }) => {
  await page.goto("/#/?at=env%2Fwaiting");
  const say = page.getByRole("textbox", { name: "Say what you're after" });
  await say.fill("add the objectives");
  await say.press("Enter");
  const goals = page.getByRole("region", { name: "Objectives" });
  await goals.getByRole("checkbox", { name: "Pick Objective 1 of north" }).click();
  await goals.getByRole("checkbox", { name: "Pick Objective 1 of south" }).click();
  await goals.getByRole("button", { name: "Change Objectives" }).click();
  await page.getByRole("menuitem", { name: "Table" }).click();
  await expect(page.getByRole("region", { name: "With what's picked" })).toContainText("2 picked");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(goals.getByRole("row").filter({ hasText: "Paused" })).toHaveCount(2);
  await page.getByRole("button", { name: "Undo all" }).click();
  await expect(goals.getByRole("row").filter({ hasText: "Paused" })).toHaveCount(0);
});

test("a pane is added by words, taken away by hand, and both are undone", async ({ page }) => {
  await page.goto("/#/?at=env%2Fwaiting");
  await expect(page.getByRole("region", { name: "Waiting on you" })).toBeVisible();
  const box = page.getByRole("textbox", { name: "Say what you're after" });
  await box.fill("add the objectives");
  await box.press("Enter");
  await expect(page.getByRole("region", { name: "Objectives" })).toBeVisible();
  await page.getByRole("button", { name: "Take away Work" }).click({ force: true });
  await expect(page.getByRole("region", { name: "Work" })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo your last change" }).click();
  await expect(page.getByRole("region", { name: "Work" })).toBeVisible();
  // Changed by hand, it can be kept, and then it's in the list.
  await page.getByRole("button", { name: "Keep this" }).click();
  await expect(page).toHaveURL(/workspace/);
  await expect(page.getByRole("region", { name: "Objectives" })).toBeVisible();
});

test("authority starts from a sentence, is read whole before the yes, and ending it takes two presses", async ({ page }) => {
  await page.goto("/#/agents");
  await page.getByRole("button", { name: "Give authority", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "What may happen without you?" }).fill("Mail up to 5 a day for two weeks");
  await expect(sheet.getByRole("button", { name: "Mail", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByRole("spinbutton", { name: "Times" })).toHaveValue("5");
  // Businesses are found, not read down a wall of boxes.
  await sheet.getByRole("searchbox", { name: "Find a business" }).fill("nor");
  await sheet.getByRole("searchbox", { name: "Find a business" }).press("Enter");
  await expect(sheet.getByRole("button", { name: "Remove North" })).toBeVisible();
  await sheet.getByRole("button", { name: "Read what will happen" }).click();
  await expect(sheet).toContainText("may do these");
  // Nothing is given by asking.
  expect((await you.look({ kind: "authority" })).groups[0]?.things ?? []).toHaveLength(0);
  await sheet.getByRole("button", { name: "Yes" }).click();
  await expect.poll(async () => (await you.look({ kind: "authority" })).groups[0]?.things.length).toBe(1);
  expect(sent).toBe(0);
  await expect(sheet).toHaveCount(0);
  await page.getByRole("region", { name: "What runs without you" }).getByRole("listitem").filter({ hasText: "North" }).getByRole("button").click();
  await page.getByRole("button", { name: "End this authority" }).click();
  await page.getByRole("button", { name: "End it now" }).click();
  await expect.poll(async () => (await you.look({ kind: "authority" })).groups[0]?.things[0]?.state?.id).toBe("ended");
  // Over, it's still there to read.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "What runs without you" }).getByRole("listitem").filter({ hasText: "North" })).toContainText("Ended");
});

test("a business taught what to keep has it in panes, added to by hand, and one kit is in one house", async ({ page }) => {
  expect((await mine("north", "pack", { pack: SEALING }))[0]?.was).toBe("done");
  const saw = (kind: string, key: string, name: string, fields: Record<string, string | number | boolean> = {}) => ({ id: newId(), space: "north", is: "saw" as const, from: "seen by me", record: { kind: `sealing.example/${kind}`, key, name, fields } });
  for (const r of await you.say(saw("kit", "k1", "Kit 1"), saw("kit", "k2", "Kit 2"), saw("trial", "h1", "House 1", { kit: "k1" }))) expect(r.was).toBe("kept");
  await page.goto("/#/in/north?at=env%2Fpeople");
  const box = page.getByRole("textbox", { name: "Say what you're after" });
  await box.fill("kits and house checks as a table");
  await box.press("Enter");
  const [kits, checks] = [page.getByRole("region", { name: "Kits" }), page.getByRole("region", { name: "House checks" })];
  await expect(kits.getByRole("row", { name: /Kit 1/ })).toContainText("At a house");
  await checks.getByRole("button", { name: "Add a house check" }).click();
  await checks.getByLabel("Name", { exact: true }).fill("House 2");
  await checks.getByLabel("Kit", { exact: true }).selectOption({ label: "Kit 1, at a house" });
  await checks.getByRole("button", { name: "Keep it" }).click();
  await expect(checks.getByRole("alert")).toContainText("already held by House 1");
  await checks.getByLabel("Kit", { exact: true }).selectOption({ label: "Kit 2, free" });
  await checks.getByRole("button", { name: "Keep it" }).click();
  await expect(checks.getByRole("row", { name: /House 2/ })).toContainText("Planned");
  await expect(kits.getByRole("row", { name: /Kit 2/ })).toContainText("At a house");
  // Its own page has a link that opens it.
  await page.goto(`/${hashOf(addressOf("north", "sealing.example/trial", "h1"))}`);
  await expect(page.getByText("House 1").first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Add what you read" }).click();
  await page.getByLabel("Kit came back").fill(localDay());
  await page.screenshot({ path: "test-results/record-phone.png" });
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByText("Kit is back").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/record-phone-after.png" });
});

test("on a phone there's one pane at a time and nothing runs off the side", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const start of ["approaches", "bets", "people", "channel", "waiting"]) {
    await page.goto(`/#/?at=env%2F${start}`);
    await expect(page.getByRole("tablist", { name: "Panes" })).toBeVisible();
    await expect(page.locator("[data-surface]:visible")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
  // What's gone lands somewhere that does its job.
  for (const [was, now] of [["/#/?at=work&kind=goal", /#\/$/], ["/#/?at=env%2Fstand", /#\/$/], ["/#/in/north?at=env%2Fstand", /#\/in\/north$/], ["/#/in/north?at=env%2Fauthority", /#\/agents$/]] as const) {
    await page.goto(was);
    await expect(page, was).toHaveURL(now);
  }
});
