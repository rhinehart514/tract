// Kinds of record a pack teaches (docs/adr/0056), through the job that asked for them: checking whether a
// contractor's work held. Companies with sourced facts, kits there are only so many of, and a verdict
// nobody can write. Every company and house here is made up.

import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { fold, kindWhy, valueWhy, type ReadOnce } from "../src/env/recordrules.ts";
import { createKinds } from "../src/env/kinds.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { STANDS } from "../src/env/standing.ts";
import { addressOf, newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { FieldValue, PackKind, Receipt, Standing, Statement, Thing } from "../src/protocol/types.ts";
import { tell } from "../src/protocol/words.ts";
import { memoryStore } from "../src/shared/store.ts";
import { addressIn, hashOf } from "../web/src/now/where.ts";
import { kitshop } from "./kitshop.ts";
import { SEALING } from "./sealing.ts";

const TODAY = localDay();
const ago = (n: number) => addDays(TODAY, -n);
const P = "kitshop";
const COMPANY = "sealing.example/company";
const TRIAL = "sealing.example/trial";
const KIT = "sealing.example/kit";
const at = (kind: string, key: string) => addressOf(P, kind, key);
let gtm: Gtm;
let env: Env;
let sign: CryptoKey;
let person: Speaker;
const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
// As an agent in the product's own repo is: it speaks for that one and no other.
const bound: Speaker = { ...agent, key: "mcp:Claude Code", who: { name: "Claude Code", is: "agent" }, speaks: [P], people: [P] };
const blind: Speaker = { ...agent, key: "3", who: { name: "Reader", is: "agent" }, people: [] };

type Loose = Statement extends infer T ? (T extends Statement ? Omit<T, "id" | "space"> & { id?: string; space?: string } : never) : never;
const one = async (from: Speaker, s: Loose): Promise<Receipt> => (await env.say([{ id: newId(), space: P, ...s }], from))[0] as Receipt;
const read = (from: Speaker, kind: string, key: string, fields: Record<string, FieldValue>, o: { day?: string; name?: string; url?: string; quote?: string } = {}) => one(from, { is: "saw", from: "its site", record: { kind, key, fields, ...o } });
const yes = async (r: Receipt): Promise<Receipt> => {
  if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
  const a = { to: r.at, yes: true, digest: r.digest };
  return one(person, { is: "answer", ...a, signed: await signAnswer(sign, a), space: r.at.split("/")[0] ?? "" });
};
const thing = async (kind: string, key: string, from = agent): Promise<Thing> => (await env.look({ at: at(kind, key) }, from)).thing as Thing;
const list = async (kind: string, where?: { field: string; is: string | number }[], from = agent) => (await env.look({ at: P, kind, ...(where ? { where } : {}) }, from)).groups[0]?.things ?? [];
const value = (t: Thing, id: string) => t.values?.find((v) => v.id === id);

beforeAll(async () => {
  const { dir } = kitshop();
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  env = createEnv(gtm);
  const k = await makeKey();
  sign = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
});
afterAll(() => gtm.close());

describe("the rules a record is worked out by", () => {
  const trial = SEALING.kinds.find((k) => k.id === TRIAL) as PackKind;
  const r = (day: string, fields: Record<string, FieldValue>): ReadOnce => ({ seq: 1, day, by: agent.who, from: "the sensors", trusted: false, fields });
  const state = (...rs: ReadOnce[]) => fold(trial, "h1", rs, TODAY).state?.id;
  const placed = r(ago(40), { sealed: ago(30), sensors: 4 });
  it("says held only when every sensor was heard from and nothing moved", () => {
    expect(state(placed, r(ago(0), { reporting: 4, moves: 0 }))).toBe("held");
    expect(state(placed, r(ago(0), { reporting: 4, moves: 2, last_move: ago(20) }))).toBe("held");
    expect(state(placed, r(ago(0), { reporting: 4, moves: 2, last_move: ago(3) }))).toBe("moving");
    expect(state(r(ago(40), { sealed: ago(5), sensors: 4 }), r(ago(0), { reporting: 4, moves: 0 }))).toBe("early");
  });
  it("never reads a silent sensor, a missing reading or an old one as a quiet house", () => {
    expect(state(placed, r(ago(0), { reporting: 3, moves: 0 }))).toBe("silent");
    expect(fold(trial, "h1", [placed], TODAY)).toMatchObject({ state: { id: "unknown" }, missing: ["reporting"] });
    expect(fold(trial, "h1", [placed, r(ago(0), { reporting: 4 })], TODAY)).toMatchObject({ state: { id: "unknown" }, missing: ["moves"] });
    // Time passing alone proves nothing: the last time anyone heard was ten days ago.
    expect(state(placed, r(ago(10), { reporting: 4, moves: 0 }))).toBe("silent");
  });
  it("keeps the latest day's reading whatever order they came in, and says what it was", () => {
    const f = fold(trial, "h1", [r(ago(1), { reporting: 4 }), r(ago(5), { reporting: 2 }), placed], TODAY);
    expect(f.cells.get("reporting")).toMatchObject({ value: 4, was: { value: 2, day: ago(5) } });
  });
  it("refuses a kind whose rules can't be worked out", () => {
    const k: PackKind = { id: "a.example/b", one: "b", many: "bs", says: "x", fields: [{ id: "n", label: "N", is: "number" }, { id: "t", label: "T", is: "text" }] };
    expect(kindWhy(k)).toBe("");
    const rule = (text: string) => kindWhy({ ...k, states: [{ id: "s", label: "S", tone: "good", if: text }] });
    expect(rule("n > 3")).toBe("");
    expect(rule("nobody > 3")).toMatch(/isn't a field/);
    expect(rule("t > 3")).toMatch(/can't count with it/);
    expect(rule("n >")).toMatch(/stops too early/);
    expect(kindWhy({ ...k, values: [{ id: "a", label: "A", is: "b + 1" }, { id: "b", label: "B", is: "n" }] })).toMatch(/comes later/);
    expect(kindWhy({ ...k, states: [{ id: "a", label: "A", tone: "good" }, { id: "b", label: "B", tone: "good", if: "n" }] })).toMatch(/nothing after it/);
    expect(valueWhy({ id: "d", label: "D", is: "day" }, "2026-02-31")).not.toBe("");
  });
});

describe("a business that checks contractors' work", () => {
  it("is taught what it keeps by the agent in its own repo, with no yes, and only it keeps them", async () => {
    const r = await one(bound, { is: "want", act: "pack", input: { pack: SEALING } });
    expect(r).toMatchObject({ was: "done" });
    const kinds = (await env.look({ at: P, kind: "kind" }, agent)).groups[0]?.things ?? [];
    expect(kinds.map((k) => k.name)).toEqual(["Sealing companies", "Kits", "House checks"]);
    // Anyone who looks learns the fields, the rules and how to add one.
    expect(kinds[2]?.more?.join("\n")).toMatch(/held \(Held\)/);
    expect(kinds[0]?.more?.join("\n")).toMatch(/"is":"saw"/);
    expect((await env.look({ at: "~", kind: "pack" }, agent)).groups[0]?.things ?? []).toEqual([]);
  });
  it("can't be used to slip in a number, an action or a trusted source without a yes", async () => {
    expect(await one(bound, { is: "want", act: "pack", input: { pack: { ...SEALING, metrics: [{ id: "sealing.example/n", one: "n", many: "ns", good: "up", adds: "sum" }] } } })).toMatchObject({ was: "refused" });
    expect((await one(bound, { is: "want", act: "pack", input: { pack: SEALING, judge: true } })).was).toBe("waiting");
    expect(await one({ ...agent, speaks: [P] }, { is: "want", act: "pack", input: { pack: SEALING } })).toMatchObject({ was: "refused", code: "not_allowed" });
  });

  it("keeps what was read with where it came from, and what nobody has read as not known", async () => {
    const r = await read(bound, COMPANY, "north", { town: "Northfield", guarantee: true, jobs: null }, { name: "North Sealing", url: "https://north.example/about", quote: "Every job guaranteed for a year" });
    expect(r).toMatchObject({ was: "kept" });
    const t = await thing(COMPANY, "north");
    expect(t).toMatchObject({ name: "North Sealing", standing: "observed" });
    expect(value(t, "guarantee")?.value).toBe("yes");
    expect(value(t, "jobs")?.value).toBeNull();
    expect(t.more?.join("\n")).toMatch(/Guarantees it: yes\. Read by Claude Code in its site.*north\.example\/about.*“Every job guaranteed for a year”/);
    await read(bound, COMPANY, "south", { town: "Southport", guarantee: false }, { name: "South Exclusion" });
    expect((await list(COMPANY, [{ field: "guarantee", is: "yes" }])).map((x) => x.name)).toEqual(["North Sealing"]);
  });
  it("shows a guess as a guess: nothing filters, counts or decides by it", async () => {
    expect((await one(bound, { is: "think", says: "Two vans on their site, so about one a week.", about: at(COMPANY, "north"), fields: { jobs: 50 } })).was).toBe("kept");
    const t = await thing(COMPANY, "north");
    expect(value(t, "jobs")).toMatchObject({ value: null, guess: { value: 50, by: { name: "Claude Code" } } });
    expect((await env.look({ at: P, kind: COMPANY, where: [{ field: "jobs", over: 10 }] }, agent)).groups[0]?.total).toBe(0);
    expect(tell(await env.look({ at: at(COMPANY, "north") }, agent))).toMatch(/Jobs a year: not known, Claude Code thinks 50/);
    await read(bound, COMPANY, "north", { jobs: 30 });
    expect(value(await thing(COMPANY, "north"), "jobs")).toEqual({ id: "jobs", label: "Jobs a year", value: 30 });
  });

  it("won't let anyone say the verdict, by any name", async () => {
    await read(bound, KIT, "k1", {}, { name: "Kit 1" });
    await read(bound, KIT, "k2", {}, { name: "Kit 2" });
    for (const fields of [{ state: "held" }, { held: true }, { quiet: 99 }, { verdict: "held" }] as Record<string, FieldValue>[]) expect(await read(bound, TRIAL, "h1", fields)).toMatchObject({ was: "refused" });
    expect(await read(bound, TRIAL, "h1", { company: "north", kit: "k1", sealed: ago(20), sensors: 4 }, { day: ago(20), name: "House 1" })).toMatchObject({ was: "kept", says: expect.stringMatching(/House 1 .*Can't tell yet, until somebody reads “Sensors heard from”/) });
    expect(await read(bound, TRIAL, "h1", { reporting: 4, moves: 0 })).toMatchObject({ says: expect.stringMatching(/is now: Held/) });
    // Worked out from what an agent read, which nobody has vouched for.
    expect((await thing(TRIAL, "h1")).standing).toBe("observed");
    for (const fields of [{ company: "north", sealed: ago(20), sensors: 4 }, { reporting: 4, moves: 0 }] as Record<string, FieldValue>[]) await read(person, TRIAL, "h1", fields);
    expect(await thing(TRIAL, "h1")).toMatchObject({ state: { id: "held" }, standing: "verified" });
    expect((await list(TRIAL, [{ field: "standing", is: "verified" }])).map((x) => x.name)).toEqual(["House 1"]);
  });

  it("lets two approaches plan at once and only one have the kit", async () => {
    const idea = async (says: string) => {
      const r = await one(bound, { is: "want", act: "idea", input: { name: says, says, who: "People who just had a house sealed" } });
      if (r.was !== "done") throw new Error(JSON.stringify(r));
      return r.at.replace("/said/", "/idea/");
    };
    const [a, b] = [await idea("Sell the check to the sealing company"), await idea("Sell the check to the homeowner")];
    // H1 has held and given back nothing, so kit 1 is still at the house.
    await read(bound, TRIAL, "h2", { company: "north", approach: a }, { name: "House 2" });
    await read(bound, TRIAL, "h3", { company: "south", approach: b }, { name: "House 3" });
    // Both at once: one gets it, the other is told who has it.
    const got = await Promise.all([read(bound, TRIAL, "h2", { kit: "k2" }), read(agent, TRIAL, "h3", { kit: "k2" })]);
    expect(got.map((r) => r.was).sort()).toEqual(["kept", "refused"]);
    expect(JSON.stringify(got)).toMatch(/Kit 2 is already held by House [23]/);
    expect(await thing(KIT, "k2")).toMatchObject({ state: { id: "out" } });
    expect((await list(KIT, [{ field: "state", is: "free" }])).map((x) => x.name)).toEqual([]);
    // Picking an approach narrows the checks to its own.
    expect((await env.look({ at: P, kind: TRIAL, where: [{ field: "of", is: a }] }, agent)).groups[0]?.things.map((x) => x.name)).toEqual(["House 2"]);
    expect((await env.look({ at: P, kind: TRIAL, where: [{ field: "of", is: at(COMPANY, "south") }] }, agent)).groups[0]?.things.map((x) => x.name)).toEqual(["House 3"]);
    // The kit comes back, and the other can have it.
    const [winner, loser] = got[0]?.was === "kept" ? ["h2", "h3"] : ["h3", "h2"];
    expect((await read(bound, TRIAL, winner, { back: ago(0) })).was).toBe("kept");
    expect((await list(KIT, [{ field: "state", is: "free" }])).map((x) => x.name)).toEqual(["Kit 2"]);
    expect((await read(bound, TRIAL, loser, { kit: "k2" })).was).toBe("kept");
    // What a company was part of is on it.
    expect((await env.look({ at: at(COMPANY, "north") }, agent)).groups.find((g) => g.kind === TRIAL)?.things.map((x) => x.name).sort()).toEqual(["House 1", "House 2"]);
  });

  it("leads only where something is, and keeps people to whoever may see them", async () => {
    expect(await read(bound, TRIAL, "h9", { company: "nobody" })).toMatchObject({ was: "refused", code: "not_found" });
    expect(await read(bound, TRIAL, "h9", { approach: `${P}/idea/99999` })).toMatchObject({ was: "refused" });
    expect(await read(bound, COMPANY, "north", { contact: "sam@north.example" })).toMatchObject({ was: "refused" });
    expect(await read(bound, "other.example/thing", "x", { a: 1 })).toMatchObject({ was: "refused", code: "not_found" });
    expect(await read(bound, TRIAL, "h1", { reporting: 4 }, { day: addDays(TODAY, 2) })).toMatchObject({ was: "refused" });
    const r = await read(bound, COMPANY, "north", { contact: "Sam Example" });
    if (r.was !== "kept") throw new Error(JSON.stringify(r));
    for (const x of [await env.look({ at: at(COMPANY, "north") }, blind), await env.look({ at: P, kind: COMPANY }, blind), await env.look({ at: r.at }, blind), await env.look({ at: P, kind: "said" }, blind)]) expect(JSON.stringify(x)).not.toContain("Sam Example");
    expect(JSON.stringify(await thing(COMPANY, "north"))).toContain("Sam Example");
  });

  it("gives nothing of a private field away by its source, a sum, a state, a guess or what it holds", async () => {
    const pack = {
      id: "crew.example", version: "1", name: "Crew", says: "Who works here.",
      kinds: [
        { id: "crew.example/van", one: "Van", many: "Vans", says: "A van.", fields: [{ id: "note", label: "Note", is: "text" }] },
        {
          id: "crew.example/hand", one: "Hand", many: "Hands", says: "Someone who works here.",
          fields: [{ id: "town", label: "Town", is: "text" }, { id: "pay", label: "Pay", is: "number", private: true }, { id: "van", label: "Van", is: "link", of: "crew.example/van", only: true, private: true }],
          values: [{ id: "year", label: "A year", is: "pay * 12" }, { id: "twice", label: "Two years", is: "year * 2" }, { id: "one", label: "One", is: "1" }],
          states: [{ id: "high", label: "Paid well", tone: "good", if: "if(known.pay, twice > 100, 0)" }, { id: "ok", label: "Here", tone: "quiet" }],
        },
        { id: "crew.example/hire", one: "Hire", many: "Hires", says: "A van lent out.", fields: [{ id: "van", label: "Van", is: "link", of: "crew.example/van", only: true }, { id: "for", label: "For", is: "link", of: "idea", only: true }] },
        { id: "crew.example/trip", one: "Trip", many: "Trips", says: "A trip.", fields: [{ id: "plan", label: "Plan", is: "link", of: "idea", only: true }] },
      ],
    };
    expect((await one(bound, { is: "want", act: "pack", input: { pack } })).was).toBe("done");
    const [HAND, VAN] = ["crew.example/hand", "crew.example/van"];
    await read(bound, VAN, "v1", {}, { name: "White van" });
    await read(bound, HAND, "m1", { town: "Northfield", pay: 7321, van: "v1" }, { name: "Member 1", quote: "Northfield, on 7321 a month", url: "https://crew.example/secret" });
    await read(bound, HAND, "m2", { town: "Lakeside" }, { name: "Member 2" });
    await one(bound, { is: "think", about: at(HAND, "m2"), says: "Same as the 7321 one", fields: { town: "Lakeside", pay: 7321 } });
    await read(bound, HAND, "m3", {}, { name: "Member 3" });
    await one(bound, { is: "think", about: at(HAND, "m3"), says: "On 7321 and local", fields: { town: "Northfield", pay: 7321 } });
    const seen = JSON.stringify([
      await env.look({ at: P, kind: HAND }, blind), await env.look({ at: at(HAND, "m1") }, blind), await env.look({ at: at(HAND, "m3") }, blind), await env.look({ at: at(VAN, "v1") }, blind),
      await env.look({ at: P, kind: HAND, where: [{ field: "of", is: at(VAN, "v1") }] }, blind), await env.look({ at: P, kind: VAN }, blind),
    ]);
    for (const x of ["7321", String(7321 * 12), String(7321 * 24), "crew.example/secret", "Paid well", "Held by", "held by"]) expect(seen).not.toContain(x);
    expect(seen).toContain("Northfield");
    expect((await env.look({ at: P, kind: HAND, where: [{ field: "of", is: at(VAN, "v1") }] }, blind)).groups[0]?.things ?? []).toEqual([]);
    expect(await thing(HAND, "m1")).toMatchObject({ state: { id: "high" } });
    // Held through a private link is still held, and whoever asks isn't told by whom.
    const taken = await read(bound, "crew.example/hire", "h1", { van: "v1" });
    expect(taken).toMatchObject({ was: "refused", says: expect.stringContaining("already held by another record") as string });
    // One thing Tract already has is in one place too, whichever kind of record asks for it.
    const made = await one(bound, { is: "want", act: "idea", input: { name: "Lend vans", says: "Lend vans", who: "Movers" } });
    const idea = made.was === "done" ? made.at.replace("/said/", "/idea/") : "";
    expect((await read(bound, "crew.example/hire", "h2", { for: idea })).was).toBe("kept");
    expect(await read(bound, "crew.example/trip", "t1", { plan: idea })).toMatchObject({ was: "refused", says: expect.stringContaining("already held by h2") as string });
  });

  it("is taken back like anything else said, and what it held is free", async () => {
    const r = await read(bound, COMPANY, "typo", { town: "Nowhere" });
    if (r.was !== "kept") throw new Error(JSON.stringify(r));
    await one(bound, { is: "unsay", of: r.at });
    expect((await list(COMPANY)).map((x) => x.name)).not.toContain("typo");
  });

  it("is looked at in a pane like any other kind, and lists across every business", async () => {
    const w = await one(bound, { is: "want", act: "workspace", input: { name: "Sealing", surfaces: [{ id: "checks", shows: "list", name: "House checks", look: { kind: TRIAL, group: "state" }, as: "table" }] } });
    expect(w.was).toBe("done");
    const ws = (await env.look({ at: P, kind: "workspace" }, agent)).groups[0]?.things.find((x) => x.name === "Sealing");
    const shown = (await env.look({ at: ws?.at ?? "" }, agent)).groups[0];
    expect(shown?.things.map((x) => x.name).sort()).toEqual(["House 1", "House 2", "House 3"]);
    expect((await env.look({ kind: TRIAL }, agent)).groups[0]?.total).toBe(3);
  });
});

describe("a pack for every product", () => {
  it("brings kinds with the acts done to them, and its source's word once a person trusts it", async () => {
    const source: Speaker = { ...agent, key: "9", who: { name: "Lab", is: "source" } };
    const pack = { id: "lab.example", version: "1", name: "Lab", says: "Tests samples.", kinds: [{ id: "lab.example/sample", one: "Sample", many: "Samples", says: "Something sent to be tested.", fields: [{ id: "lead", label: "Lead", is: "number", unit: "ppm" }], states: [{ id: "safe", label: "Safe", tone: "good", if: "lead < 15" }, { id: "bad", label: "Over the limit", tone: "bad" }] }], acts: [{ id: "lab.example/retest", label: "Test it again", then: "The lab runs it again.", undo: null, on: "lab.example/sample" }] };
    const w = await one(source, { is: "want", act: "pack", input: { pack, judge: true }, space: "~" });
    await yes(w);
    await read(source, "lab.example/sample", "s1", { lead: 3 });
    await read(agent, "lab.example/sample", "s2", { lead: 30 });
    expect(await thing("lab.example/sample", "s1")).toMatchObject({ state: { id: "safe" }, standing: "verified", can: [{ act: "lab.example/retest" }] });
    expect(await thing("lab.example/sample", "s2")).toMatchObject({ state: { id: "bad" }, standing: "observed" });
    // Offered on a sample and not on the product, and done to nothing else.
    expect((await env.look({ at: P }, agent)).thing?.can?.map((c) => c.act)).not.toContain("lab.example/retest");
    expect(await one(agent, { is: "want", act: "lab.example/retest" })).toMatchObject({ was: "refused" });
    expect(await one(agent, { is: "want", act: "lab.example/retest", on: P })).toMatchObject({ was: "refused" });
    const again = await one(agent, { is: "want", act: "lab.example/retest", on: at("lab.example/sample", "s2") });
    expect(again).toMatchObject({ was: "waiting", plan: { shows: expect.stringMatching(/To: s2/) } });
    // Kinds alone can't take the place of what a person said yes to.
    const bare = { ...pack, acts: undefined };
    expect(await one(source, { is: "want", act: "pack", input: { pack: bare }, space: "~" })).toMatchObject({ was: "refused", code: "not_allowed" });
    await yes(await one(person, { is: "want", act: "drop-pack", input: { id: pack.id }, space: "~" }));
    expect((await env.look({ at: P }, agent)).groups.some((g) => g.kind === "lab.example/sample")).toBe(false);
  });
});

it("has a link of its own in the app, though its kind has a slash in it", () => {
  for (const x of [at(TRIAL, "h1"), at(COMPANY, "a/b c%"), addressOf(P, "goal", "4"), addressOf(P, "page", "/prices")]) expect(addressIn(hashOf(x))).toBe(x);
});

it("tells an agent when something is only a view, and says nothing extra when it was read", () => {
  const seen = (standing: Standing) => tell({ protocol: "tract/0", thing: { at: at(COMPANY, "north"), kind: COMPANY, name: "North", says: "", version: "1", standing }, path: [], groups: [], version: "1" }, { addresses: true });
  expect(seen("believed").split("\n")[0]).toMatch(/\] \(believed\)$/);
  expect(seen("observed").split("\n")[0]).toMatch(/\]$/);
});

it("every kind says what it rests on, or that it rests on nothing", () => {
  const ids = ["product", "want", ...createKinds({ runner: () => null }).map((k) => k.id)];
  expect(ids.filter((id) => !Object.hasOwn(STANDS, id))).toEqual([]);
});
