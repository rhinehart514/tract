// What `look` answers at "": the morning list, the same for the app, a terminal and an agent.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm } from "../src/app.ts";
import { localDay } from "../src/core/dates.ts";
import { createEnv } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { signAnswer } from "../src/protocol/sign.ts";
import type { Look, Seen, Thing } from "../src/protocol/types.ts";
import { tell } from "../src/protocol/words.ts";
import { memoryStore } from "../src/shared/store.ts";
import { startRepo } from "../src/truth/start.ts";
import { agent, flowkit, type Kit } from "./flowkit.ts";

let k: Kit;
beforeEach(async () => {
  k = await flowkit();
});
afterEach(async () => {
  await k.close();
});

const see = (q: Partial<Look> = {}, from = k.person): Promise<Seen> => k.env.look({ at: "", ...q }, from);
const group = (s: Seen, kind: string): Thing[] => s.groups.find((g) => g.kind === kind)?.things ?? [];
const saw = (sort: string, says: string, who?: string) => k.say(k.claude, { is: "saw", from: "form", event: { sort, says, key: `${sort}-${says}`, ...(who ? { who } : {}) } });

describe("the morning", () => {
  it("comes in the order it is taken: what needs a yes, what was done, what happened, the products", async () => {
    await k.draw();
    await k.want(k.claude, "turn-on", k.limits(), k.FLOW);
    await k.say(k.claude, { is: "did", says: "Posted the changelog.", day: localDay() });
    await saw("complaint", "The export is broken");
    const s = await see();
    expect(s.groups.map((g) => g.kind)).toEqual(["waiting", "done", "happened", "product"]);
  });

  it("says nothing needs you, and what is running, when that is so", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-morning-"));
    const gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
    writeFileSync(join(dir, "README.md"), "# Quiet\n");
    execFileSync("git", ["init", "-q"], { cwd: dir });
    startRepo(dir, { draft: { name: "Quiet", promise: "Boxes in a day.", buyer: "Shops", offer: "Boxes", audiences: [{ id: "shops", who: "Shops" }], claims: [] } });
    await gtm.truth.register(dir);
    const env = createEnv(gtm);
    // Cofork's own offer to guard commits is answered first: it waits until it's taken.
    const person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.person.publicKey })).token)) as Speaker;
    for (const t of (await env.look({ at: "" }, person)).groups.find((g) => g.kind === "waiting")?.things ?? []) {
      if (!t.waits) continue;
      const a = { to: t.at, yes: true, digest: t.waits.digest };
      await env.say([{ id: newId(), space: "quiet", is: "answer", ...a, signed: await signAnswer(k.key, a) }], person);
    }
    const s = await env.look({ at: "" }, person);
    expect(s.thing?.says).toMatch(/^Nothing needs you\./);
    // A repo with no commits yet isn't one whose history can't be read, and nothing calm is claimed unread.
    const quiet = await env.look({ at: "quiet" }, person);
    expect(JSON.stringify(quiet.thing)).not.toContain("git history");
    expect(s.thing?.says).not.toContain("Nothing broke");
    await gtm.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("says what is running", async () => {
    await k.draw();
    await k.turnOn();
    const s = await see();
    expect(s.thing?.more?.join(" ")).toContain("“Welcome” in Strelva is on until");
    expect(s.thing?.links).toBeUndefined();
  });

  it("leads to saying what should happen while nothing is set to", async () => {
    const t = (await see()).thing;
    expect(t?.more?.[0]).toContain("Nothing happens by itself yet.");
    expect(t?.links?.[0]).toMatchObject({ as: "say what should happen", to: "shop" });
  });

  it("counts what needs a yes, and reads well from a terminal", async () => {
    const r = await k.draw();
    expect(r.was).not.toBe("no");
    await k.want(k.claude, "turn-on", k.limits(), k.FLOW);
    const s = await see();
    const needs = group(s, "waiting").filter((t) => t.waits).length;
    expect(needs).toBeGreaterThan(0);
    expect(s.thing?.says).toContain(`${needs} ${needs === 1 ? "needs" : "need"} your yes.`);
    const words = tell(s);
    expect(words.indexOf("need")).toBeLessThan(words.indexOf("Products"));
  });

  it("says what was done with nobody asked, newest first, with when", async () => {
    await k.draw();
    await k.turnOn();
    const { item } = await k.arrive("Dana");
    await k.gtm.flows.save(item, { state: "done", why: "Done.", walker: item.walker, due: null }, { to: "n", why: "Done", by: "Cofork" });
    await k.say(k.claude, { is: "did", says: "Posted the changelog.", day: localDay() });
    const done = group(await see(), "done");
    expect(done.map((t) => t.name)).toEqual(expect.arrayContaining([expect.stringContaining("“Welcome” finished for Dana"), "Claude Code: Posted the changelog."]));
    const whens = done.map((t) => String(t.values?.find((v) => v.id === "at")?.value));
    expect(whens).toEqual([...whens].sort().reverse());
    // An agent that may not know about people is told nothing about one.
    expect(JSON.stringify(group(await see({}, agent("Elsewhere", [])), "done"))).not.toContain("Dana");
  });

  it("doesn't call something done without them when they said yes to it on the way", async () => {
    await k.draw();
    await k.turnOn();
    const { item } = await k.arrive("Dana");
    await k.gtm.flows.save(item, { state: "done", why: "Done.", walker: item.walker, due: null }, { to: "n", why: "Done", by: "Cofork" });
    expect(group(await see(), "done")).not.toEqual([]);
    const input = { item: item.id, step: item.step, says: "Stops for your yes." };
    const s = { id: newId(), space: "shop", is: "want" as const, act: "go-on", input };
    const kept = await k.gtm.statements.keep({ ...k.claude, key: "tract" }, s, localDay());
    await k.gtm.statements.settle(kept.seq, { yes: true, state: "done", by: "You", digest: "d" });
    expect(group(await see(), "done").map((t) => t.name).join(" ")).not.toContain("Dana");
  });

  it("gives what nobody is on one row a sort and one obvious next thing", async () => {
    await saw("cancelled", "Cancelled the Pro plan");
    await saw("cancelled", "Cancelled the Team plan");
    await saw("complaint", "The export is broken");
    await saw("visit", "Someone looked");
    const rows = group(await see(), "happened");
    expect(rows).toHaveLength(2);
    expect(rows.every((t) => t.can?.length === 1)).toBe(true);
    expect(rows.find((t) => t.says.includes("plan"))?.says).toMatch(/plan\. And 1 more like it\.$/);
    // Seen twice is worth drawing; once is worth an agent.
    expect(rows.find((t) => t.says.includes("plan"))?.can?.[0]?.act).toBe("describe");
    expect(rows.find((t) => t.says.includes("export"))?.can?.[0]?.act).toBe("work");
  });

  it("leaves out what a flow that's on is listening for", async () => {
    await k.draw();
    await k.turnOn();
    await saw("waitlist", "Joined the list", "Priya");
    expect(group(await see(), "happened")).toEqual([]);
  });

  it("can be asked for one part at a time", async () => {
    await saw("complaint", "The export is broken");
    for (const kind of ["waiting", "done", "happened", "product"]) expect((await see({ kind })).groups.map((g) => g.kind)).toEqual([kind]);
    await expect(see({ kind: "nonsense" })).rejects.toThrow("happened");
  });
});
