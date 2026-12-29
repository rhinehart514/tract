// What the person decides on in the Inbox shows what they are deciding: an offer proposal's lines
// before and after, the code a new proof points at, the agent's real name; the same proposal twice
// is one decision; and the truth loop (proposed, accepted, confirmed, dropped) is in Activity.

import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { offerLines, offerTitle, ownVsMain } from "../src/core/offers.ts";
import { agentWord } from "../src/core/text.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "strelva";

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
const tools = (g: Gtm) => (buildServer(g) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
const call = async (g: Gtm, name: string, args: Record<string, unknown>) => {
  const t = tools(g)[name];
  if (!t) throw new Error(`no tool ${name}`);
  return JSON.parse((await t.handler(args)).content[0]?.text ?? "null") as unknown;
};

let gtm: Gtm;
let dir: string;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "tract-inbox-"));
  cpSync(FIXTURE, dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("offer proposals in a few words", () => {
  it("names the line it changes, and the GTM it's on", () => {
    expect(offerTitle([{ label: "Price", now: "$49 a site" }], null)).toBe("New price: $49 a site");
    expect(offerTitle([{ label: "Promise", now: "a" }, { label: "Buyer", now: "b" }, { label: "Price", now: "c" }], null)).toBe("New promise, buyer and price");
    expect(offerTitle([{ label: "Price", now: "$99" }], "PTA-first")).toBe("On “PTA-first”: new price: $99");
  });

  it("shows each line as it reads now next to the proposed one", () => {
    const o = { primaryPromise: "Old promise", offer: "Old offer", price: "", audiences: [{ id: "default", who: "Old buyer" }], gtms: [] };
    expect(offerLines({ message: "New promise", price: "$49" }, o)).toEqual([
      { label: "Promise", was: "Old promise", now: "New promise" },
      { label: "Price", was: "", now: "$49" },
    ]);
  });

  it("says who it is: Codex as Codex, an unnamed agent as Claude, Cofork's own as Cofork", () => {
    expect(agentWord("Codex")).toBe("Codex");
    expect(agentWord("agent")).toBe("Claude");
    expect(agentWord("Claude Code")).toBe("Claude");
    expect(agentWord("gtm")).toBe("Cofork");
  });
});

describe("a branch's own offer, against main's", () => {
  it("calls a field its own only when it differs from main's: a pinned copy of main's buyers is main's", () => {
    const main = { promise: "Find where mice get in", offer: "A kit", price: "$295", audiences: [{ id: "homeowners", who: "Homeowners with mice" }], own: [] as ("promise" | "price" | "offer" | "audiences")[] };
    // A promise branch pins main's buyers so main stays one variable: only the promise is its own.
    const promise = { ...main, promise: "Know by morning", audiences: [{ id: "homeowners", who: "Homeowners  with mice" }], own: ["promise", "audiences"] as ("promise" | "price" | "offer" | "audiences")[] };
    expect(ownVsMain(promise, main)).toEqual(["promise"]);
    // A price set to main's own price isn't its own either; a buyer branch's buyers are.
    expect(ownVsMain({ ...main, price: "$295 ", own: ["price"] }, main)).toEqual([]);
    expect(ownVsMain({ ...main, audiences: [{ id: "landlords", who: "Landlords" }], own: ["audiences"] }, main)).toEqual(["audiences"]);
    // Main itself, or no main to read against: every field it sets.
    expect(ownVsMain(promise, null)).toEqual(["promise", "audiences"]);
  });
});

describe("the Inbox shows what you're deciding", () => {
  it("an offer proposal carries the new price beside the current one, by the agent that made it", async () => {
    await gtm.truth.propose(P, "offer", { price: "$49 per client site per month" }, "Agencies bill care plans per site.", "Codex");
    const item = (await gtm.waiting(P)).find((i) => i.kind === "proposal");
    expect(item?.title).toBe("New price: $49 per client site per month");
    expect(item?.diff).toEqual([{ label: "Price", was: (await gtm.truth.offer(P)).price, now: "$49 per client site per month" }]);
  });

  it("a proof that moves into the code shows the lines it points at", async () => {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "approve.ts"), ["export const approve = () => {", "  // TODO: requireOwnerYes before going live", "  return true;", "};", ""].join("\n"));
    await gtm.truth.propose(P, "fact", { claim: "approval", proof: "src/approve.ts#requireOwnerYes" }, "The code checks it now.", "Codex");
    const item = (await gtm.waiting(P)).find((i) => i.kind === "proposal" && i.ref?.claim === "approval");
    expect(item?.title).toMatch(/^Codex suggests: /);
    expect(item?.code).toEqual([{ path: "src/approve.ts", from: 1, lines: ["export const approve = () => {", "  // TODO: requireOwnerYes before going live", "  return true;"], at: [2] }]);
  });

  it("a suggestion shows its words with the named values filled in", async () => {
    await gtm.assets.suggest(P, "hero", { kind: "hero", title: "Agencies, meet Strelva", body: "{promise}", why: "Lead with the promise.", by: "Codex" });
    const a = (await gtm.assets.list(P)).find((x) => x.id === "hero");
    expect(a?.suggested?.body).toBe("{promise}");
    expect(a?.suggested?.shown?.body).toBe((await gtm.truth.offer(P)).primaryPromise);
    expect((await gtm.waiting(P)).find((i) => i.id === "copy-hero")?.title).toMatch(/^Read Codex's words for /);
  });
});

describe("the same proposal twice", () => {
  it("replaces the open one instead of stacking a second", async () => {
    const a = await gtm.truth.propose(P, "rule", { scope: "global", kind: "avoid", value: "seamless" }, "First reason.", "Codex");
    const b = await gtm.truth.propose(P, "rule", { scope: "global", kind: "avoid", value: "seamless" }, "Second reason.", "Codex");
    expect(b.id).toBe(a.id);
    const open = (await gtm.truth.proposals(P)).filter((x) => x.status === "open");
    expect(open).toHaveLength(1);
    expect(open[0]?.rationale).toBe("Second reason.");
    // Once decided, the same proposal can be made again.
    await gtm.truth.decide(a.id, "rejected");
    const c = await gtm.truth.propose(P, "rule", { scope: "global", kind: "avoid", value: "seamless" }, "Third.", "Codex");
    expect(c.id).not.toBe(a.id);
  });
});

describe("the truth loop in Activity", () => {
  it("an agent's offer and rule proposals join its run, and your decision is logged", async () => {
    await call(gtm, "begin_run", { product: P, prompt: "sharpen the offer", agent: "Codex" });
    const p = (await call(gtm, "propose_offer_change", { product: P, price: "$49 a site", rationale: "Per site.", agent: "Codex" })) as { id: number; proposedBy: string };
    await call(gtm, "propose_rule", { product: P, scope: "global", kind: "avoid", value: "seamless", rationale: "Overused.", agent: "Codex" });
    expect(p.proposedBy).toBe("Codex");
    const run = (await gtm.activity.runs(P, await gtm.truth.history(P))).find((r) => r.prompt === "sharpen the offer");
    expect(run?.lines.map((l) => l.said)).toEqual(["Suggested a rule: seamless", "Suggested new price: $49 a site"]);
    await gtm.truth.decide(p.id, "accepted");
    const said = (await gtm.activity.list(P)).map((e) => `${e.who}: ${e.said}`);
    expect(said).toContain("you: Accepted from Codex: new price: $49 a site");
  });

  it("confirming and dropping a fact, and accepting new words for one, are logged", async () => {
    const offer = await gtm.truth.offer(P);
    const [first, second] = offer.claims;
    await gtm.confirmClaim(P, first?.id ?? "");
    await gtm.dropClaim(P, second?.id ?? "");
    const third = offer.claims[2];
    const p = await gtm.truth.propose(P, "fact", { claim: third?.id ?? "", text: "Shorter words for it" }, "Plainer.", "Codex");
    await gtm.truth.decide(p.id, "accepted");
    const said = (await gtm.activity.list(P)).map((e) => e.said);
    expect(said).toContain(`Confirmed “${first?.text}”`);
    expect(said).toContain(`Dropped “${second?.text}”`);
    expect(said).toContain(`Suggested new words for “${third?.text}”: “Shorter words for it”`);
    expect(said).toContain(`Accepted from Codex: new words for “${third?.text}”: “Shorter words for it”`);
  });
});
