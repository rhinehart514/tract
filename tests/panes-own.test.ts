// A business's own kinds of record, asked for in words (docs/adr/0056).

import { describe, expect, it } from "vitest";
import { ownPane } from "../src/core/panes.ts";
import { readPanes, surfacesOf } from "../src/core/panesaid.ts";
import { SEALING } from "./sealing.ts";

const own = SEALING.kinds.map(ownPane);
const BUSINESSES = [{ space: "kitshop", name: "Kit Shop" }, { space: "bakery", name: "North Bakery" }];
const kinds = (s: string) => readPanes(s, BUSINESSES, own)?.panes.map((p) => p.kind);

describe("what a business calls its own things", () => {
  it.each([
    ["show me the sealing companies", ["sealing.example/company"]],
    ["sealing companies and house checks", ["sealing.example/company", "sealing.example/trial"]],
    ["house checks as a table", ["sealing.example/trial"]],
    ["kits beside the money", ["money", "sealing.example/kit"]],
    ["a place to see house checks with approaches", ["approach", "sealing.example/trial"]],
    ["every sealing company next to our objectives", ["goal", "sealing.example/company"]],
    ["house-checks", ["sealing.example/trial"]],
  ])("reads “%s”", (say, want) => expect([...(kinds(say) ?? [])].sort()).toEqual([...want].sort()));
  it("leaves our own words, questions and business names as they were", () => {
    expect(kinds("show the checks")).toEqual(["check"]);
    expect(readPanes("which house checks held?", BUSINESSES, own)).toBeNull();
    expect(readPanes("sealing companies", BUSINESSES)?.panes ?? []).toEqual([]);
  });
  it("makes panes a workspace can keep, following by the record", () => {
    const s = surfacesOf(readPanes("sealing companies and house checks", BUSINESSES, own) as NonNullable<ReturnType<typeof readPanes>>);
    for (const x of s) expect(x.id).toMatch(/^[a-z0-9-]+$/);
    expect(s[1]?.follows).toBe(s[0]?.id);
  });
});
