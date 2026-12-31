import { describe, expect, it } from "vitest";
import { oldLink, sheetOf, withSheet } from "../web/src/lib/route.ts";

describe("a sheet over any place", () => {
  it("opens and closes, leaving the place as it was", () => {
    for (const place of ["#/", "#/waiting", "#/in/acme", "#/in/acme?at=%2Fpricing"]) {
      for (const sheet of ["settings"] as const) {
        const open = withSheet(place, sheet);
        expect(sheetOf(open)).toBe(sheet);
        expect(withSheet(open, null)).toBe(place);
      }
      expect(sheetOf(place)).toBeNull();
    }
    expect(withSheet("", "settings")).toBe("#/s/settings");
    expect(withSheet("", null)).toBe("#/");
    expect(withSheet("#/in/acme?at=x", "settings")).toBe("#/in/acme/s/settings?at=x");
  });
});

describe("links to screens that are gone", () => {
  it("go to every business", () => {
    expect(oldLink("#/map")).toBe("");
    expect(oldLink("#/map?at=acme%2Fflow%2Fx")).toBe("");
    expect(oldLink("#/in/acme/s/start")).toBe("");
  });
  it("name their product, whatever card or panel they pointed at", () => {
    expect(oldLink("#/p/acme")).toBe("acme");
    expect(oldLink("#/p/acme/b/pricing")).toBe("acme");
    expect(oldLink("#/p/acme/b/pricing/s/settings?tab=activity")).toBe("acme");
    expect(oldLink("#/p/my%20app/b/a%2Fb")).toBe("my app");
    expect(oldLink("#/in/acme")).toBeNull();
    expect(oldLink("#/")).toBeNull();
  });
});
