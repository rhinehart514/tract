// The canvas of real things (docs/architecture.md, step 9): sentences on a page that state a fact,
// the proof under each, page pictures kept like evidence, rivals' changes, where you put things, and
// the yes only you can give asked for again after 90 days.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { RECONFIRM_DAYS, rankItems, reconfirmDue, reconfirmItem } from "../src/core/decide.ts";
import { claimSentences, pageChanges, proofOf, sentencesOf } from "../src/core/things.ts";
import type { Claim } from "../src/core/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import type { WorkspaceStore } from "../src/core/store.ts";
import { createShots, NO_BROWSER } from "../src/signal/shots.ts";
import { updateDoc } from "../src/truth/files.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

const fact = (id: string, text: string, o: Partial<Claim> = {}): Claim => ({ id, text, anchor: null, status: "verified", confirmedExcerpt: null, currentExcerpt: null, kind: "fact", ...o });

describe("sentences that state a fact", () => {
  const claims = [
    fact("price", "Pro costs $49 a month", { anchor: { kind: "file", raw: "src/billing.ts", path: "src/billing.ts" } }),
    fact("owner", "Nothing goes live without the owner's yes on the exact version they saw", { anchor: { kind: "file", raw: "DECISIONS.md", path: "DECISIONS.md" } }),
    fact("held", "Agencies will pay", { kind: "belief" }),
  ];
  const page = "Strelva pricing\nApprovals for agencies\nPro is $49 a month. Cancel any time.\nThe owner says yes on the exact version they saw, and nothing goes live without it.\nPro is $49 a month.\nMenu";

  it("splits a page into the sentences a reader meets, once each", () => {
    expect(sentencesOf(page)).toEqual(["Approvals for agencies", "Pro is $49 a month.", "Cancel any time.", "The owner says yes on the exact version they saw, and nothing goes live without it."].filter((s) => s.length >= 16));
  });

  it("lists each sentence that states a fact, by figure or by most of its words, first place only", () => {
    expect(claimSentences(page, claims)).toEqual([
      { text: "Pro is $49 a month.", claims: ["price"] },
      { text: "The owner says yes on the exact version they saw, and nothing goes live without it.", claims: ["owner"] },
    ]);
    // Beliefs aren't facts a page states.
    expect(claimSentences("Agencies will pay for it, we think.", claims)).toEqual([]);
  });

  it("says what proves each one, honestly", () => {
    expect(proofOf(fact("a", "x", { anchor: { kind: "lines", raw: "a.ts#L3", path: "a.ts", from: 3, to: 4 }, confirmedOn: "2026-12-03T10:00:00Z" }))).toMatchObject({ state: "code", where: "a.ts:3", says: "Confirmed Dec 3" });
    expect(proofOf(fact("b", "x", { status: "unverified", anchor: { kind: "file", raw: "llms.txt", path: "llms.txt" } }))).toMatchObject({ state: "docs", says: "Only your docs say it. Is it true?" });
    expect(proofOf(fact("c", "x", { status: "stale", anchor: { kind: "file", raw: "a.ts", path: "a.ts" } })).state).toBe("stale");
    expect(proofOf(fact("d", "x", { anchor: { kind: "url", raw: "https://x.dev", url: "https://x.dev" }, unchecked: "the page didn't answer" }))).toMatchObject({ state: "unchecked" });
    expect(proofOf(fact("e", "x")).state).toBe("none");
  });

  it("names what a rival's page gained and lost, longest first", () => {
    expect(pageChanges("Home\nPlans from $259\nCall us", "Home\nPlans from $199 a month\nCall us\nNew: a free trial")).toEqual({ added: ["Plans from $199 a month", "New: a free trial"], removed: ["Plans from $259"] });
  });
});

describe("a yes only you can give, asked again", () => {
  const docs = fact("review", "Every kit includes a person reviewing the recordings", { anchor: { kind: "file", raw: "llms.txt", path: "llms.txt" }, confirmedOn: "2026-09-01T12:00:00Z" });
  it("is due after 90 days for a fact only your docs back, never for one the code proves", () => {
    expect(RECONFIRM_DAYS).toBe(90);
    expect(reconfirmDue(docs, "2026-11-29")).toBeNull();
    expect(reconfirmDue(docs, "2026-11-30")).toBe(90);
    expect(reconfirmDue({ ...docs, anchor: { kind: "file", raw: "a.php", path: "a.php" } }, "2027-06-01")).toBeNull();
    expect(reconfirmDue({ ...docs, status: "unverified" }, "2027-06-01")).toBeNull();
  });
  it("ranks below a yes never given and above telling people what shipped", () => {
    const again = reconfirmItem(docs, 96);
    expect(again).toMatchObject({ id: "fact-again-review", kind: "fact", ref: { claim: "review" } });
    const order = rankItems([{ id: "ship", kind: "ship", title: "", sub: "", ref: null }, again, { id: "fact-x", kind: "fact", title: "", sub: "", ref: null }], null).map((t) => t.id);
    expect(order).toEqual(["fact-x", "fact-again-review", "ship"]);
  });
});

describe("page pictures", () => {
  let raw: WorkspaceStore;
  beforeEach(async () => {
    raw = await memoryStore();
  });
  afterEach(async () => raw.close());

  it("are kept once per snapshot, never changed, and say why when there's no browser", async () => {
    await raw.run("insert into evidence (hash, kind, source, captured_at, content, summary, meta, untrusted, product) values ('h', 'page', 'https://x.dev', 'now', 'x', '', '{}', 1, '')");
    const ev = Number((await raw.one("select id from evidence"))?.id);
    let taken = 0;
    const shots = createShots(raw, async () => {
      taken++;
      return { data: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), width: 1280, height: 800 };
    });
    const s = await shots.take("https://x.dev", ev);
    expect(s).toMatchObject({ url: "https://x.dev", evidenceId: ev, width: 1280 });
    await shots.take("https://x.dev", ev);
    expect(taken).toBe(1);
    expect((await shots.image(s?.id ?? 0))?.data).toEqual(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    await expect(raw.run("update page_shots set width = 1")).rejects.toThrow(/never changed/);
    await expect(raw.run("delete from page_shots")).rejects.toThrow(/never changed/);

    const none = createShots(raw, null);
    expect(await none.take("https://x.dev", ev)).toBeNull();
    expect(none.problem()).toBe(NO_BROWSER);
    await raw.run("insert into evidence (hash, kind, source, captured_at, content, summary, meta, untrusted, product) values ('h2', 'page', 'https://y.dev', 'now', 'y', '', '{}', 1, '')");
    const ev2 = Number((await raw.one("select id from evidence where hash = 'h2'"))?.id);
    const broken = createShots(raw, () => Promise.reject(new Error("net::ERR_NAME_NOT_RESOLVED")));
    expect(await broken.take("https://y.dev", ev2)).toBeNull();
    expect(broken.problem("https://y.dev")).toMatch(/Couldn't take a picture of the page: net::ERR_NAME_NOT_RESOLVED/);
  });
});

describe("a product's real things", () => {
  let server: Server;
  let base = "";
  let body = "<p>Pro is $49 a month.</p>";
  let gtm: Gtm;
  let raw: WorkspaceStore;
  beforeEach(async () => {
    server = createServer((_, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<!doctype html><html><head><title>Pricing</title></head><body><main>${body}</main></body></html>`);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    raw = await memoryStore();
    gtm = await createGtm(raw, undefined, { freshMs: 0, timeoutMs: 2000, shoot: async () => ({ data: Buffer.from("jpeg"), width: 1280, height: 800 }) });
    const dir = mkdtempSync(join(tmpdir(), "tract-things-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const file = join(dir, "strelva.tract");
    writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", "product: th"));
    updateDoc(file, (d) => {
      d.facts.push({ id: "pro", says: "Pro costs $49 a month", proof: "DECISIONS.md" });
      for (const n of d.board.nodes) if (n.url) n.url = n.id === "home" ? `${base}/` : `${base}/rival`;
      d.board.nodes.push({ id: "rival-co", kind: "competitor", label: "Rival Co", status: "live", url: `${base}/rival` });
    });
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await new Promise((r) => server.close(r));
    await gtm.close();
  });

  it("shows each page with its picture and the sentences that state a fact, and keeps where you put them", async () => {
    await gtm.previews.refresh(`${base}/`);
    await gtm.previews.refresh(`${base}/rival`);
    body = "<p>Pro is $49 a month.</p><p>Now with a free trial for every agency.</p>";
    await gtm.previews.refresh(`${base}/rival`);
    // Pictures are taken in the background.
    for (let i = 0; i < 50 && !(await gtm.shots.latest(`${base}/`)); i++) await new Promise((r) => setTimeout(r, 20));
    const t = await gtm.things("th");
    const home = t.pages.find((p) => p.card === "home");
    expect(home?.sentences).toEqual([{ text: "Pro is $49 a month.", claims: ["pro"] }]);
    expect(home?.shot).toMatchObject({ width: 1280, height: 800 });
    expect(home?.snapshot?.title).toBe("Pricing");
    const rival = t.rivals.find((r) => r.id === "rival-co");
    expect(rival?.changed?.added).toEqual(["Now with a free trial for every agency."]);
    // A rival with no address says so instead of a page.
    expect(t.rivals.find((r) => r.id === "webflow-agencies")).toMatchObject({ url: null, snapshot: null });
    expect(t.unaddressed.map((u) => u.id)).toContain("guides");

    expect(await gtm.setThingsLayout("th", { home: [400, 20] })).toEqual({ home: [400, 20] });
    expect((await gtm.things("th")).layout).toEqual({ home: [400, 20] });
  });
});
