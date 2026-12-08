import { describe, expect, it } from "vitest";
import { canTab, nextStop, type FocusCandidate } from "../web/src/lib/focus.ts";

const button: FocusCandidate = { tabIndex: 0, disabled: false, hidden: false, ariaHidden: false, inert: false, guard: false, width: 40, height: 32 };

describe("where Tab lands in a sheet", () => {
  it("visits a real control", () => {
    expect(canTab(button)).toBe(true);
  });

  it("skips a switch's hidden checkbox, so Tab gets past the first switch", () => {
    // Base UI's <input type="checkbox" tabindex="-1" aria-hidden="true">, 1px and clipped.
    expect(canTab({ ...button, tabIndex: -1, ariaHidden: true, width: 1, height: 1 })).toBe(false);
    expect(canTab({ ...button, tabIndex: -1 })).toBe(false);
    expect(canTab({ ...button, ariaHidden: true })).toBe(false);
    expect(canTab({ ...button, width: 1, height: 1 })).toBe(false);
  });

  it("skips what's disabled, hidden, inert or a focus guard", () => {
    expect(canTab({ ...button, disabled: true })).toBe(false);
    expect(canTab({ ...button, hidden: true })).toBe(false);
    expect(canTab({ ...button, inert: true })).toBe(false);
    expect(canTab({ ...button, guard: true })).toBe(false);
  });

  it("wraps round both ways", () => {
    expect(nextStop(3, 2, false)).toBe(0);
    expect(nextStop(3, 0, true)).toBe(2);
    expect(nextStop(3, -1, false)).toBe(0);
    expect(nextStop(3, -1, true)).toBe(2);
    expect(nextStop(3, 1, false)).toBe(2);
  });
});
