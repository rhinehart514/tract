// What the product is and could become (docs/adr/0032): only a person's yes sets the mission and the line,
// every agent starts from them, and a branch can be a different version of the product.

import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { NOTHING_YET, productLine, readBecoming, type BecomingContext, type BecomingRead } from "../src/core/becoming.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { findTract, mergeTractTexts, readDoc } from "../src/truth/files.ts";

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
let gtm: Gtm;
let dir: string;
const P = "strelva";
const said = async <T>(name: string, args: object): Promise<T> => {
  const tool = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name];
  return JSON.parse((await tool?.handler({ product: P, agent: "claude", ...args }))?.content[0]?.text ?? "null") as T;
};
const propose = (args: object) => said<{ product: BecomingRead; next: string }>("propose_product", args);
const decide = async (kind: string, d: "accepted" | "rejected") => {
  const p = (await gtm.truth.proposals(P)).find((x) => x.kind === kind && x.status === "open");
  await gtm.truth.decide(p?.id ?? 0, d);
};
const LINE = { today: "Agencies send a client a page to sign off", becomes: "A client site runs itself between projects" };
const AREAS = [
  { id: "pages", name: "Pages", today: "A page to approve", becomes: "What the client sees change", fate: "grows" },
  { id: "invoices", name: "Invoices", today: "Sent by hand", becomes: "Part of Pages", fate: "merges", into: "pages" },
];
const DIVE = { area: "pages", really: "They want to stop chasing a yes", fullest: "The yes is there before they ask", changes: "Invoices follow from it", breaks: "Clients may not look" };

beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  dir = mkdtempSync(join(tmpdir(), "becoming-"));
  cpSync(fileURLToPath(new URL("./fixtures/strelva", import.meta.url)), dir, { recursive: true });
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("the mission and the line", () => {
  it("steer nobody until the person says yes, then every run starts from them", async () => {
    await propose({ mission: { says: "Agencies that run without chasing" }, line: LINE, why: "They keep coming back for the chasing" });
    expect(readDoc(findTract(dir)).becoming).toBeUndefined();
    expect(await said("begin_run", { prompt: "write a post" })).not.toHaveProperty("product");
    const waiting = (await gtm.waiting(P)).filter((i) => i.kind === "proposal");
    expect(waiting.map((i) => i.title)).toEqual(expect.arrayContaining(["Is this what your product is becoming?", "The mission: Agencies that run without chasing"]));
    expect(waiting.find((i) => i.title.startsWith("Is this"))?.diff?.map((d) => d.now)).toEqual([LINE.today, LINE.becomes]);

    await decide("line", "accepted");
    await decide("mission", "accepted");
    const run = await said<{ product: string }>("begin_run", { prompt: "write a post" });
    expect(run.product).toContain("Mission: Agencies that run without chasing");
    expect(run.product).toContain(LINE.becomes);
    expect(run.product).toContain("Copy states only facts");
  });

  it("keeps one line waiting, keeps the one it replaced, and asks what was learned", async () => {
    await propose({ line: { ...LINE, becomes: "An earlier idea of it" } });
    await propose({ line: LINE });
    expect((await gtm.truth.proposals(P)).filter((p) => p.kind === "line" && p.status === "open")).toHaveLength(1);
    await decide("line", "accepted");
    const next = { today: LINE.today, becomes: "Clients buy the site as a service" };
    await expect(propose({ line: next })).rejects.toThrow(/learned/);
    await propose({ line: { ...next, learned: "Six asked to never see a site again" } });
    await decide("line", "accepted");
    expect((await gtm.becoming.read(P)).lines).toMatchObject([{ becomes: LINE.becomes, learned: "Six asked to never see a site again" }]);
  });

  it("remembers a line the person turned down, even one already kept as an open idea", async () => {
    await propose({ line: LINE, ideas: [{ says: LINE.becomes, does: "changes", why: "Worth a look" }] });
    await decide("line", "rejected");
    const { product } = await propose({ areas: AREAS });
    expect(product.line).toBeNull();
    expect(product.ideas).toMatchObject([{ says: LINE.becomes, is: "turned-down" }]);
    await expect(propose({ ideas: [{ says: LINE.becomes, does: "changes", why: "It's good" }] })).rejects.toThrow(/turned down on/);
    const back = await propose({ ideas: [{ says: LINE.becomes, is: "open", why: "Clients now ask for it" }] });
    expect(back.product.ideas).toMatchObject([{ is: "open", why: "Clients now ask for it" }]);
  });
});

describe("areas, dives and ideas", () => {
  it("saves them at once, keeps what wasn't sent, and moves an area without losing its dive", async () => {
    await propose({ areas: AREAS, dive: DIVE });
    const { product } = await propose({ areas: [{ id: "pages", becomes: "The site as a service" }] });
    expect(product.areas[0]).toMatchObject({ name: "Pages", becomes: "The site as a service", dive: { really: DIVE.really } });
  });

  it("refuses what doesn't hold together, and writes nothing", async () => {
    await propose({ areas: AREAS });
    const before = readFileSync(findTract(dir), "utf8");
    await expect(propose({ drop: ["pages"] })).rejects.toThrow(/joins another area/);
    await expect(propose({ dive: { ...DIVE, area: "nope" } })).rejects.toThrow(/No area/);
    await expect(propose({ dive: { ...DIVE, signals: [9999] } })).rejects.toThrow(/No find/);
    await expect(propose({ areas: [{ id: "new", name: "New" }] })).rejects.toThrow(/is new/);
    await expect(propose({ ideas: [{ says: "Ask dana@agency.example", does: "fits", why: "They wrote in" }] })).rejects.toThrow(/role/);
    await expect(propose({})).rejects.toThrow(/Nothing to save/);
    expect(readFileSync(findTract(dir), "utf8")).toBe(before);
  });

  it("merges when two git branches each thought about it", async () => {
    await propose({ areas: AREAS });
    const file = findTract(dir);
    const base = readFileSync(file, "utf8");
    await propose({ dive: DIVE });
    const ours = readFileSync(file, "utf8");
    const m = mergeTractTexts(base, ours, base.replace("becomes: Part of Pages", "becomes: Nothing to send"));
    expect(m.ok && m.text.includes(DIVE.really) && m.text.includes("Nothing to send")).toBe(true);
  });
});

describe("a branch that is a different version of the product", () => {
  const FIND = "studios asking who keeps a site up after launch";
  it("needs its own promise, carries it to the branch's runs, and leaves main alone", async () => {
    const draft = { name: "Studios", version: "A site a studio's client never has to think about", find: FIND };
    await expect(said("branch_from_main", draft)).rejects.toThrow(/its own promise/);
    const b = await said<{ page: string; changes: string }>("branch_from_main", { ...draft, promise: "Your site stays right without you", buyer: "Small studios", price: "$90 a month" });
    expect(b.changes).toBe("version");
    expect((await said<{ product: string }>("begin_run", { prompt: "find people", branch: b.page })).product).toContain(draft.version);
    expect(await gtm.becoming.read(P)).toMatchObject({ versions: [{ branch: "Studios" }], sameProduct: [] });
    // The branch goes, and its version with it.
    await gtm.truth.removePage(P, b.page);
    expect((await gtm.becoming.read(P)).versions).toEqual([]);
    // A later branch of the same name sells the product as it is.
    await said("branch_from_main", { name: "Studios", buyer: "Small studios", find: FIND });
    expect((await gtm.becoming.read(P)).versions).toEqual([]);
  });

  it("says when a branch only sells the same product to someone new", async () => {
    const b = await said<{ ask: string }>("branch_from_main", { name: "Studios", buyer: "Small studios", find: FIND });
    expect(b.ask).toContain("different product");
    expect((await gtm.becoming.read(P)).sameProduct).toEqual(["Studios"]);
    await expect(said("branch_from_main", { name: "Two", buyer: "Small studios", price: "$9", find: FIND })).rejects.toThrow(/changes one thing/);
  });
});

describe("what it says next", () => {
  const ctx: BecomingContext = { main: "main", branches: [{ id: "main", name: "Main", status: "draft" }], waiting: null, waitingMission: null, signals: [] };
  const line = { ...LINE, on: "2026-12-01", by: "Ana" };
  it("counts only people, and only since the line was agreed", () => {
    const s = (kind: string, createdAt: string) => ({ kind, createdAt, themes: ["late yes"] });
    const signals = [s("person", "2026-11-30T10:00:00Z"), s("market", "2026-12-05T10:00:00Z"), ...Array.from({ length: 5 }, () => s("person", "2026-12-05T10:00:00Z"))];
    const r = readBecoming({ ...NOTHING_YET, line, areas: [{ id: "a", name: "A", today: "x", becomes: "y", fate: "stays" }] }, { ...ctx, signals });
    expect(r.heard).toEqual({ since: "2026-12-01", people: 5, themes: [{ theme: "late yes", n: 5 }] });
    expect(r.next).toContain("still holds");
  });
  it("refuses a first sorting where the parts only get bigger, saving nothing, and says so when a later one does", async () => {
    const more = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), today: "It does this", becomes: "It does more", fate: "grows" }));
    await expect(propose({ line: LINE, areas: more })).rejects.toThrow(/more in it/);
    expect((await gtm.truth.proposals(P)).filter((p) => p.kind === "line")).toEqual([]);
    expect((await propose({ areas: more.map((a) => (a.id === "c" ? { ...a, fate: "fades" } : a)) })).next).not.toContain("more in it");
    expect((await propose({ line: LINE, areas: [{ id: "c", fate: "grows" }] })).next).toContain("more in it");
  });
  it("tells an agent nothing when nothing is agreed", () => {
    expect(productLine(NOTHING_YET)).toBeNull();
  });
});
