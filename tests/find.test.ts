// The menu that finds anything (web/src/lab/shell/match.ts).

import { describe, expect, it } from "vitest";
import { fit, matches } from "../web/src/lab/shell/match.ts";

const ROWS = [
  { id: "home", name: "Home", group: "Go to" },
  { id: "side", name: "Side by side", group: "Go to", also: "every business compare money" },
  { id: "new", name: "Start a business", group: "Do" },
  { id: "f1", name: "Market stall sign-ups", group: "Flows" },
  { id: "f2", name: "Stay monthly", group: "Flows" },
  { id: "f3", name: "Café shelf", group: "Flows" },
];
const ids = (typed: string) => matches(ROWS, typed).map((r) => r.id);

describe("finding a place", () => {
  it("reads the start of a name, of a word in it, a few words, its first letters and its other words", () => {
    expect(ids("home")).toEqual(["home"]);
    expect(ids("stall")).toEqual(["f1"]);
    expect(ids("sign mar")).toEqual(["f1"]);
    expect(ids("sbs")).toEqual(["side"]);
    expect(ids("compare")).toEqual(["side"]);
    expect(ids("cafe")).toEqual(["f3"]);
    expect(ids("SIGN-UPS")).toEqual(["f1"]);
  });
  it("puts the best fit's group first, and no heading twice", () => {
    expect(ids("sta")).toEqual(["new", "f2", "f1"]);
    const groups = matches(ROWS, "s").map((r) => r.group);
    expect(groups.filter((g, i) => g !== groups[i - 1])).toEqual([...new Set(groups)]);
  });
  it("finds nothing for what isn't there, and everything for nothing typed", () => {
    expect(ids("zebra")).toEqual([]);
    expect(ids("")).toHaveLength(ROWS.length);
    expect(fit({ name: "Home" }, "home stall")).toBe(0);
  });
});
