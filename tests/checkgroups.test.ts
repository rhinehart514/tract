// Checks counted as things to do, and a slipped quote put back in the person's own words.

import { describe, expect, it } from "vitest";
import { groupChecks } from "../src/core/checkgroups.ts";
import { quoteFix } from "../src/core/firsttouch.ts";
import type { GtmCheck } from "../src/core/types.ts";

const check = (id: string, extra: Partial<GtmCheck> = {}): GtmCheck => ({ id, level: "fail", title: id, detail: "", card: null, asset: null, ...extra });

describe("groupChecks", () => {
  it("makes copy failing for one reason one thing, ranked by how many it clears", () => {
    const groups = groupChecks([
      check("facts-unsure", { level: "warn" }),
      ...[1, 2, 3].map((n) => check(`copy-${n}`, { cause: "needs the prediction", touch: true })),
      check("copy-4", { cause: "their rules aren't read yet", touch: true }),
    ]);
    expect(groups.map((g) => g.title)).toEqual(["3 first touches need the prediction", "facts-unsure", "copy-4"]);
    expect(groups[0]?.checks).toHaveLength(3);
    expect(groups[2]?.cause).toBe("their rules aren't read yet");
  });

  it("says copy that isn't a reply as copy, and a reason with no verb after a colon", () => {
    const [g] = groupChecks([check("a", { cause: "too long for X" }), check("b", { cause: "too long for X", touch: true })]);
    expect(g?.title).toBe("2 pieces of copy: too long for X");
  });

  it("leaves checks with no cause as they are", () => {
    expect(groupChecks([check("bet-stop"), check("numbers", { level: "warn" })]).map((g) => g.id)).toEqual(["bet-stop", "numbers"]);
  });
});

describe("quoteFix", () => {
  const theirs = ["I didn't get the most sleep because of insane raining and mice in the walls scratching it also the attic"];

  it("puts their exact words back between the quote marks, keeping the opening capital", () => {
    expect(quoteFix(`"Mice in the walls scratching, also the attic" is a miserable thing to hear at night.`, theirs)).toBe(`"Mice in the walls scratching it also the attic" is a miserable thing to hear at night.`);
  });

  it("leaves a reply alone when its quote is already theirs, or nothing like it", () => {
    expect(quoteFix(`"mice in the walls scratching it also the attic" sounds rough.`, theirs)).toBeNull();
    expect(quoteFix(`"we sell sensor kits for every home" sounds rough.`, theirs)).toBeNull();
  });
});
