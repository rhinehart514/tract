// One thread per person (docs/done.md step 9): promises in copy that went out, who the thread waits on
// after 24 hours, and a result told in one sentence (step 8), read into a person, a kind and a ref.

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { localDay } from "../src/core/dates.ts";
import { relationshipsOf, type RelationshipInput } from "../src/core/relationships.ts";
import { readSaid, type SaidPerson } from "../src/core/said.ts";
import { dueOf, promisesIn, waitingOf } from "../src/core/thread.ts";
import { memoryStore } from "../src/shared/store.ts";

describe("promises in copy", () => {
  // 2026-12-07 is a Monday.
  const MON = "2026-12-07";
  it("finds a dated commitment and when it's due", () => {
    expect(promisesIn("Thanks for trying it. I'll send you the beta Friday.", MON)).toEqual([{ says: "I'll send you the beta Friday.", due: "2026-12-11" }]);
    expect(promisesIn("We will ship CSV export next week.", MON)).toEqual([{ says: "We will ship CSV export next week.", due: "2026-12-14" }]);
    expect(promisesIn("I'll get back to you tomorrow!", MON)[0]?.due).toBe("2026-12-08");
    expect(promisesIn("CSV export lands Dec 20.", MON)[0]?.due).toBe("2026-12-20");
    expect(promisesIn("I'll have a fix for you in two days.", MON)[0]?.due).toBe("2026-12-09");
    expect(promisesIn("We're going to launch it by the end of the week.", MON)[0]?.due).toBe("2026-12-11");
  });

  it("ignores questions, undated intentions and plain dates", () => {
    expect(promisesIn("Will you be around Friday?", MON)).toEqual([]);
    expect(promisesIn("I'll look into it.", MON)).toEqual([]);
    expect(promisesIn("We launched last week. Thanks for the note on Friday.", MON)).toEqual([]);
    expect(promisesIn("Hi {item.name}, it shipped today.", MON)).toEqual([]);
  });

  it("counts a weekday from the day the copy went out, never the same day", () => {
    expect(dueOf("I'll send it Monday", MON)).toBe("2026-12-14");
    expect(dueOf("I'll send it Tuesday", "2026-12-07T15:00:00")).toBe("2026-12-08");
    expect(dueOf("I'll send it in a week", MON)).toBe("2026-12-14");
    expect(dueOf("Out on 2027-01-04, I promise", MON)).toBe("2027-01-04");
  });
});

describe("who the thread waits on", () => {
  const at = (s: string) => Date.parse(s);
  it("is them after 24 hours with no answer, and nobody before", () => {
    const sent = [{ side: "sent" as const, on: "2026-12-07T10:00:00Z" }];
    expect(waitingOf({ sent, answers: [], heard: [], repliedTo: false, now: at("2026-12-08T09:00:00Z") })).toBeNull();
    expect(waitingOf({ sent, answers: [], heard: [], repliedTo: false, now: at("2026-12-08T10:00:00Z") })).toEqual({ on: "them", since: "2026-12-07T10:00:00Z" });
  });

  it("is you once they answer after your last word, until you answer again", () => {
    const sent = [{ side: "sent" as const, on: "2026-12-05" }];
    const reply = { side: "back" as const, on: "2026-12-06" };
    expect(waitingOf({ sent, answers: [reply], heard: [reply], repliedTo: true, now: at("2026-12-08T10:00:00Z") })).toEqual({ on: "you", since: "2026-12-06" });
    // Same day, no times: what came back comes after what went out.
    const same = { side: "back" as const, on: "2026-12-05" };
    expect(waitingOf({ sent, answers: [same], heard: [same], repliedTo: true, now: at("2026-12-08T10:00:00Z") })?.on).toBe("you");
    // You answered: nobody waits until 24 hours pass again.
    const again = [...sent, { side: "sent" as const, on: "2026-12-08T09:00:00Z" }];
    expect(waitingOf({ sent: again, answers: [reply], heard: [reply], repliedTo: true, now: at("2026-12-08T10:00:00Z") })).toBeNull();
  });

  it("ends no-answer on a payment without asking you to reply to it, and leaves a first find to the finds list", () => {
    const sent = [{ side: "sent" as const, on: "2026-12-01" }];
    const paid = { side: "back" as const, on: "2026-12-02" };
    expect(waitingOf({ sent, answers: [], heard: [paid], repliedTo: false, now: at("2026-12-08T10:00:00Z") })).toBeNull();
    const find = { side: "said" as const, on: "2026-12-02" };
    expect(waitingOf({ sent: [], answers: [find], heard: [find], repliedTo: false, now: at("2026-12-08T10:00:00Z") })).toBeNull();
  });
});

describe("the thread, in relationships", () => {
  const dee = { id: 1, kind: "person" as const, name: "Dee Park", email: "dee@shop.test", org: null, url: null };
  const base: RelationshipInput = { product: "alpha", entities: [dee], signals: [], copy: [], outcomes: [], today: "2026-12-08", now: Date.parse("2026-12-08T12:00:00Z") };
  const sig = { id: 9, entityId: 1, kind: "community" as const, title: "Asks", evidence: "Is there a beta?", themes: [], observedAt: "2026-12-04", status: "open" as const, sourceName: "Reddit", sourceUrl: "https://reddit.test/r/x/1" };
  const reply = { id: "re-dee", title: "Re: beta", body: "Yes! I'll send you the beta Friday.", to: "dee@shop.test", replies: [9], delivered: { on: "2026-12-05" }, items: [] };

  it("reads what they said with its link, what went to them and what came back, in order, with promises", () => {
    const [r] = relationshipsOf({ ...base, signals: [sig], copy: [reply], outcomes: [{ id: 3, kind: "reply", value: 1, currency: null, observedAt: "2026-12-06", entityId: 1, ref: "re-dee", event: "no" }] });
    expect(r?.thread).toEqual([
      { side: "said", on: "2026-12-04", what: "“Is there a beta?”", link: "https://reddit.test/r/x/1", ref: { signal: 9 } },
      { side: "sent", on: "2026-12-05", what: "“Re: beta”", link: null, ref: { asset: "re-dee" } },
      { side: "back", on: "2026-12-06", what: "Said no", link: null, ref: { outcome: 3 } },
    ]);
    expect(r?.waiting).toEqual({ on: "you", since: "2026-12-06" });
    // 2026-12-05 is a Saturday: the next Friday is the 11th, not late yet.
    expect(r?.promises).toEqual([{ says: "I'll send you the beta Friday.", due: "2026-12-11", made: "2026-12-05", late: false, ref: { asset: "re-dee" } }]);
  });

  it("flags no answer yet, a late promise, and drops the promise once something else went to them", () => {
    const late = { ...reply, body: "I'll send the beta tomorrow." };
    const [r] = relationshipsOf({ ...base, signals: [sig], copy: [late] });
    expect(r?.waiting).toEqual({ on: "them", since: "2026-12-05" });
    expect(r?.promises[0]).toMatchObject({ due: "2026-12-06", late: true });
    const [kept] = relationshipsOf({ ...base, signals: [sig], copy: [late, { id: "beta", title: "Beta", body: "Here it is.", to: "dee@shop.test", replies: [], delivered: { on: "2026-12-07" }, items: [] }] });
    expect(kept?.promises).toEqual([]);
  });
});

describe("a result in one sentence", () => {
  const people: SaidPerson[] = [
    { id: 1, name: "Dee Park", email: "dee@shop.test", last: "re-dee" },
    { id: 2, name: "Sam Lee", email: "sam@lee.test", last: "launch-post" },
    { id: 3, name: "Sam Ortiz", email: null, last: null },
    { id: 4, name: "Will Ames", email: null, last: "intro-will" },
  ];
  const copy = [
    { id: "launch-post", title: "Launch post" },
    { id: "re-dee", title: "Re: beta" },
  ];
  const read = (s: string, choice = {}) => readSaid(s, { people, copy, today: "2026-12-08" }, choice);

  it("reads who, what and which copy", () => {
    expect(read("Dee replied, wants a call Thursday")).toMatchObject({ ok: true, who: { id: 1 }, kind: "reply", value: 1, ref: "re-dee", on: "2026-12-08" });
    expect(read("Sam Lee paid $49")).toMatchObject({ ok: true, who: { id: 2 }, kind: "payment", value: 49, currency: "USD", ref: "launch-post" });
    expect(read("dee booked a call yesterday")).toMatchObject({ ok: true, kind: "booking", on: "2026-12-07" });
    expect(read("Dee signed up via launch-post")).toMatchObject({ ok: true, kind: "signup", ref: "launch-post" });
    // Copy that never went out by Cofork, named outright: still its ref.
    expect(readSaid("Sam Ortiz replied via show-hn", { people, copy, refs: ["show-hn"], today: "2026-12-08" })).toMatchObject({ ok: true, ref: "show-hn" });
    expect(read("Sam Ortiz replied via hn-thread")).toMatchObject({ ok: true, ref: "hn-thread" });
    expect(read("Dee said no thanks")).toMatchObject({ ok: true, kind: "no" });
    expect(read("sam@lee.test paid 120 EUR")).toMatchObject({ ok: true, who: { id: 2 }, value: 120, currency: "EUR" });
    expect(read("Had a call with Dee")).toMatchObject({ ok: true, kind: "call" });
  });

  it("asks instead of guessing: which person, what came back, which copy", () => {
    expect(read("Sam paid $49")).toEqual({ ok: false, ask: { field: "who", question: "Which Sam?", options: [{ label: "Sam Lee · sam@lee.test", value: "2" }, { label: "Sam Ortiz", value: "3" }] } });
    expect(read("Sam paid $49", { who: 2 })).toMatchObject({ ok: true, who: { id: 2 } });
    expect(read("Kim replied")).toMatchObject({ ok: false, ask: { field: "who", question: "Who was it? Nobody here goes by that name." } });
    expect(read("Dee, finally")).toMatchObject({ ok: false, ask: { field: "kind", question: "What came back from Dee?" } });
    expect(read("Sam Ortiz replied")).toMatchObject({ ok: false, ask: { field: "ref", options: [{ value: "launch-post" }, { value: "re-dee" }] } });
    expect(read("Sam Ortiz replied", { ref: "launch-post" })).toMatchObject({ ok: true, ref: "launch-post" });
  });

  it("never records a payment that a sentence only mentions, and reads every supported currency", () => {
    expect(read("Sam Lee replied, wants a call about the $49 paid plan")).toMatchObject({ ok: true, kind: "reply" });
    expect(read("Sam Lee has not paid $49")).toMatchObject({ ok: false, ask: { field: "kind" } });
    expect(read("Dee never signed up")).toMatchObject({ ok: false, ask: { field: "kind" } });
    expect(read("Sam Lee paid 120 CHF")).toMatchObject({ ok: true, value: 120, currency: "CHF" });
    expect(read("Sam Lee paid 120 XYZ")).toMatchObject({ ok: false, ask: { field: "kind", options: [] } });
    expect(read("Sam Lee paid")).toMatchObject({ ok: true, value: 1, currency: null });
  });

  it("records today's result at the time it was said, so a later answer the same day clears it", () => {
    const now = "2026-12-08T15:00:00.000Z";
    expect(readSaid("Dee replied", { people, copy, today: "2026-12-08", now })).toMatchObject({ ok: true, on: now });
    expect(readSaid("Dee replied yesterday", { people, copy, today: "2026-12-08", now })).toMatchObject({ ok: true, on: "2026-12-07" });
    const sent = (on: string) => ({ side: "sent" as const, on });
    const back = { side: "back" as const, on: now };
    expect(waitingOf({ sent: [sent("2026-12-08T09:00:00Z"), sent("2026-12-08T16:00:00Z")], answers: [back], heard: [back], repliedTo: true, now: Date.parse("2026-12-08T17:00:00Z") })).toBeNull();
  });

  it("never reads a common word as a name", () => {
    expect(read("Dee will reply tomorrow, she replied")).toMatchObject({ ok: true, who: { id: 1 } });
  });
});

// ---- End to end, through the backend ----

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";
let gtm: Gtm;
let dir: string;
const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  dir = mkdtempSync(join(tmpdir(), "tract-thread-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const f = join(dir, "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${P}`));
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "First");
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("a thread, end to end", () => {
  it("a reply goes out with a promise, the person answers in one sentence, and the thread waits on you in the inbox", async () => {
    const yesterday = localDay(Date.now() - 2 * 86_400_000);
    await gtm.signal.addSignal({ product: P, kind: "community", title: "Asks for a beta", evidence: "Is there a beta I can try?", sourceName: "Reddit", sourceUrl: "https://reddit.test/r/x/1", themes: [], observedAt: yesterday, entity: { kind: "person", name: "Dee Park", email: "dee@shop.test" } });
    await gtm.assets.suggest(P, "re-dee", { kind: "email", to: "dee@shop.test", title: "Re: the beta", body: "Yes, there is. I'll send you the beta tomorrow.", why: "She asked.", by: "claude" });
    await gtm.assets.decide(P, "re-dee", true);
    await gtm.assets.approve(P, "re-dee", (await gtm.assets.list(P)).find((a) => a.id === "re-dee")?.hash ?? "", "test");
    await gtm.assets.deliver(P, "re-dee", "copied");

    let [dee] = await gtm.relationships(P);
    expect(dee?.thread.map((t) => t.side)).toEqual(["said", "sent"]);
    expect(dee?.thread[0]?.link).toBe("https://reddit.test/r/x/1");
    expect(dee?.promises).toHaveLength(1);
    expect(dee?.waiting).toBeNull();

    // A sentence that names nobody known asks; one that names her records a reply on her copy.
    expect(await gtm.said(P, "Kim replied")).toMatchObject({ ask: { field: "who" } });
    const r = await gtm.said(P, "Dee replied, wants a call Thursday");
    expect(r).toMatchObject({ recorded: { kind: "reply", who: { name: "Dee Park" }, outcome: { ref: "re-dee", kind: "reply", source: "you" } } });
    expect(JSON.stringify(r)).not.toMatch(/Thursday/);

    [dee] = await gtm.relationships(P);
    expect(dee?.thread.map((t) => t.side)).toEqual(["said", "sent", "back"]);
    expect(dee?.waiting?.on).toBe("you");
    const item = (await gtm.waiting(P)).find((t) => t.kind === "person");
    expect(item).toMatchObject({ id: `person-${dee?.entity.id}`, title: "Dee Park is waiting on you", ref: { entity: dee?.entity.id } });

    // The result counts on its copy like any other result by ref.
    expect((await gtm.results(P, { ref: "re-dee" })).outcomes).toHaveLength(1);
    // And on the branch its copy was written for: main, here.
    const main = (await gtm.branches(P)).find((b) => b.main);
    expect(main?.results.reply).toBe(1);
  });
});
