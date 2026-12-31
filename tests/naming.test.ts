// Which business the words mean, and what's said when they don't say: invented names only.

import { describe, expect, it } from "vitest";
import { meantBy, type Named } from "../src/core/naming.ts";

const all: Named[] = [
  { space: "larkspur-projects", name: "Larkspur Projects", sites: ["https://larkspurprojects.example.com"] },
  { space: "ottervault", name: "OtterVault", sites: ["https://www.keepsafe-otters.com/x"] },
  { space: "pinwheel-bakery", name: "Pinwheel Bakery" },
  { space: "pinwheel-walks", name: "Pinwheel Walks" },
  { space: "tract", name: "Tract" },
  { space: "quickping", name: "QuickPing" },
  { space: "kestrel", name: "Kestrel Analytics" },
];

describe("the business the words mean", () => {
  it.each([
    ["why did Larkspur traffic drop", "larkspur-projects"],
    ["what is Larkspur's traffic", "larkspur-projects"],
    ["larkspurprojects numbers", "larkspur-projects"],
    ["LARKSPUR-PROJECTS status", "larkspur-projects"],
    ["why did Larkspur Project fall", "larkspur-projects"],
    ["why did Larkpsur traffic drop", "larkspur-projects"],
    ["keepsafe-otters.com is slow", "ottervault"],
    ["otter vault signups", "ottervault"],
    ["otervault signups", "ottervault"],
    ["quick ping signups", "quickping"],
    ["kestral churn", "kestrel"],
    ["how is pinwheel bakery doing", "pinwheel-bakery"],
    ["how is tract doing", "tract"],
  ])("%s", (text, space) => expect(meantBy(text, all).named).toEqual([space]));

  it.each(["sign the contract today", "my tractor broke", "why did traffic drop", "find 100 buyers", "which business has the best traffic"])("takes no name from: %s", (text) => {
    expect(meantBy(text, all)).toMatchObject({ named: [], unsure: [] });
  });

  it.each([
    ["how is pinwheel doing", "pinwheel", ["pinwheel-bakery", "pinwheel-walks"]],
    ["what projects should i work on", "projects", ["larkspur-projects"]],
    ["ping me when it falls", "ping", ["quickping"]],
    ["the analytics are wrong", "analytics", ["kestrel"]],
  ])("stays unsure: %s", (text, word, spaces) => {
    expect(meantBy(text, all)).toMatchObject({ named: [], unsure: [{ word, spaces }] });
  });
});
