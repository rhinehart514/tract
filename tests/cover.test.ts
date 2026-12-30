// What only the old board could do, through the protocol: nothing that waits is a dead end, approvals
// are a person's signed yes over every word and who it goes to, and agents approve none of it.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, GMAIL_ASKED, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { localDay } from "../src/core/dates.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { signAnswer, makeKey } from "../src/protocol/sign.ts";
import type { Receipt, Statement, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

const P = "kitshop";
let gtm: Gtm;
let env: Env;
const ran: string[] = [];
const runner = { name: "Claude", run: async (r: { instruction: string }) => void ran.push(r.instruction), stop: () => undefined } as unknown as AgentRunner;
const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
const blind: Speaker = { ...agent, key: "9", people: [] };
let person: Speaker;
let sign: CryptoKey;

type Want = { act: string; on?: string; input: Record<string, unknown> };
const want = async (from: Speaker, w: Want): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space: P, is: "want", ...w } as Statement], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const answer = async (at: string, digest: string, yes = true, from = person): Promise<Receipt> => {
  const a = { to: at, yes, digest };
  const [r] = await env.say([{ id: newId(), space: P, is: "answer", ...a, signed: await signAnswer(sign, a) } as Statement], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const done = async (w: Want): Promise<Receipt> => {
  const r = await want(person, w);
  return r.was === "waiting" ? answer(r.at, r.digest) : r;
};
const things = async (kind: string, from = person): Promise<Thing[]> => (await env.look({ at: P, kind, limit: 200 }, from)).groups.find((g) => g.kind === kind)?.things ?? [];
const waiting = (from = person) => things("waiting", from);
const find = async (re: RegExp): Promise<Thing> => {
  const all = await waiting();
  const t = all.find((x) => re.test(x.name));
  if (!t) throw new Error(`nothing waits like ${re}: ${all.map((x) => x.name).join(" | ")}`);
  return t;
};
const yes = async (t: Thing) => answer(t.at, t.waits?.digest ?? "");
const ask = async (name: string, kind: "inbound" | "person", email?: string) =>
  (await gtm.signal.addSignal({ product: P, kind, title: `${name} asked`, evidence: `Does it work in an attic? (${name})`, sourceName: "Reddit", sourceUrl: `https://reddit.example/${name}`, observedAt: localDay(), themes: [], entity: { kind: "person", name, ...(email ? { email } : {}) } })).signal.id;

beforeAll(async () => {
  const { dir } = kitshop();
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  for (const f of ["sensors", "offline", "review", "refunds"]) await gtm.confirmClaim(P, f);
  env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  sign = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
});
afterAll(() => gtm.close());

describe("approving, where it waits", () => {
  it("one yes for a batch of replies shows who each goes to and the exact words", async () => {
    for (const [id, name] of [["reply-ada", "Ada"], ["reply-bo", "Bo"]] as const) {
      const signal = await ask(name, "inbound", `${name.toLowerCase()}@example.test`);
      await gtm.assets.suggest(P, id, { kind: "email", to: `${name.toLowerCase()}@example.test`, replies: [signal], title: "Your attic", body: `About your “work in an attic” question, ${name}: is yours boarded over?`, why: "asked", by: "Codex" });
      await gtm.assets.decide(P, id, true);
    }
    const t = await find(/Approve 2 replies/);
    for (const words of ["To: ada@example.test", "About your “work in an attic” question, Ada: is yours boarded over?", "To: bo@example.test", "About your “work in an attic” question, Bo: is yours boarded over?"]) expect(t.waits?.plan.shows).toContain(words);
    // An agent reads it and approves none of it.
    expect(await answer(t.at, t.waits?.digest ?? "", true, agent)).toMatchObject({ was: "refused", code: "not_allowed" });
    // Nobody who can't see people sees the words.
    expect((await waiting(blind)).some((x) => x.name === t.name)).toBe(false);
    expect((await gtm.assets.list(P)).some((a) => a.approved)).toBe(false);
    expect(await yes(t)).toMatchObject({ was: "done" });
    expect((await gtm.assets.list(P)).filter((a) => a.approved).map((a) => a.id).sort()).toEqual(["reply-ada", "reply-bo"]);
    // Without Claude Code, Gmail drafts say so plainly and nothing is asked for.
    const bare = createEnv(gtm, { runner: () => null });
    const [ask1] = await bare.say([{ id: newId(), space: P, is: "want", act: "publish", on: `${P}/copy/reply-ada`, input: { how: "gmail-draft" } } as Statement], person);
    if (ask1?.was !== "waiting") throw new Error(JSON.stringify(ask1));
    const to = { to: ask1.at, yes: true, digest: ask1.digest };
    const [r] = await bare.say([{ id: newId(), space: P, is: "answer", ...to, signed: await signAnswer(sign, to) } as Statement], person);
    expect(r).toMatchObject({ was: "refused", says: expect.stringContaining("Claude Code") as string });
    expect((await gtm.requests.list(P)).some((r) => r.asked === GMAIL_ASKED)).toBe(false);
  });

  it("words changed since they were read aren't approved", async () => {
    await gtm.assets.save(P, "post-one", { kind: "post", title: "", body: "The sensors record without wifi." });
    const t = await find(/Approve post-one/);
    await gtm.assets.save(P, "post-one", { body: "Every kit ships with eight sensors." });
    expect(await yes(t)).toMatchObject({ was: "stale" });
    expect((await gtm.assets.list(P)).find((a) => a.id === "post-one")?.approved).toBeNull();
  });

  it("a template leaves each first message to its own yes", async () => {
    const cy = await ask("Cy", "person", "cy@example.test");
    await gtm.assets.suggest(P, "invite", { kind: "email", replies: [cy], title: "An attic kit", body: "Hi {item.name}, about your “work in an attic” question: is yours boarded over?", items: [{ key: "cy", to: "cy@example.test", with: { name: "Cy" } }, { key: "ada", to: "ada@example.test", with: { name: "Ada" } }], why: "asked", by: "Codex" });
    await gtm.assets.decide(P, "invite", true);
    await gtm.assets.deliver(P, "reply-ada", "copied");
    const whole = await find(/Approve “An attic kit” for 1 person/);
    expect(whole.waits?.plan.shows).toContain("Hi Ada, about your “work in an attic” question: is yours boarded over?");
    expect(whole.waits?.plan.shows).toContain("Left out, a first message that gets its own yes:");
    expect(await yes(whole)).toMatchObject({ was: "done" });
    const first = await find(/first message to cy@example.test/);
    expect(first.waits?.plan.shows).toContain("Hi Cy,");
    let items = (await gtm.assets.list(P)).find((a) => a.id === "invite")?.items ?? [];
    expect(items.map((i) => i.state).sort()).toEqual(["approved", "held"]);
    await yes(first);
    items = (await gtm.assets.list(P)).find((a) => a.id === "invite")?.items ?? [];
    expect(items.map((i) => i.state)).toEqual(["approved", "approved"]);
    // Sent one at a time, by the person.
    const copy = (await things("copy")).find((x) => x.at.endsWith("/invite"));
    expect(copy?.can?.map((c) => c.act)).toContain("mark-sent");
    expect(await done({ act: "mark-sent", on: `${P}/copy/invite`, input: { item: "cy" } })).toMatchObject({ was: "done" });
  });

  it("editing starts from the words as they are", async () => {
    const copy = (await things("copy")).find((x) => x.at.endsWith("/post-one"));
    const draft = copy?.can?.find((c) => c.act === "draft");
    expect((draft?.input as { properties: { body: { default: string } } }).properties.body.default).toBe("Every kit ships with eight sensors.");
  });
});

describe("no dead ends", () => {
  it("every waiting item has a yes or no, or what finishes it, and none points at a board", async () => {
    await ask("Dee", "person");
    const all = await waiting();
    expect(all.length).toBeGreaterThan(2);
    for (const t of all) {
      expect(Boolean(t.waits) || Boolean(t.can?.length), t.name).toBe(true);
      expect(JSON.stringify(t)).not.toMatch(/on the board/i);
    }
  });
  it("a find is finished with a yes that asks for a draft, or a no that sets it aside", async () => {
    // Everyone worth answering is one yes, and each of them still opens alone from it.
    const all = await find(/3 people said something you could answer/);
    expect(all.state?.id).toBe("yes-or-no");
    expect((await env.look({ at: all.at }, person)).thing?.more?.join(" ")).toContain("nothing is sent");
    const at = all.links?.find((l) => /attic\? \(Dee\)/.test(l.name))?.to ?? "";
    const t = (await env.look({ at }, person)).thing;
    if (!t) throw new Error(`nothing at ${at}`);
    expect(await yes(t)).toMatchObject({ was: "done", says: "Claude started on it." });
    expect(ran.at(-1)).toContain("Write a reply");
  });
});

describe("the other moves", () => {
  it("a fact is dropped only on the words the person read, and only with their yes", async () => {
    const fact = (await things("fact")).find((x) => x.at.endsWith("/refunds"));
    expect(fact?.can?.map((c) => c.act)).toContain("drop-fact");
    const on = `${P}/fact/refunds`;
    expect(await want(person, { act: "drop-fact", on, input: { says: "Other words" } })).toMatchObject({ was: "refused" });
    const r = await want(agent, { act: "drop-fact", on, input: { says: fact?.name } });
    expect(r.was).toBe("waiting");
    expect((await gtm.truth.offer(P)).claims.some((c) => c.id === "refunds")).toBe(true);
    if (r.was === "waiting") await answer(r.at, r.digest);
    expect((await gtm.truth.offer(P)).claims.some((c) => c.id === "refunds")).toBe(false);
  });
  it("none of them can be allowed ahead", async () => {
    for (const act of ["merge", "confirm-fact", "drop-fact", "resume", "rule", "call", "count", "build-ask", "mark-sent"]) {
      expect(await want(person, { act: "allow", input: { act, times: 1, per: "day", until: "2099-01-01" } }), act).toMatchObject({ was: "refused" });
    }
  });
  it("a rule about words waits for a yes and then holds", async () => {
    const r = await want(agent, { act: "rule", input: { kind: "avoid", value: "guaranteed" } });
    expect(r).toMatchObject({ was: "waiting" });
    if (r.was !== "waiting") return;
    expect(r.plan.shows).toContain("Never say “guaranteed”");
    await answer(r.at, r.digest);
    expect((await gtm.truth.offer(P)).rules.map((x) => x.value)).toContain("guaranteed");
  });
  it("a version's prediction, count and call, then a merge once someone paid", async () => {
    await gtm.truth.startBranch(P, { name: "Landlords", buyer: "Small landlords", find: "landlords complaining about mice" });
    const version = (await gtm.branches(P)).find((b) => b.name === "Landlords");
    const id = version?.id ?? "";
    const bet = await find(/prediction for Landlords/);
    expect(bet.can?.map((c) => c.act)).toContain("predict");
    expect(await done({ act: "predict", on: bet.at, input: { says: "Landlords pay", pass: "3 pay", by: "2030-01-01" } })).toMatchObject({ was: "done" });
    const open = (await gtm.truth.pages(P)).page;
    expect(await done({ act: "count", on: `${P}/version/${id}`, input: { n: 2, on: localDay() } })).toMatchObject({ was: "done" });
    expect((await gtm.truth.pages(P)).page).toBe(open);
    expect((await gtm.truth.pages(P)).pages.find((p) => p.id === id)?.bet).toBeTruthy();
    expect(await want(person, { act: "merge", on: `${P}/version/${id}`, input: { name: "Landlords" } })).toMatchObject({ was: "refused" });
    await gtm.assets.suggest(P, "for-landlords", { kind: "post", gtm: id, title: "", body: "The sensors record without wifi.", why: "x", by: "Codex" });
    await gtm.recordOutcome({ product: P, ref: "for-landlords", kind: "payment", value: 295, currency: "USD", observedAt: localDay(), source: "you", sourceRef: null, key: null, event: null, createdBy: "You" });
    const merge = await find(/Merge Landlords into main/);
    expect(merge.waits?.plan.shows).toContain("become the product's");
    expect(await answer(merge.at, merge.waits?.digest ?? "", true, agent)).toMatchObject({ was: "refused" });
    expect(await yes(merge)).toMatchObject({ was: "done" });
    expect((await gtm.branches(P)).find((b) => b.id === id)?.merged).toBeTruthy();
  });
  it("a paused community is read as paused and resumed only with a yes", async () => {
    await gtm.communities.recordRule({ community: "reddit.com/r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", readOn: localDay(), by: "claude" });
    const signal = (await gtm.signal.addSignal({ product: P, kind: "community", title: "Exports", evidence: "Exporting takes me an hour every Friday", sourceName: "Reddit", sourceUrl: "https://www.reddit.com/r/selfhosted/comments/1/x" })).signal.id;
    await gtm.assets.suggest(P, "in-there", { kind: "post", replies: [signal], title: "", body: "About exporting taking an hour every Friday: which tool is it?", why: "x", by: "Codex" });
    await gtm.recordOutcome({ product: P, ref: "in-there", kind: "removed", observedAt: localDay(), source: "you", sourceRef: null, createdBy: "you" });
    const row = (await things("check")).find((x) => x.state?.id === "paused");
    expect(row?.can?.map((c) => c.act)).toEqual(["resume"]);
    const r = await want(agent, { act: "resume", input: { community: "reddit.com/r/selfhosted" } });
    expect(r.was).toBe("waiting");
    expect(await gtm.pausedCommunities(P)).toHaveLength(1);
    if (r.was === "waiting") await answer(r.at, r.digest);
    expect(await gtm.pausedCommunities(P)).toHaveLength(0);
  });
  it("people are read by who may see them, with their thread and a way to say what came back", async () => {
    const people = await things("person");
    const ada = people.find((x) => x.name === "Ada");
    expect(ada?.more?.join("\n")).toContain("Does it work in an attic? (Ada)");
    expect(ada?.can?.map((c) => c.act)).toContain("result");
    expect(await things("person", blind)).toEqual([]);
  });
  it("checks read reds first", async () => {
    const all = await things("check");
    const tones = all.map((t) => t.state?.id);
    expect(all.length).toBeGreaterThan(0);
    expect(tones.indexOf("warn") === -1 || tones.lastIndexOf("fail") < tones.indexOf("warn")).toBe(true);
  });
});
