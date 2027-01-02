// Which code this process runs (src/shared/build.ts).
import { describe, expect, it } from "vitest";
import { build } from "../src/shared/build.ts";

describe("which code this process runs", () => {
  it("knows this checkout's commit", () => {
    expect(build().commit).toMatch(/^[0-9a-f]{10}$/);
  });
});
