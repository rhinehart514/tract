// What the workspace's surfaces decide without drawing anything (web/src/work/surfaces), and the one
// route the locked frame is served at.

import { describe, expect, it } from "vitest";
import { createGtm } from "../src/app.ts";
import type { Model } from "../src/core/model.ts";
import type { Thing } from "../src/protocol/types.ts";
import { FRAME_CSP } from "../src/server/frame.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";
import { covering, keeping, limiter, narrowed, readQuery, readSay, told } from "../web/src/work/surfaces/Made.bridge.ts";
import { differs, readNumber, tryOf, tryPatch } from "../web/src/work/surfaces/Model.data.ts";
import { framable, inside } from "../web/src/work/surfaces/Preview.data.ts";
import { backingOf } from "../web/src/work/surfaces/Proof.data.ts";
import { handsOf, linesOf, stepsOf, took, tookOf } from "../web/src/work/surfaces/Run.data.ts";

const thing = (t: Partial<Thing> & { at: string }): Thing => ({ kind: "idea", name: t.at, says: "", version: "1", ...t });

describe("an address inside this house", () => {
  it("is known however its name ends", () => {
    for (const u of ["http://localhost./x", "http://printer.local./x", "http://192.168.1.1/x", "http://router/"]) expect(inside(u), u).toBe(true);
    expect(inside("https://example.com./x")).toBe(false);
    expect(framable("http://localhost.:4317/", { hostname: "localhost", port: "4317" })).toBeNull();
  });
});

describe("what a made page may ask for", () => {
  const reads = [{ kind: "idea", limit: 5 }, { space: "beta", kind: "goal" }];
  it("reads only what the surface declares, however it asks", () => {
    for (const q of [{ kind: "person" }, { kind: "idea", space: "beta" }, { kind: "goal" }, { kind: "work", space: "acme" }, { kind: "IDEA" }]) {
      const a = readQuery(q);
      expect(a && covering(reads, a, "acme")).toBeNull();
    }
    for (const q of [{ kind: "idea" }, { kind: "idea", space: "acme", text: "x" }, { kind: "goal", space: "beta" }]) {
      const a = readQuery(q);
      expect(a && covering(reads, a, "acme")).not.toBeNull();
    }
    expect(covering(undefined, { kind: "idea", where: [] }, "acme")).toBeNull();
    for (const bad of [null, "idea", {}, { kind: 3 }, { kind: "idea", where: [{}] }]) expect(readQuery(bad)).toBeNull();
  });
  it("only narrows what came back, and never says what can be done to it", () => {
    const things = [thing({ at: "a", values: [{ id: "for", label: "For", value: 2 }] }), thing({ at: "b", says: "bikes", can: [{ act: "try", label: "Try", needs: "nothing", then: "", undo: null }] })];
    expect(narrowed(things, { kind: "idea", where: [{ field: "for", over: 1 }] }).map((t) => t.at)).toEqual(["a"]);
    expect(narrowed(things, { kind: "idea", where: [], text: "BIKE" }).map((t) => t.at)).toEqual(["b"]);
    expect(told(things[1] as Thing)).not.toHaveProperty("can");
  });
  it("keeps a little, and takes away what's set to null", () => {
    expect(keeping({ a: 1, b: 2 }, { b: null, c: [1] })?.kept).toEqual({ a: 1, c: [1] });
    expect(keeping({}, { big: "x".repeat(40_000) })).toBeNull();
    expect(keeping({}, "no")).toBeNull();
    expect(keeping({}, JSON.parse('{"__proto__":{"x":1}}'))).toBeNull();
    const loop: Record<string, unknown> = {};
    loop.me = loop;
    expect(keeping({}, loop)).toBeNull();
  });
  it("takes only a plain ask for an act", () => {
    expect(readSay({ act: "publish", on: "acme/copy/a1" })).toEqual({ act: "publish", on: "acme/copy/a1", input: {} });
    for (const bad of [{ act: "Publish it", on: "x" }, { act: "a", on: "" }, { act: "a", on: "x", input: [1] }, { act: "a", on: "x", input: { t: "x".repeat(5000) } }]) expect(readSay(bad)).toBeNull();
  });
  it("counts what it's sent", () => {
    let t = 0;
    const allow = limiter(3, 1, () => t);
    expect([allow(), allow(), allow(), allow()]).toEqual([true, true, true, false]);
    t = 2000;
    expect([allow(), allow(), allow()]).toEqual([true, true, false]);
  });
});

describe("a model's try", () => {
  const model: Model = { months: 3, inputs: [{ id: "price", name: "Price", value: 20 }, { id: "buy", name: "Buy", value: 2 }], outputs: [{ id: "money", name: "Money", is: "price * buy" }] };
  it("is only what differs from the saved numbers", () => {
    expect(differs(model, { price: 20, buy: 3, gone: 1 })).toEqual({ buy: 3 });
    expect(tryPatch(model, { price: 29 })).toEqual({ model: { cases: [{ id: "try", name: "Trying", set: { price: 29 } }] } });
    expect(tryPatch(model, { price: 20 })).toEqual({ model: { cases: [{ id: "try", gone: true }] } });
    const trying = { ...model, cases: [{ id: "try", name: "Trying", set: { price: 29 } }] };
    expect(tryOf(trying)).toEqual({ price: 29 });
    expect(tryPatch(trying, { buy: 4 })).toEqual({ model: { cases: [{ id: "try", name: "Trying", set: { price: null, buy: 4 } }] } });
  });
  it("reads a number however it's typed", () => {
    expect(["$1,200", "3%", " -4.5 ", "12"].map(readNumber)).toEqual([1200, 3, -4.5, 12]);
    expect(["", "a", "1..2"].map(readNumber)).toEqual([null, null, null]);
  });
});

describe("the other surfaces", () => {
  it("frames the web and never Cofork itself", () => {
    const app = { hostname: "127.0.0.1", port: "4317" };
    expect(framable("https://example.com/a", app)).toBe("https://example.com/a");
    expect(framable("http://localhost:3000", app)).not.toBeNull();
    for (const no of ["http://127.0.0.1:4317/", "http://localhost:4317/#/", "javascript:alert(1)", "data:text/html,x", "nonsense"]) expect(framable(no, app)).toBeNull();
  });
  it("counts evidence only once it's found, and leaves out what was put away", () => {
    const e = (at: string, id: string) => thing({ at, kind: "evidence", state: { id, label: id, tone: "quiet" } });
    const idea = thing({ at: "i", values: [{ id: "who", label: "Who it's for", value: "Cafés" }, { id: "price", label: "Price", value: null }] });
    const b = backingOf(idea, [e("1", "for"), e("2", "against"), e("3", "unchecked"), e("4", "away"), e("5", "missing")], []);
    expect([b.for, b.against, b.unchecked].map((x) => x.map((t) => t.at))).toEqual([["1"], ["2"], ["3", "5"]]);
    expect(b.views.map((v) => v.id)).toEqual(["who"]);
  });
  it("reads a run however much of it is there", () => {
    const bare = thing({ at: "acme/work/1", kind: "work" });
    expect([stepsOf(bare), linesOf(bare, "made"), tookOf(bare, 0)]).toEqual([[], [], null]);
    const full = thing({ at: "acme/work/2", kind: "work", state: { id: "running", label: "", tone: "wait" }, data: { steps: [{ n: 1, at: "2026-01-01T00:00:00Z", says: "Read" }, 4], made: [{ at: "acme/copy/a", says: "A draft" }, {}] } });
    expect(stepsOf(full)).toHaveLength(1);
    expect(linesOf(full, "made")).toEqual([{ at: "acme/copy/a", says: "A draft" }]);
    expect(tookOf(full, Date.parse("2026-01-01T00:02:05Z"))).toBe(125_000);
    expect(took(125_000)).toBe("2m 05s");
    expect(handsOf({ act: "delegate", label: "", needs: "yes", then: "", undo: null, input: { properties: { to: { enum: ["claude", "codex"] } } } })).toEqual(["claude", "codex"]);
  });
});

describe("the frame's route", () => {
  it("is served with its own policy, to anyone, with no key", async () => {
    const store = await memoryStore();
    const app = createApp(await createGtm(store));
    const r = await app.request("/frame/made");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-security-policy")).toBe(FRAME_CSP);
    expect(r.headers.get("connection-allowlist")).toBe("();webrtc=block");
    expect(await r.text()).not.toContain("tract-key");
    await store.close();
  });
});
