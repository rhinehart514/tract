// The number a card leads with when it has several: never just the newest.
import { describe, expect, it } from "vitest";
import type { Reading } from "../src/core/types.ts";
import { leadOf } from "../src/core/noise.ts";

const r = (label: string, value: number, history: number[], before: number | null = null): Reading => ({ nodeId: "jobs", label, value, period: "", source: "api", at: "", before, history });

describe("leadOf", () => {
  it("leads with the main number, not a side number recorded after it", () => {
    // Newest first, as the store returns them.
    expect(leadOf([r("sources failing", 30, [30]), r("open jobs", 3659, [3659])])?.label).toBe("open jobs");
  });
  it("leads with the one tracked longest", () => {
    expect(leadOf([r("big once", 9000, [9000]), r("weekly visitors", 120, [90, 100, 120])])?.label).toBe("weekly visitors");
  });
  it("leads with a real drop over anything else", () => {
    expect(leadOf([r("open jobs", 3659, [3600, 3659]), r("sign-ups", 22, [41, 22], 41)])?.label).toBe("sign-ups");
  });
  it("has nothing to lead with when nothing was read", () => {
    expect(leadOf(undefined)).toBeNull();
    expect(leadOf([])).toBeNull();
  });
});
