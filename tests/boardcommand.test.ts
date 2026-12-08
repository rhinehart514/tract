// What you type to Claude that the app does on its own: the view, Tidy, Fit, a section. Anything
// longer or about moving cards is for Claude.

import { describe, expect, it } from "vitest";
import { boardCommand, canThink } from "../src/core/boardcommand.ts";

const SECTIONS = ["Market", "Product", "Presence", "Distribution", "Growth"];

describe("boardCommand", () => {
  it("reads short layout and mode commands", () => {
    expect(boardCommand("flow")).toEqual({ kind: "layout", layout: "flow" });
    expect(boardCommand("Switch to tree view")).toEqual({ kind: "layout", layout: "tree" });
    expect(boardCommand("show it as a list")).toEqual({ kind: "layout", layout: "list" });
    expect(boardCommand("go back to the map.")).toEqual({ kind: "layout", layout: "map" });
    expect(boardCommand("back to the map")).toEqual({ kind: "layout", layout: "map" });
    expect(boardCommand("think mode")).toEqual({ kind: "mode", mode: "think" });
    expect(boardCommand("switch to run")).toEqual({ kind: "mode", mode: "run" });
  });

  it("reads tidy, fit and a section", () => {
    expect(boardCommand("tidy up")).toEqual({ kind: "tidy" });
    expect(boardCommand("Clean it up")).toEqual({ kind: "tidy" });
    expect(boardCommand("zoom to fit")).toEqual({ kind: "fit" });
    expect(boardCommand("zoom to market", SECTIONS)).toEqual({ kind: "section", section: "Market" });
    expect(boardCommand("go to growth", SECTIONS)).toEqual({ kind: "section", section: "Growth" });
  });

  it("leaves anything else to Claude", () => {
    expect(boardCommand("Move the rivals next to Market")).toBeNull();
    expect(boardCommand("Why does the flow from Reddit stall at signup?")).toBeNull();
    expect(boardCommand("market", [])).toBeNull();
    expect(boardCommand("")).toBeNull();
  });
});

// Think is offered only when there's something to think with.
describe("canThink", () => {
  it("is off for a board of live cards, where Think would look just like Run", () => {
    expect(canThink([])).toBe(false);
    expect(canThink([{ kind: "audience", status: "live" }, { kind: "surface", status: "building" }])).toBe(false);
  });

  it("is on once the board holds an idea or a note", () => {
    expect(canThink([{ kind: "audience", status: "live" }, { kind: "surface", status: "idea" }])).toBe(true);
    expect(canThink([{ kind: "audience", status: "live" }, { kind: "note" }])).toBe(true);
  });
});
