import { describe, expect, it } from "vitest";
import { applyChange, hardcodedValues, ripple, valueNow, type RippleInput } from "../src/core/ripple.ts";
import type { Claim } from "../src/core/types.ts";

const main = { promise: "Ship it with a yes", offer: "Undo on every change", price: "$19 a month" };
const fact: Claim = { id: "undo", text: "Every change undoes in one click", anchor: { kind: "file", raw: "src/a.ts", path: "src/a.ts" }, status: "verified", confirmedExcerpt: "x", currentExcerpt: "undo()" };

const offer: RippleInput["offer"] = { name: "Alpha", primaryPromise: "Ship it with a yes", offer: "Undo on every change", price: "$19 a month", pillars: [], audiences: [], claims: [fact], rules: [], bet: null };
const asset = (id: string, over: Partial<RippleInput["assets"][number]> = {}): RippleInput["assets"][number] => ({ id, kind: "hero", title: "Undo anything", body: "From {price}. {undo}.", approved: null, ...over });
const approved = { hash: "h", on: "2026-12-01" };

describe("ripple", () => {
  it("lists every piece of copy that names the value, filled in before and after, in its frame", () => {
    const board = { nodes: [{ id: "hero-card", kind: "copy" as const, label: "" as const, copy: "hero", frame: "hero-mobile" as const }] };
    const r = ripple({ offer, assets: [asset("hero"), asset("post", { kind: "post", title: "", body: "Now {price}." }), asset("other", { body: "No price here." })], board }, { value: "price", to: "$24 a month" });
    expect(r.was).toBe("$19 a month");
    expect(r.now).toBe("$24 a month");
    expect(r.copy.map((c) => [c.asset, c.card, c.frame])).toEqual([
      ["hero", "hero-card", "hero-mobile"],
      ["post", null, "x-post"],
    ]);
    const hero = r.copy[0];
    expect(hero?.was.body).toBe("From $19 a month. Every change undoes in one click.");
    expect(hero?.now.body).toBe("From $24 a month. Every change undoes in one click.");
    expect(hero?.values).toEqual([{ id: "price", was: "$19 a month", now: "$24 a month" }]);
    expect(hero?.fit.measured).toBe("counted");
  });

  it("lapses an approval only on copy that's approved now", () => {
    const r = ripple({ offer, assets: [asset("a", { approved }), asset("b")] }, { value: "price", to: "$24 a month" });
    expect(r.copy.map((c) => [c.asset, c.lapses])).toEqual([
      ["a", true],
      ["b", false],
    ]);
  });

  it("ripples a fact used as a value, and says what the fact read", () => {
    const r = ripple({ offer, assets: [asset("hero")] }, { value: "fact:undo", to: "Every change undoes in two clicks" });
    expect(r.facts).toEqual([{ claim: "undo", was: "Every change undoes in one click", now: "Every change undoes in two clicks" }]);
    expect(r.copy[0]?.now.body).toBe("From $19 a month. Every change undoes in two clicks.");
  });

  it("runs the copy's own checks against the new words", () => {
    const long = Array.from({ length: 50 }, (_, i) => `word${i}`).join(" ");
    const r = ripple({ offer, assets: [asset("hero", { body: "{price}" })] }, { value: "price", to: long });
    const c = r.checks.find((x) => x.asset === "hero");
    expect(c?.fails.join(" ")).toMatch(/Total words/);
    expect(c?.newly.join(" ")).toMatch(/Total words/);
    expect(r.copy[0]?.fit.cut.find((x) => x.limit === "hero_words")?.over).toBe(true);
  });

  it("applies a change to the product's line", () => {
    expect(valueNow(applyChange(offer, { value: "promise", to: "New words" }), "promise")).toBe("New words");
    expect(valueNow(applyChange(offer, { value: "price", to: "" }), "price")).toBe("");
  });
});

describe("hardcodedValues", () => {
  it("finds a value written out instead of named", () => {
    const found = hardcodedValues("Pro is $19 a month. Ship it with a yes.", main);
    expect(found.map((f) => [f.token, f.words, f.partial])).toEqual([
      ["{price}", "$19 a month", false],
      ["{promise}", "Ship it with a yes", false],
    ]);
  });

  it("finds the price's lead amount on its own, and leaves other figures and references alone", () => {
    expect(hardcodedValues("Only $19 for a month of undo.", main).map((f) => [f.words, f.partial])).toEqual([["$19", true]]);
    expect(hardcodedValues("Only $190 or $19.50. Pay {price}.", main)).toEqual([]);
  });

  it("finds a fact's words when a fact is given", () => {
    expect(hardcodedValues("Every change undoes in one click, always.", main, [fact]).map((f) => f.token)).toEqual(["{undo}"]);
  });
});
