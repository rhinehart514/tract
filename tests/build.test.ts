// Version skew: every Cofork process says which code it runs (src/shared/build.ts), and the app lists
// the ones that differ from its own, in words a person reads.
import { describe, expect, it } from "vitest";
import { build, skewOf, type Running } from "../src/shared/build.ts";

const at = (role: Running["role"], pid: number, commit: string, version = "0.1.0"): Running => ({ role, pid, started: "", dev: false, build: { commit, dirty: false, version, source: "/x" } });

describe("which code each Cofork process runs", () => {
  it("knows this checkout's commit", () => {
    expect(build().commit).toMatch(/^[0-9a-f]{10}$/);
  });

  it("names only the processes on other code", () => {
    const me = at("app", 1, "aaaaaaaaaa");
    expect(skewOf(me, [me, at("tools", 2, "aaaaaaaaaa"), at("store", 3, "bbbbbbbbbb")])).toEqual(["The store's host runs bbbbbbbbbb, the app runs aaaaaaaaaa"]);
  });

  it("compares installed packages by version", () => {
    expect(skewOf(at("app", 1, ""), [at("tools", 2, "", "0.1.0")])).toEqual([]);
    expect(skewOf(at("app", 1, ""), [at("tools", 2, "", "0.2.0")])).toEqual(["Cofork's tools for agents runs 0.2.0, the app runs 0.1.0"]);
  });
});
