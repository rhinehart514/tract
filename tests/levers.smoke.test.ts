// One real run of each code lever against a temp clone of the kitshop fixture, through Claude Code
// on this computer. Skipped unless TRACT_SMOKE=1: it costs real money (capped at $1.00 for the
// change and $0.10 for proving). The pull request goes to a local bare origin and a fake gh, never
// to GitHub.
//
//   TRACT_SMOKE=1 pnpm vitest run tests/levers.smoke.test.ts

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { createAgentRunner, type AgentRunner } from "../src/canvas/runner.ts";
import { memoryStore } from "../src/shared/store.ts";
import { fakeGh, git, kitshop } from "./kitshop.ts";

const on = process.env.TRACT_SMOKE === "1";

describe.skipIf(!on)("Code levers, for real", () => {
  let gtm: Gtm;
  let runner: AgentRunner;
  let dir: string;
  let origin: string;
  beforeAll(async () => {
    ({ dir, origin } = kitshop());
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
    await gtm.truth.register(dir);
    await gtm.truth.setBet("kitshop", { stage: "testing", says: "Homeowners with mice will pay $295 to find where they get in", primary: "Kits sold", test: { by: "2027-02-15", pass: "10 kits sold" }, log: [] });
    const r = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { bin: process.env.TRACT_CLAUDE ?? "claude", budgetUsd: Number(process.env.TRACT_SMOKE_CAP ?? 1) });
    if (!r) throw new Error("Claude Code isn't on this computer.");
    runner = r;
  });
  afterAll(async () => {
    delete process.env.TRACT_GH;
    await gtm?.close();
  });

  it("proves facts against the code", async () => {
    const r = await gtm.proveFacts("kitshop", runner, { force: true });
    console.log("prove:", JSON.stringify(r));
    console.log("waiting:", JSON.stringify((await gtm.waiting("kitshop")).filter((t) => t.kind === "proposal" || t.kind === "fact").map((t) => [t.title, t.sub])));
    expect(r.error).toBe("");
    expect(r.costUsd ?? 1).toBeLessThanOrEqual(0.11);
    expect(r.proven).toContain("sensors");
  }, 300_000);

  it("prepares a pull request that carries ?ref= into Stripe", async () => {
    const gh = fakeGh();
    const c = await gtm.changes.propose("kitshop", {
      title: "Carry ?ref= through checkout to Stripe",
      change: "The landing page reads ?ref= (src/landing.php) but the checkout form doesn't post it, and the Stripe session in src/checkout.php has no client_reference_id. Post the ref with the checkout form and set client_reference_id (and metadata.ref) on the session.",
      why: "No sale can be traced back to a reply or a page today: the ref is dropped before checkout. The bet counts kits sold.",
      by: "you",
    });
    await gtm.changes.start(c.id, runner);
    await gtm.changes.settled(c.id);
    const done = await gtm.changes.get(c.id);
    console.log("change:", JSON.stringify(done));
    console.log("steps:", JSON.stringify((await gtm.requests.get(done.request ?? 0)).steps));
    console.log("body:\n" + gh.bodies());
    expect(done.status).toBe("waiting");
    expect(done.costUsd ?? 2).toBeLessThanOrEqual(1.01);
    const diff = git(origin, "diff", "main", done.pr?.branch ?? "");
    console.log("diff:\n" + diff);
    expect(diff).toContain("client_reference_id");
    expect(git(dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("my-work");
  }, 900_000);
});
