// What to do next (src/core/moves.ts) and a fork's steps (src/core/forks.ts), from facts alone: what
// goes first, what's folded into one move, and that nothing is made up.

import { describe, expect, it } from "vitest";
import { inTree, stepsOf, together, verdictOf, type Node } from "../src/core/forks.ts";
import { movesOf, type Facts, type Fell, type Waits } from "../src/core/moves.ts";

const none: Facts = { today: "2026-12-30", fells: [], roses: [], waits: [], wants: [], judged: [], posted: [], flows: [], elsewhere: [], missing: [], agents: { can: true, left: 5, daily: 5 } };
const facts = (f: Partial<Facts>): Facts => ({ ...none, ...f });
const waits = (w: Partial<Waits> & { id: string }): Waits => ({ space: "shop", business: "Shop", at: `shop/waiting/${w.id}`, kind: "fact", title: w.id, sub: "", shows: `All of ${w.id}`, digest: `sha256:${w.id}`, tidy: false, people: 0, drafted: 0, by: "", own: false, ...w });
const fell: Fell = { space: "shop", business: "Shop", at: "shop/break/x", what: "search views", day: "2026-12-23", before: 1000, after: 100, where: [], shipped: 3, near: [], onIt: false };

describe("what goes first", () => {
  it("says nothing when nothing deserves a person", () => {
    expect(movesOf(none)).toEqual([]);
    expect(movesOf(facts({ fells: [{ ...fell, onIt: true }], waits: [waits({ id: "bet", kind: "bet" }), waits({ id: "setup", kind: "setup" })] }))).toEqual([]);
  });
  it("puts a recent fall before drafts to read, and those before paperwork", () => {
    const ms = movesOf(facts({ fells: [fell], waits: [waits({ id: "p", tidy: true, kind: "proposal", title: "Better proof" }), waits({ id: "copy-1", kind: "copy", title: "Read Claude's words for the post" })] }));
    expect(ms.map((m) => m.kind)).toEqual(["fell", "read", "paperwork"]);
    expect(ms[0]?.move).toBe("Find out why Shop's search views fell 90%");
  });
  it("never calls what shipped before a fall its cause", () => {
    const [m] = movesOf(facts({ fells: [fell] }));
    expect(m?.why).toContain("3 changes shipped in the week before. Close in time isn't the cause.");
    expect(m?.why).not.toMatch(/caused|because of/i);
    expect(m?.sure.level).toBe("known");
  });
  it("lets an old fall go", () => expect(movesOf(facts({ fells: [{ ...fell, day: "2026-10-01" }] }))).toEqual([]));
  it("says so when no agent can start, and when the day's budget is spent", () => {
    expect(movesOf(facts({ fells: [fell], agents: { can: false, left: 5, daily: 5 } }))[0]?.cost.says).toContain("No agent can start");
    expect(movesOf(facts({ fells: [fell], agents: { can: true, left: 0, daily: 5 } }))[0]?.cost).toMatchObject({ usd: 0, says: expect.stringContaining("is spent") });
    expect(movesOf(facts({ fells: [fell] }))[0]?.cost.usd).toBeGreaterThan(0);
  });
});

describe("folding", () => {
  const tidy = [waits({ id: "a", tidy: true }), waits({ id: "b", tidy: true, space: "cafe", business: "Cafe", at: "cafe/waiting/b" })];
  it("makes one move of the paperwork, holding exactly what's listed", () => {
    const [m, ...rest] = movesOf(facts({ waits: tidy }));
    expect(rest).toEqual([]);
    expect(m?.space).toBe("");
    expect(m?.items.map((i) => i.at)).toEqual(["shop/waiting/a", "cafe/waiting/b"]);
    expect(m?.press).toEqual(tidy.map((w) => ({ is: "answer", space: w.space, to: w.at, digest: w.digest, yes: true })));
  });
  it("keeps what needs judgement out of it, each with its own yes", () => {
    const ms = movesOf(facts({ waits: [...tidy, waits({ id: "w1", kind: "proposal", title: "New promise" }), waits({ id: "w2", kind: "proposal", title: "New price" })] }));
    const words = ms.find((m) => m.kind === "words");
    expect(words?.press).toEqual([]);
    expect(words?.items.map((i) => i.press.length)).toEqual([1, 1]);
    expect(ms.find((m) => m.kind === "paperwork")?.press.map((p) => (p.is === "answer" ? p.to : ""))).toEqual(["shop/waiting/a", "cafe/waiting/b"]);
  });
  it("asks an agent to find lost proof, never answering for the person", () => {
    const [m] = movesOf(facts({ waits: [waits({ id: "fact-lost-price", title: "“It costs $9.” has no proof" })] }));
    expect(m).toMatchObject({ kind: "lost-proof", press: [{ is: "want", space: "shop", act: "work" }] });
    expect(m?.items[0]?.press).toEqual([]);
  });
  it("reads words written for people as something to read, one yes each", () => {
    const [m] = movesOf(facts({ waits: [waits({ id: "m1", kind: "message", title: "To Ann: “Hi”" }), waits({ id: "m2", kind: "message", title: "To Bo: “Hi”" })] }));
    expect(m).toMatchObject({ kind: "read", press: [], move: "Read the 2 messages written for people at Shop" });
  });
});

describe("a fork's steps", () => {
  it("are reached only by what's true, with what shows it", () => {
    const s = stepsOf({ found: { n: 3, says: "3 people found", shows: ["shop/version/a"] }, out: { n: 0, says: "none", shows: ["x"] } });
    expect(s.map((x) => [x.id, x.reached])).toEqual([["found", true], ["made", false], ["out", false], ["heard", false], ["paid", false]]);
    expect(s[2]).toMatchObject({ says: "", shows: [] });
  });
  const node = (at: string, from: string, reached: boolean): Node => ({ at, kind: "fork", name: at, says: "", from, version: null, steps: stepsOf(reached ? { paid: { n: 1, says: "$9", shows: [at] } } : {}), on: null, cost: 0, made: [], ended: null, verdict: null, can: [] });
  it("add up for the want over them, with parents first", () => {
    const nodes = [node("b", "a", true), node("a", "", false), node("c", "b", false)];
    expect(inTree(nodes).map((n) => n.at)).toEqual(["a", "b", "c"]);
    expect(together(nodes)[4]).toMatchObject({ reached: true, shows: ["b"] });
  });
  it("judge a version only when something can", () => {
    const b = { recommend: null, prediction: { by: "2027-01-15" }, verdict: { says: "" }, main: false, status: "open" };
    expect(verdictOf(b, "2026-12-30")).toMatchObject({ call: "wait", until: "2027-01-15" });
    expect(verdictOf({ ...b, prediction: { by: "2026-12-01" } }, "2026-12-30")?.call).toBe("stop");
    expect(verdictOf({ ...b, recommend: { act: "merge", why: "Paid." } }, "2026-12-30")?.call).toBe("keep");
    expect(verdictOf({ ...b, prediction: null }, "2026-12-30")).toBeNull();
    expect(verdictOf({ ...b, main: true }, "2026-12-30")).toBeNull();
  });
});
