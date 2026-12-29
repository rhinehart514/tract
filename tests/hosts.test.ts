import { describe, expect, it } from "vitest";
import { ownHostOf } from "../src/core/hosts.ts";
import type { ArchNode } from "../src/core/types.ts";

const page = (url: string): ArchNode => ({ id: url, label: url, kind: "surface", url }) as ArchNode;

describe("the product's own site", () => {
  it("is the host most of its pages share, www or not", () => {
    expect(ownHostOf([page("https://www.strelva.com"), page("https://strelva.com/check"), page("https://dev.to/strelva")])).toBe("strelva.com");
    expect(ownHostOf([])).toBeNull();
  });
});
