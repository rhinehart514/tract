import { describe, expect, it } from "vitest";
import { applyChange, hardcodedValues, ripple, valueNow, type RippleInput } from "../src/core/ripple.ts";
import type { GtmOffer } from "../src/core/offers.ts";
import type { Claim } from "../src/core/types.ts";

const main: GtmOffer = { id: "main", name: "Main", promise: "Ship it with a yes", offer: "Undo on every change", price: "$19 a month", audiences: [], own: [] };
const solo: GtmOffer = { id: "solo", name: "Solo", promise: "Ship alone, safely", offer: "Undo on every change", price: "$9 a month", audiences: [], own: ["promise", "price"] };
const fact: Claim = { id: "undo", text: "Every change undoes in one click", anchor: { kind: "file", raw: "src/a.ts", path: "src/a.ts" }, status: "verified", confirmedExcerpt: "x", currentExcerpt: "undo()" };

const offer: RippleInput["offer"] = { name: "Alpha", primaryPromise: "Ship it with a yes", offer: "Undo on every change", price: "$19 a month", pillars: [], audiences: [], gtms: [main, solo], claims: [fact], rules: [], bet: null };
const asset = (id: string, over: Partial<RippleInput["assets"][number]> = {}): RippleInput["assets"][number] => ({ id, kind: "hero", title: "Undo anything", body: "From {price}. {undo}.", gtm: "main", approved: null, ...over });
const approved = { hash: "h", on: "2026-12-01" };

describe("ripple", () => {
  it("lists every piece of copy that names the value, filled in before and after, in its frame", () => {
    const board = { nodes: [{ id: "hero-card", kind: "copy" as const, label: "", status: "idea" as const, copy: "hero", frame: "hero-mobile" as const }] };
    const r = ripple({ offer, assets: [asset("hero"), asset("post", { kind: "post", title: "", body: "Now {price}." }), asset("other", { body: "No price here." })], board }, { value: "price", to: "$24 a month", gtm: "main" });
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
    const r = ripple({ offer, assets: [asset("a", { approved }), asset("b")] }, { value: "price", to: "$24 a month", gtm: "main" });
    expect(r.copy.map((c) => [c.asset, c.lapses])).toEqual([
      ["a", true],
      ["b", false],
    ]);
  });

  it("leaves copy on a GTM with its own price alone, and reaches it through {price.<gtm>}", () => {
    const r = ripple({ offer, assets: [asset("solo-hero", { gtm: "solo" }), asset("compare", { body: "Solo is {price.solo}." })] }, { value: "price", to: "$24 a month", gtm: "main" });
    expect(r.copy.map((c) => c.asset)).toEqual([]);
    const s = ripple({ offer, assets: [asset("solo-hero", { gtm: "solo" }), asset("compare", { body: "Solo is {price.solo}." })] }, { value: "price", to: "$12 a month", gtm: "solo" });
    expect(s.copy.map((c) => [c.asset, c.now.body])).toEqual([
      ["solo-hero", "From $12 a month. Every change undoes in one click."],
      ["compare", "Solo is $12 a month."],
    ]);
  });

  it("follows the product's price on every GTM that sets none, when the change is the product's", () => {
    const r = ripple({ offer, assets: [asset("main-hero"), asset("solo-hero", { gtm: "solo" }), asset("old", { gtm: null })] }, { value: "price", to: "$29 a month" });
    expect(r.copy.map((c) => c.asset)).toEqual(["main-hero", "old"]);
    // main sets nothing of its own, so namedValues reads the product's lines for it too.
    const withOwn = { ...offer, gtms: [{ ...main, own: ["promise" as const] }, solo] };
    expect(ripple({ offer: withOwn, assets: [asset("main-hero")] }, { value: "price", to: "$29 a month" }).copy.map((c) => c.now.body)).toEqual(["From $29 a month. Every change undoes in one click."]);
  });

  it("ripples a fact used as a value, and says what the fact read", () => {
    const r = ripple({ offer, assets: [asset("hero")] }, { value: "fact:undo", to: "Every change undoes in two clicks" });
    expect(r.facts).toEqual([{ claim: "undo", was: "Every change undoes in one click", now: "Every change undoes in two clicks" }]);
    expect(r.copy[0]?.now.body).toBe("From $19 a month. Every change undoes in two clicks.");
  });

  it("runs the copy's own checks against the new words", () => {
    const long = Array.from({ length: 50 }, (_, i) => `word${i}`).join(" ");
    const r = ripple({ offer, assets: [asset("hero", { body: "{price}" })] }, { value: "price", to: long, gtm: "main" });
    const c = r.checks.find((x) => x.asset === "hero");
    expect(c?.fails.join(" ")).toMatch(/Total words/);
    expect(c?.newly.join(" ")).toMatch(/Total words/);
    expect(r.copy[0]?.fit.cut.find((x) => x.limit === "hero_words")?.over).toBe(true);
  });

  it("takes a GTM's own line back to the product's when it's cleared", () => {
    const o = applyChange(offer, { value: "price", to: "", gtm: "solo" });
    expect(valueNow(o, "price", "solo")).toBe("$19 a month");
    expect(o.gtms.find((g) => g.id === "solo")?.own).toEqual(["promise"]);
    expect(valueNow(applyChange(offer, { value: "promise", to: "New words", gtm: "main" }), "promise", "main")).toBe("New words");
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
