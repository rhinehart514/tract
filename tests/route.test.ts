import { describe, expect, it } from "vitest";
import { addressOf, historyStep, isHome, linkOf, placeAddress, placeOf, sheetOf, viewOf } from "../web/src/lib/route.ts";

describe("the app's address", () => {
  it("reads the product, the card and the sheet", () => {
    expect(linkOf("#/p/alpha")).toEqual({ product: "alpha", block: null });
    expect(linkOf("#/p/alpha/b/pricing")).toEqual({ product: "alpha", block: "pricing" });
    expect(linkOf("#/p/alpha/b/pricing/s/settings")).toEqual({ product: "alpha", block: "pricing" });
    expect(linkOf("#/p/my%20app/b/a%2Fb")).toEqual({ product: "my app", block: "a/b" });
    expect(linkOf("")).toBeNull();
    expect(linkOf("#/settings")).toBeNull();
    expect(sheetOf("#/p/alpha/s/settings")).toBe("settings");
    expect(sheetOf("#/p/alpha/b/x/s/start")).toBe("start");
    expect(sheetOf("#/p/alpha/s/nope")).toBeNull();
    expect(sheetOf("#/p/alpha")).toBeNull();
  });

  it("writes what's on screen, and round-trips", () => {
    expect(addressOf(null, null, null)).toBe("#/");
    expect(addressOf(null, "x", null)).toBe("#/");
    expect(addressOf(null, null, "start")).toBe("#/s/start");
    expect(linkOf("#/")).toBeNull();
    expect(sheetOf("#/s/start")).toBe("start");
    expect(addressOf("alpha", null, null)).toBe("#/p/alpha");
    expect(addressOf("alpha", "pricing", null)).toBe("#/p/alpha/b/pricing");
    expect(addressOf("alpha", "pricing", "start")).toBe("#/p/alpha/b/pricing/s/start");
    const a = addressOf("my app", "a/b", "settings");
    expect(linkOf(a)).toEqual({ product: "my app", block: "a/b" });
    expect(sheetOf(a)).toBe("settings");
  });
});

describe("history follows the screen", () => {
  it("does nothing when the address already matches or nothing is shown", () => {
    expect(historyStep("#/p/alpha", "#/p/alpha", false)).toEqual({ action: "none", sheetPushed: false });
    expect(historyStep("#/p/alpha/s/start", "", true)).toEqual({ action: "none", sheetPushed: true });
  });

  it("adds a step when a card or a sheet opens, so Back closes it", () => {
    expect(historyStep("#/p/alpha", "#/p/alpha/b/pricing", false)).toEqual({ action: "push", sheetPushed: false });
    expect(historyStep("#/p/alpha", "#/p/alpha/s/settings", false)).toEqual({ action: "push", sheetPushed: true });
    expect(historyStep("#/p/alpha/b/pricing", "#/p/alpha/b/pricing/s/start", false)).toEqual({ action: "push", sheetPushed: true });
  });

  it("goes back when a sheet it pushed closes", () => {
    expect(historyStep("#/p/alpha/s/settings", "#/p/alpha", true)).toEqual({ action: "back", sheetPushed: false });
    expect(historyStep("#/p/alpha/b/x/s/start", "#/p/alpha/b/x", true)).toEqual({ action: "back", sheetPushed: false });
  });

  it("replaces when a sheet it didn't push closes (opened from a link)", () => {
    expect(historyStep("#/p/alpha/s/settings", "#/p/alpha", false)).toEqual({ action: "replace", sheetPushed: false });
  });

  it("replaces when a card closes or swaps for another", () => {
    expect(historyStep("#/p/alpha/b/pricing", "#/p/alpha", false)).toEqual({ action: "replace", sheetPushed: false });
    expect(historyStep("#/p/alpha/b/pricing", "#/p/alpha/b/promise", false)).toEqual({ action: "replace", sheetPushed: false });
  });

  it("adds a step for another product", () => {
    expect(historyStep("#/p/alpha/b/pricing", "#/p/beta", false)).toEqual({ action: "push", sheetPushed: false });
    expect(historyStep("#/p/alpha/s/settings", "#/p/beta", true)).toEqual({ action: "push", sheetPushed: false });
  });
});

describe("the portfolio home has an address too", () => {
  it("opens on #/ without adding a step", () => {
    expect(historyStep("", "#/", false)).toEqual({ action: "replace", sheetPushed: false });
    expect(historyStep("#", "#/", false)).toEqual({ action: "replace", sheetPushed: false });
    // A deep link opened straight from nothing is where you start, not a step either.
    expect(historyStep("", "#/p/alpha", false)).toEqual({ action: "replace", sheetPushed: false });
  });

  it("adds a step from the home to a product and back, so Back returns home", () => {
    expect(historyStep("#/", "#/p/alpha", false)).toEqual({ action: "push", sheetPushed: false });
    expect(historyStep("#/p/alpha/b/pricing", "#/", false)).toEqual({ action: "push", sheetPushed: false });
  });

  it("opens and closes a sheet on the home like anywhere else", () => {
    expect(historyStep("#/", "#/s/start", false)).toEqual({ action: "push", sheetPushed: true });
    expect(historyStep("#/s/start", "#/", true)).toEqual({ action: "back", sheetPushed: false });
  });
});

describe("what a product's panels show is in its address", () => {
  it("reads and writes the tab, the open waiting item and the look list, and old addresses still work", () => {
    expect(viewOf("#/p/alpha")).toEqual({ tab: null, inbox: null, look: false });
    expect(viewOf("#/p/alpha?tab=activity&inbox=bet&look=1")).toEqual({ tab: "activity", inbox: "bet", look: true });
    expect(linkOf("#/p/alpha?tab=activity")).toEqual({ product: "alpha", block: null });
    expect(linkOf("#/p/alpha/b/pricing?inbox=fact-1")).toEqual({ product: "alpha", block: "pricing" });
    expect(sheetOf("#/p/alpha/s/settings?tab=activity")).toBe("settings");
    const a = addressOf("alpha", "pricing", null, { tab: "activity", inbox: "fact 1", look: false });
    expect(a).toBe("#/p/alpha/b/pricing?tab=activity&inbox=fact+1");
    expect(viewOf(a)).toEqual({ tab: "activity", inbox: "fact 1", look: false });
    expect(addressOf(null, null, null, { tab: "activity", inbox: null, look: true })).toBe("#/");
  });

  it("replaces the address when only the panels change, and still adds a step for a card", () => {
    expect(historyStep("#/p/alpha", "#/p/alpha?tab=activity", false)).toEqual({ action: "replace", sheetPushed: false });
    expect(historyStep("#/p/alpha?tab=activity", "#/p/alpha", false)).toEqual({ action: "replace", sheetPushed: false });
    expect(historyStep("#/p/alpha?tab=activity", "#/p/alpha/b/pricing?tab=activity", false)).toEqual({ action: "push", sheetPushed: false });
    expect(historyStep("", "#/p/alpha?inbox=bet", false)).toEqual({ action: "replace", sheetPushed: false });
  });
});

describe("where on the home you're standing is in its address", () => {
  it("goes there and back for everything, a product and a part of it", () => {
    for (const p of [null, { product: "my app", at: null }, { product: "alpha", at: "/events/*" }, { product: "alpha", at: "/rats,/rats/*" }]) expect(placeOf(placeAddress(p))).toEqual(p);
    expect(placeAddress(null)).toBe("#/");
  });

  it("takes only a path as a part, and leaves a product's board and sheets alone", () => {
    expect(placeOf("#/in/alpha?at=events")).toEqual({ product: "alpha", at: null });
    expect(placeOf("#/p/alpha")).toBeNull();
    expect(placeOf("#/waiting")).toBeNull();
    expect(["#/in/alpha", "#/waiting", "#/p/alpha", "#/in/alpha/s/settings", "#/"].map(isHome)).toEqual([true, true, false, false, false]);
  });
});
