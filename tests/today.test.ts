// Today on a branch: the first touches waiting on the person's yes, their words beside each, and what
// holds them, ranked by how many drafts each frees. Writing the prediction and pasting a community's
// rule frees them; a yes still goes through the person-only approve, and nothing is sent.
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { suggestPrediction } from "../src/core/branches.ts";
import { blockersOf, readyOf, rulesUrl } from "../src/core/today.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";

describe("what holds the drafts", () => {
  const held = (...ids: [string, string?][]) => ({ held: ids.map(([id, community]) => ({ id, label: `${community?.split("/").pop() ?? ""}'s rules`, value: "", ok: false, hint: "", hard: true, ...(community ? { community } : {}) })) });
  it("puts the prediction first, then each community by how many drafts its rule frees", () => {
    const drafts = [held(["branch_prediction"], ["community_rules", "reddit.com/r/a"]), held(["branch_prediction"], ["community_rules", "reddit.com/r/b"]), held(["community_rules", "reddit.com/r/b"]), held()];
    expect(blockersOf(drafts)).toEqual([
      { kind: "prediction", drafts: 2 },
      { kind: "rules", community: "reddit.com/r/b", label: "b", rules: "https://www.reddit.com/r/b/about/rules", drafts: 2 },
      { kind: "rules", community: "reddit.com/r/a", label: "a", rules: "https://www.reddit.com/r/a/about/rules", drafts: 1 },
    ]);
    expect(readyOf(drafts)).toBe(1);
    expect(rulesUrl("forum.example.com")).toBe("https://forum.example.com");
  });

  it("suggests a prediction that reads right for an irregular plural", () => {
    const offer = { promise: "", price: "$295", offer: "", own: [], audiences: [{ id: "a", who: "Homeowners hearing mice in their walls right now" }] };
    expect(suggestPrediction(offer, new Date(2026, 11, 14))?.test.pass).toBe("2 paying homeowners hearing mice");
  });
});

let gtm: Gtm;
beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  const dir = mkdtempSync(join(tmpdir(), "tract-today-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${P}`));
  await gtm.truth.register(dir);
});
afterEach(() => gtm.close());

describe("today on a branch", () => {
  it("shows each draft with their words, frees them as the person writes the prediction and pastes the rule, and counts what went out", async () => {
    const b = await gtm.truth.startBranch(P, { name: "Mice now", buyer: "Homeowners hearing mice right now", find: "people who hear mice in their walls" });
    const save = async (who: string, url: string, where: string) => {
      const { signal } = await gtm.signal.addSignal({ product: P, kind: "person", title: who, evidence: "mice in the walls again and I can't find the hole", whyNow: "", sourceUrl: url, sourceName: where, strength: 60 });
      await gtm.truth.linkEvidence(P, b.card, signal.id);
      return signal.id;
    };
    const dee = await save("Dee", "https://bsky.app/profile/dee.bsky.social/post/3k", "Bluesky");
    const sam = await save("Sam", "https://www.reddit.com/r/pestcontrol/comments/abc/mice/", "r/pestcontrol");
    const body = "“mice in the walls again”: have you found where they get in?";
    await gtm.assets.suggest(P, "ft-dee", { kind: "post", card: b.card, replies: [dee], title: "", body, why: "First touch", by: "claude" });
    await gtm.assets.suggest(P, "ft-sam", { kind: "post", card: b.card, replies: [sam], title: "", body, why: "First touch", by: "claude" });

    // Over the API, as the app reads it.
    const app = createApp(gtm);
    const get = async () => (await (await app.request(`/api/products/${P}/pages/${b.page}/today`)).json()) as Awaited<ReturnType<Gtm["today"]>>;
    let t = await get();
    expect(t.counts).toMatchObject({ found: 2, drafted: 2, waiting: 2, sent: 0 });
    expect(t.drafts.map((d) => [d.id, d.who, d.suggested])).toEqual(expect.arrayContaining([["ft-dee", "dee.bsky.social", true], ["ft-sam", "", true]]));
    expect(t.drafts.find((d) => d.id === "ft-dee")?.quote).toContain("mice in the walls again");
    expect(t.blockers).toEqual([
      { kind: "prediction", drafts: 2 },
      { kind: "rules", community: "reddit.com/r/pestcontrol", label: "r/pestcontrol", rules: "https://www.reddit.com/r/pestcontrol/about/rules", drafts: 1 },
    ]);

    await gtm.truth.writePrediction(P, b.page, { says: "6 of 20 reply, 1 pays", test: { by: "2027-01-10", pass: "1 paying homeowner" } });
    const pasted = await app.request(`/api/products/${P}/communities/rule`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ community: "reddit.com/r/pestcontrol", quote: "No self-promotion unless you are answering a question directly.", source: "https://www.reddit.com/r/pestcontrol/about/rules" }) });
    expect(pasted.status).toBe(200);
    t = await get();
    expect(t.blockers).toEqual([]);
    expect(t.drafts.every((d) => d.held.length === 0)).toBe(true);
    expect(t.prediction?.says).toBe("6 of 20 reply, 1 pays");

    // The person's yes: take the words, approve them, say it went out. The draft leaves Today.
    const a = await gtm.assets.decide(P, "ft-dee", true);
    await gtm.assets.approve(P, "ft-dee", a.hash, undefined, a.reads);
    await gtm.assets.deliver(P, "ft-dee", "copied");
    t = await get();
    expect(t.counts).toMatchObject({ drafted: 2, waiting: 1, sent: 1 });
    expect(t.drafts.map((d) => d.id)).toEqual(["ft-sam"]);

    // Someone set aside as the wrong person leaves Today too.
    await gtm.signal.dismiss([sam], "Not the right person");
    expect((await get()).drafts).toEqual([]);
    // Main has no Today of its own.
    expect((await app.request(`/api/products/${P}/pages/main/today`)).status).toBe(404);
  });
});
