// The eval suite can't be talked into a pass: what it reads from EVALS.md, and how it calls one.

import { describe, expect, it } from "vitest";
import { criteria, mismatch } from "../evals/contract.ts";
import { CHECKS } from "../evals/index.ts";
import { verdictOf } from "../evals/types.ts";

const ok = { tried: "x", ok: true, saw: "" };
describe("the eval suite", () => {
  it("has one check for each row of EVALS.md", () => {
    // How many rows there are is EVALS.md's to say; it never gets shorter than it first was.
    expect(criteria().length).toBeGreaterThanOrEqual(21);
    expect(mismatch(criteria(), Object.keys(CHECKS))).toBeNull();
  });
  it("won't run with a check dropped or made up", () => {
    const ids = Object.keys(CHECKS);
    expect(mismatch(criteria(), ids.slice(1))).toContain(`No check: ${ids[0] ?? ""}`);
    expect(mismatch(criteria(), [...ids, "Easy one"])).toMatch(/No row: Easy one/);
  });
  it("passes only what was all tried and all held", () => {
    expect(verdictOf({ probes: [ok], untested: [] })).toBe("pass");
    expect(verdictOf({ probes: [ok], untested: ["y"] })).toBe("unproven");
    expect(verdictOf({ probes: [], untested: [] })).toBe("unproven");
    expect(verdictOf({ probes: [ok, { ...ok, ok: false }], untested: [] })).toBe("fail");
  });
});
