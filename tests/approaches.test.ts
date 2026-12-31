// An approach's whole life (docs/adr/0053): every transition and every illegal one, taking it in by
// parts, two made into one, and using it in another business with nothing about anybody.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { ALLOWED, CHANGES, lifeOf, refused, takingsOf, type Node, type Standing, type Turned, type WantRead } from "../src/core/forks.ts";
import { jobKey, parseJob } from "../src/core/lists.ts";
import type { AgentRequest } from "../src/core/types.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signWant } from "../src/protocol/sign.ts";
import type { Receipt, Thing, Want } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";

describe("the table of what may follow what", () => {
  const can: Record<Standing, string[]> = {
    going: ["pause", "stop", "keep-running", "take-in", "branch", "combine", "work", "reuse"],
    standing: ["pause", "stop", "keep-running", "take-in", "branch", "combine", "work", "reuse"],
    paused: ["resume", "stop", "take-in", "branch", "combine", "reuse"],
    stopped: ["bring-back", "reuse"],
    taken: ["branch", "combine", "reuse"],
  };
  it("allows exactly these, and says why not for every other", () => {
    for (const [at, list] of Object.entries(can) as [Standing, string[]][]) {
      expect([...ALLOWED[at]].sort()).toEqual([...list].sort());
      for (const change of CHANGES) expect(refused(at, change) === null).toBe(list.includes(change));
    }
  });
  it("works out where one is from what was said, going back to what it was after a pause", () => {
    const by = "You";
    const turns = (...acts: Turned["act"][]) => lifeOf(acts.map((act) => ({ act, by, for: "offices", why: "no" })));
    expect(turns().is).toBe("going");
    expect(turns("pause-fork").is).toBe("paused");
    expect(turns("pause-fork", "resume-fork").is).toBe("going");
    expect(turns("keep-running", "pause-fork", "resume-fork")).toMatchObject({ is: "standing", for: "offices" });
    expect(turns("stop-fork")).toMatchObject({ is: "stopped", why: "no" });
    expect(turns("stop-fork", "bring-back").is).toBe("going");
    expect(turns("take-in").is).toBe("taken");
    expect(lifeOf([{ act: "take-in", by, part: true }]).is).toBe("going");
    // What was never allowed changes nothing.
    expect(turns("resume-fork").is).toBe("going");
    expect(turns("bring-back").is).toBe("going");
  });
  it("calls it a conflict only where the business changed since and they differ", () => {
    expect(takingsOf({ price: "$5", buyer: "cafes" }, { price: "$9", buyer: "cafes" }, { price: "$5" })).toEqual([{ part: "price", now: "$5", theirs: "$9", conflict: false }]);
    expect(takingsOf({ price: "$7" }, { price: "$9" }, { price: "$5" })[0]?.conflict).toBe(true);
    expect(takingsOf({ price: "$7" }, { price: "$7" }, { price: "$5" })).toEqual([]);
    expect(takingsOf({ price: "$7" }, { price: "$9" }, null)[0]?.conflict).toBe(false);
  });
});

const root = mkdtempSync(join(tmpdir(), "tract-approaches-"));
let gtm: Gtm;
let env: Env;
let person: Speaker;
let key: CryptoKey;
const ran: AgentRequest[] = [];
const runner = { name: "Claude", run: async (r: AgentRequest) => void ran.push(r), stop: () => undefined } as unknown as AgentRunner;
const agent: Speaker = { key: "mcp:Codex", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };

const want = (space: string, act: string, input: Record<string, unknown> = {}, on?: string): Want => ({ id: newId(), space, is: "want", act, input, ...(on ? { on } : {}) });
const say = async (from: Speaker, w: Want): Promise<Receipt> => {
  const [r] = await env.say([w], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const mine = async (space: string, act: string, input: Record<string, unknown> = {}, on?: string): Promise<Receipt> => {
  const w = want(space, act, input, on);
  return say(person, { ...w, signed: await signWant(key, w) });
};
const done = async (space: string, act: string, input: Record<string, unknown> = {}, on?: string): Promise<string> => {
  const r = await mine(space, act, input, on);
  expect(r, `${act}: ${"says" in r ? r.says : ""}`).toMatchObject({ was: "done" });
  return (r as { says: string }).says;
};
const no = async (space: string, act: string, input: Record<string, unknown>, on: string, why: RegExp) => expect(await mine(space, act, input, on), act).toMatchObject({ was: "refused", says: expect.stringMatching(why) });
const look = async (at: string, kind: string, from: Speaker = person): Promise<Thing[]> => (await env.look({ ...(at ? { at } : {}), kind }, from)).groups[0]?.things ?? [];
const nodes = async (space: string): Promise<Node[]> => (await look(space, "forks")).flatMap((t) => (t.data as unknown as WantRead).nodes).filter((n, i, all) => all.findIndex((x) => x.at === n.at) === i);
const node = async (space: string, at: string) => (await nodes(space)).find((n) => n.at === at) as Node;
const address = (says: string, kind: string) => new RegExp(`[\\w-]+/${kind}/[\\w-]+`).exec(says)?.[0] ?? "";
const open = async () => (await gtm.requests.list("bread")).filter((r) => r.status === "open");

const IDEA = { name: "Desk loaf", says: "A loaf a week to each desk in small offices", who: "Small offices", pays: "They buy lunch out daily", price: "$30 a month", wrong_if: "Nobody orders twice" };
let goal = "";
let idea = "";

beforeAll(async () => {
  process.env.TRACT_FOLDER = join(root, "businesses");
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  key = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
  await done("~", "start", { name: "Bread", goal: "A bakery that delivers bread to small offices" });
  await done("~", "start", { name: "Cakes", goal: "A bakery that delivers cakes to small offices" });
  goal = address(await done("bread", "idea", IDEA), "idea");
  await done("bread", "goal", { goal: "Sell bread to small offices every week" });
  goal = (await look("bread", "goal"))[0]?.at ?? "";
  idea = address(await done("bread", "idea", { ...IDEA, name: "Desk round" }, goal), "idea") || ((await look("bread", "idea")).find((t) => t.name === "Desk round")?.at ?? "");
  if (!idea) idea = (await nodes("bread")).find((n) => n.name === "Desk round")?.at ?? "";
});
afterAll(async () => {
  delete process.env.TRACT_FOLDER;
  await gtm.close();
  rmSync(root, { recursive: true, force: true });
});

describe("an approach's life", () => {
  it("starts from anything: the business, a goal, an approach, or a version", async () => {
    await done("bread", "branch", { name: "Offices pay more", price: "$45 a month", find: "office managers ordering lunch" });
    const version = (await nodes("bread")).find((n) => n.name === "Offices pay more")?.at ?? "";
    for (const [name, on] of [["From the business", "bread"], ["From the goal", goal], ["From another", idea], ["From a version", version]]) await done("bread", "idea", { name, says: "Another way", who: "Small offices" }, on);
    const got = await nodes("bread");
    expect(got.find((n) => n.name === "From a version")?.from).toBe(version);
    expect(got.find((n) => n.name === "From another")?.from).toBe(idea);
  });

  it("pauses with its search and agents, loses nothing, and resumes where it was", async () => {
    await done("bread", "try", { find: "office managers who order lunch" }, idea);
    const tried = await node("bread", idea);
    const card = (await gtm.branches("bread")).find((b) => tried.version?.endsWith(`/${b.id}`))?.finding?.card ?? "";
    await done("bread", "work", { ask: "Price the loaves" }, idea);
    const before = (await open()).map((r) => r.instruction);
    const job = async () => parseJob((await gtm.activity.settings("bread", jobKey(card))).get(jobKey(card)) ?? null);
    expect(await job()).toMatchObject({ on: true });
    // An agent's ask waits for the person.
    expect((await say(agent, want("bread", "pause-fork", {}, idea))).was).toBe("waiting");
    await done("bread", "pause-fork", {}, idea);
    expect(await node("bread", idea)).toMatchObject({ is: "paused", on: null, verdict: null });
    expect((await node("bread", idea)).can).toContain("resume-fork");
    expect(await job()).toBeNull();
    expect((await open()).filter((r) => r.instruction.includes(idea))).toEqual([]);
    for (const [act, input] of [["pause-fork", {}], ["keep-running", { for: "offices" }], ["work", { ask: "More" }], ["challenge", {}], ["try", { find: "office managers again" }], ["bring-back", {}]] as const) await no("bread", act, input, idea, /paused|being tried/i);
    // The version's address is the same approach.
    await no("bread", "pause-fork", {}, tried.version ?? "", /paused/i);
    await done("bread", "resume-fork", {}, idea);
    expect(await node("bread", idea)).toMatchObject({ is: "going" });
    expect(await job()).toMatchObject({ on: true, every: "day" });
    expect((await open()).map((r) => r.instruction)).toEqual(expect.arrayContaining(before.filter((i) => i.includes(idea))));
    await no("bread", "resume-fork", {}, idea, /isn't paused/);
  });

  it("stops with why and comes back", async () => {
    await done("bread", "stop-fork", { why: "Offices said no" }, idea);
    expect(await node("bread", idea)).toMatchObject({ is: "stopped", ended: { why: "Offices said no", by: "You" }, can: expect.arrayContaining(["bring-back"]) });
    for (const act of ["stop-fork", "pause-fork", "resume-fork", "take-in", "work"]) await no("bread", act, act === "stop-fork" ? { why: "x" } : act === "work" ? { ask: "x" } : {}, idea, /stopped/i);
    await done("bread", "bring-back", {}, idea);
    expect(await node("bread", idea)).toMatchObject({ is: "going", ended: null });
    await no("bread", "bring-back", {}, idea, /isn't stopped/);
  });

  it("keeps several running for good, each with who it's for", async () => {
    const other = (await nodes("bread")).find((n) => n.name === "From the goal")?.at ?? "";
    await done("bread", "keep-running", { for: "offices of under ten" }, idea);
    await done("bread", "keep-running", { for: "offices of over fifty" }, other);
    expect(await node("bread", idea)).toMatchObject({ is: "standing", for: "offices of under ten", ended: null, verdict: null });
    expect(await node("bread", other)).toMatchObject({ is: "standing", for: "offices of over fifty" });
  });

  it("takes parts in with conflicts shown, then the whole, with no payment and what's unproven said", async () => {
    await done("bread", "branch", { name: "Cafes", buyer: "Cafe owners", find: "cafe owners buying bread" });
    const at = (await nodes("bread")).find((n) => n.name === "Cafes")?.at ?? "";
    await done("bread", "branch", { name: "Cheap", price: "$10 a month", find: "offices on a tight budget" });
    const cheap = (await nodes("bread")).find((n) => n.name === "Cheap")?.at ?? "";
    expect((await node("bread", at)).takes).toEqual([{ part: "buyer", now: "", theirs: "Cafe owners", conflict: false }]);
    await no("bread", "take-in", { parts: ["price"] }, at, /doesn't change the price/);
    const says = await done("bread", "take-in", {}, at);
    expect(says).toContain("Nobody has paid for it");
    expect((await node("bread", at)).is).toBe("taken");
    for (const act of ["take-in", "pause-fork", "stop-fork"]) await no("bread", act, act === "stop-fork" ? { why: "x" } : {}, at, /part of the business/);
    // The other branched off before, and the business's buyer has changed since; its price hadn't.
    await done("bread", "take-in", { parts: ["price"] }, cheap);
    expect((await node("bread", cheap)).is).toBe("going");
    expect((await gtm.truth.offer("bread")).offer).toBeTruthy();
    expect((await gtm.truth.takings("bread", cheap.split("/").at(-1) ?? "")).map((t) => t.part)).not.toContain("price");
  });

  it("refuses a part the business changed since, until told anyway", async () => {
    await done("bread", "branch", { name: "A", price: "$11 a month", find: "offices who pay monthly" });
    await done("bread", "branch", { name: "B", price: "$12 a month", find: "offices who pay quarterly" });
    const at = async (n: string) => (await nodes("bread")).find((x) => x.name === n)?.at ?? "";
    await done("bread", "take-in", {}, await at("A"));
    const atB = await at("B");
    expect((await node("bread", atB)).takes).toEqual([expect.objectContaining({ part: "price", conflict: true })]);
    await no("bread", "take-in", {}, atB, /changed this since/);
    await done("bread", "take-in", { anyway: true }, atB);
  });

  it("takes an idea that was never tried, and ends the others only when asked", async () => {
    const at = address(await done("bread", "idea", { ...IDEA, name: "Winner", says: "Bread on Mondays" }, goal), "idea") || ((await nodes("bread")).find((n) => n.name === "Winner")?.at ?? "");
    const rival = (await nodes("bread")).find((n) => n.name === "Desk round")?.at ?? "";
    await done("bread", "take-in", { others: "stop" }, at);
    expect((await gtm.truth.offer("bread")).primaryPromise).toBe("Bread on Mondays");
    expect((await node("bread", rival)).ended?.why).toContain("Winner");
  });

  it("never takes in main, and never for an agent without a yes", async () => {
    const main = (await nodes("bread")).find((n) => n.name === "What it is now")?.at ?? "";
    await no("bread", "take-in", {}, main, /business is now/);
    await done("bread", "idea", { ...IDEA, name: "Agent's way", says: "Bread on Fridays" });
    const at = (await nodes("bread")).find((n) => n.name === "Agent's way")?.at ?? "";
    expect((await say(agent, want("bread", "take-in", {}, at))).was).toBe("waiting");
    expect((await gtm.truth.offer("bread")).primaryPromise).toBe("Bread on Mondays");
  });

  it("combines two, asking where they differ and ending neither", async () => {
    await done("bread", "idea", { ...IDEA, name: "Left", who: "Cafes" });
    await done("bread", "idea", { ...IDEA, name: "Right", who: "Schools" });
    const found = async (n: string) => (await nodes("bread")).find((x) => x.name === n)?.at ?? "";
    const [l, r] = [await found("Left"), await found("Right")];
    await no("bread", "combine", { with: l }, l, /two different/);
    await no("bread", "combine", { with: r }, l, /Who it's for: “Cafes” or “Schools”/);
    await done("bread", "combine", { with: r, who: "Cafes near schools", name: "Both" }, l);
    const both = (await nodes("bread")).find((n) => n.name === "Both") as Node;
    expect(both).toMatchObject({ from: l, also: r, is: "going" });
    expect((await node("bread", l)).is).toBe("going");
    await done("bread", "stop-fork", { why: "no" }, r);
    await no("bread", "combine", { with: r }, l, /stopped/);
  });
});

describe("using it in another business", () => {
  let source = "";
  beforeAll(async () => {
    const who = { text: "Dee Moss here: we would buy a loaf a week for every desk", url: "https://example.com/p/1", who: "Dee Moss" };
    await env.say([{ id: newId(), space: "bread", is: "saw", from: "forum", words: who }], agent);
    source = address(
      await done("bread", "idea", { name: "Bread desk drop", says: "Bread puts a loaf on each desk, as Dee Moss asked, mail dee@moss.example", who: "Small offices like Dee Moss's", pays: "Dee said so; call +1 (716) 555-0142", price: "$30 a month", wrong_if: "Nobody orders twice" }),
      "idea",
    ) || ((await nodes("bread")).find((n) => n.name === "Bread desk drop")?.at ?? "");
    await done("bread", "keep-running", { for: "offices" }, source);
  });

  it("carries the approach with what was swapped and worked under, and nothing about anybody", async () => {
    const says = await done("cakes", "reuse", { from: source, price: "$40 a month" });
    const at = (await nodes("cakes")).find((n) => n.name.includes("desk drop"))?.at ?? "";
    const all = JSON.stringify([says, await look("cakes", "idea"), await nodes("cakes")]);
    expect(all).not.toMatch(/Dee|Moss|555-0142|moss\.example/);
    expect(says).toMatch(/Swapped: .*Bread for Cakes/);
    expect(says).toContain("the price (there: “$30 a month”)");
    expect(says).toMatch(/Worked under: in Bread/);
    expect(says).toMatch(/Different here:/);
    expect((await node("cakes", at)).came).toMatchObject({ from: source });
  });

  it("says what each use led to, only to whoever may read there", async () => {
    expect((await node("bread", source)).uses).toEqual([expect.objectContaining({ business: "Cakes", is: "going" })]);
    const only: Speaker = { ...agent, key: "mcp:only-bread", reads: ["bread"], speaks: ["bread"] };
    const seen = (await look("bread", "forks", only)).flatMap((t) => (t.data as unknown as WantRead).nodes);
    expect(seen.find((n) => n.at === source)?.uses).toBeUndefined();
  });

  it("can't be read from a business the speaker doesn't have", async () => {
    const only: Speaker = { ...agent, key: "mcp:only-cakes", reads: ["cakes"], speaks: ["cakes"] };
    expect(await say(only, want("cakes", "reuse", { from: source }))).toMatchObject({ was: "refused" });
    await no("bread", "reuse", { from: source }, "bread", /here already/);
  });

  it("is offered at a goal where it fits, with why it might not", async () => {
    await done("cakes", "goal", { goal: "Get small offices buying a cake for every desk each week" });
    const g = (await look("cakes", "goal"))[0]?.at ?? "";
    const seen = await env.look({ at: g }, agent);
    const offered = seen.groups.find((x) => x.kind === "worked")?.things ?? [];
    // Kept running counts as having worked; it was never paid for, and says so. The same for a person and an agent.
    expect((await env.look({ at: g }, person)).groups.find((x) => x.kind === "worked")?.things.map((t) => t.at)).toEqual(offered.map((t) => t.at));
    expect(offered.find((t) => t.name.includes("desk drop"))?.says).toMatch(/It might not work here: .*nobody has paid/);
    expect(JSON.stringify(offered)).not.toMatch(/Dee|Moss/);
    const only: Speaker = { ...agent, key: "mcp:only-cakes-2", reads: ["cakes"], speaks: ["cakes"] };
    expect((await env.look({ at: g }, only)).groups.find((x) => x.kind === "worked")).toBeUndefined();
  });

  it("saves a play that asks for its permissions and carries none", async () => {
    await done("bread", "save-play", { name: "Desk drop", needs: [{ do: ["work"], times: 2, per: "day", agents: ["Codex"], until: "2099-01-01" }] }, source);
    await no("bread", "save-play", { needs: [{ times: 2 }] }, source, /Say what it covers/);
    const play = (await look("bread", "play"))[0] as Thing;
    expect(play.name).toBe("Desk drop");
    await done("~", "start", { name: "Pies", goal: "A bakery that delivers pies to small offices" });
    const says = await done("pies", "reuse", { from: play.at });
    expect(says).toContain("waits for your yes: none came with it");
    // It waits, and nothing is allowed until the person answers.
    const waiting = await look("pies", "waiting");
    expect(waiting.length).toBeGreaterThan(0);
    // Asked again here, for any agent, to a day set from today: nothing of who or until when came along.
    expect(JSON.stringify(waiting)).not.toMatch(/2099|Codex/);
    expect((await say(agent, want("pies", "work", { ask: "Bake" }))).was).toBe("waiting");
    expect((await look("bread", "play"))[0]?.more?.join(" ")).toContain("Pies");
    await done("bread", "drop-play", {}, play.at);
    expect(await look("bread", "play")).toEqual([]);
    await no("cakes", "reuse", { from: play.at }, "cakes", /isn't there/);
  });
});

describe("why one was stopped", () => {
  it("travels without the customer in it", async () => {
    const who = { text: "Ray Quill here: too dear for us", url: "https://example.com/p/9", who: "Ray Quill" };
    await env.say([{ id: newId(), space: "bread", is: "saw", from: "forum", words: who }], agent);
    await done("bread", "idea", { name: "Friday loaf", says: "A loaf every Friday", who: "Offices", pays: "A week ahead", price: "$9", wrong_if: "Nobody takes two" });
    const at = (await nodes("bread")).find((n) => n.name === "Friday loaf")?.at ?? "";
    await done("bread", "stop-fork", { why: "Ray Quill (ray@quill.example, +1 716 555 0188) said the price was too high" }, at);
    const says = await done("cakes", "reuse", { from: at, name: "Friday cake" });
    expect(says).toMatch(/stopped there: .*price was too high/);
    expect(says).not.toMatch(/Ray|Quill|quill\.example|555 0188/);
  });
});
