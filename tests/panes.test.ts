// The sentence reader against both halves (docs/adr/0055). The half it was written against must all
// read; the half set aside is measured and printed, with a floor so it can't quietly get worse.

import { describe, expect, it } from "vitest";
import { readPanes } from "../src/core/panesaid.ts";
import { NOT_A_PLACE, WRITTEN_AGAINST, type Sentence } from "./panes-sentences.ts";
import { SET_ASIDE, SET_ASIDE_NOT_A_PLACE } from "./panes-heldout.ts";

export const BUSINESSES = [{ space: "kestrel", name: "Kestrel" }, { space: "larkspur-works", name: "Larkspur Works" }];

// What was wrong with a reading, or "" when it's what was expected.
export const miss = (s: Sentence): string => {
  const got = readPanes(s.say, BUSINESSES);
  if (!got) return "read as no place";
  const want = s.panes.map((p) => p.split(" ").sort().join(" ")).sort();
  const have = got.panes.map((p) => [p.kind, ...p.tags].sort().join(" ")).sort();
  if (want.join("|") !== have.join("|")) return `panes ${have.join(" | ")}`;
  const on = got.only.length ? [...got.only].sort() : got.on;
  if (s.on && (Array.isArray(s.on) ? (Array.isArray(on) ? on : [on]).join() !== [...s.on].map((x) => (x === "larkspur" ? "larkspur-works" : x)).sort().join() : on !== (s.on === "here" ? null : s.on))) return `on ${JSON.stringify(on)}`;
  if (s.as && !got.panes.some((p) => p.as === s.as)) return `form ${got.panes.map((p) => p.as).join()}`;
  if (s.group && !got.panes.every((p) => p.group === s.group || p.kind === "business")) return `group ${got.panes.map((p) => p.group).join()}`;
  if (s.lead && !(got.panes[0]?.kind === s.lead && got.panes.slice(1).every((p) => p.follows === got.panes[0]?.id))) return `lead ${got.panes[0]?.kind}`;
  return "";
};

describe("a sentence that asks to see things", () => {
  it.each(WRITTEN_AGAINST)("$say", (s) => expect(miss(s)).toBe(""));
  it.each(NOT_A_PLACE)("goes where it did before: %s", (say) => expect(readPanes(say, BUSINESSES)).toBeNull());

  it("measures the half set aside", () => {
    const wrong = SET_ASIDE.flatMap((s) => ((m) => (m ? [`${s.say} -> ${m}`] : []))(miss(s)));
    const taken = SET_ASIDE_NOT_A_PLACE.filter((say) => readPanes(say, BUSINESSES) !== null);
    console.log(`set aside: ${SET_ASIDE.length - wrong.length} of ${SET_ASIDE.length} read right, ${SET_ASIDE_NOT_A_PLACE.length - taken.length} of ${SET_ASIDE_NOT_A_PLACE.length} left alone\n${[...wrong, ...taken.map((t) => `${t} -> made panes`)].join("\n")}`);
    // The first run of this half read 31 of 36, and nothing was taught from its misses' words.
    expect(SET_ASIDE.length - wrong.length).toBeGreaterThanOrEqual(31);
    expect(taken).toEqual([]);
  });

  it("says what it didn't read, once, and never takes a filler word", () => {
    const got = readPanes("a place to see objectives and the zorbles beside money", BUSINESSES);
    expect(got?.panes.map((p) => p.kind)).toEqual(["goal", "money"]);
    expect(got?.unread).toEqual(["zorbles"]);
  });
});
