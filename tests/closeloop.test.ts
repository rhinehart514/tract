import { describe, expect, it } from "vitest";
import { countsItself, proposeBinding } from "../src/core/binding.ts";
import { CHANNEL_DEFS } from "../src/core/channels.ts";
import { proofBadge, proofLine, proofPage } from "../src/core/proof.ts";
import { isWebUrl, tagLinks } from "../src/core/ref.ts";

const ctx = (granted: string[] = [], connected: string[] = []) => ({ name: "Acme", granted, connected, code: { tools: [], site: null } });

describe("a bet that counts itself", () => {
  it("needs nothing when it counts products with results", () => {
    const p = proposeBinding({ primary: "Products with results", test: { by: "2027-02-01", pass: "3 products with results tied to their links" } }, ctx());
    expect(countsItself(p)).toBe(true);
  });
  it("needs nothing when a granted tool sees it", () => {
    const p = proposeBinding({ primary: "Kits sold", test: { by: "2027-02-15", pass: "10 kits sold" } }, ctx(["claude.ai Stripe"]));
    expect(p?.step).toBeNull();
    expect(countsItself(p)).toBe(true);
  });
  it("still asks when a tool has to be granted first", () => {
    const p = proposeBinding({ primary: "Kits sold", test: { by: "2027-02-15", pass: "10 kits sold" } }, ctx([], ["claude.ai Stripe"]));
    expect(p?.step).toBe("Let Claude read Stripe for Acme");
    expect(countsItself(p)).toBe(false);
  });
  it("defers to a count the person chose", () => {
    const p = proposeBinding({ primary: "Products with results", test: { by: "2027-02-01", pass: "3 products with results" } }, ctx());
    if (!p) throw new Error("no proposal");
    expect(countsItself(p, { ...p.binding, from: "you" })).toBe(false);
    expect(countsItself(null)).toBe(false);
  });
});

describe("a post leaves in one click", () => {
  const body = tagLinks("We shipped it: https://tract.dev/changes", "launch");
  it("opens X and Bluesky with the words and the ref", () => {
    const d = CHANNEL_DEFS.post.deliveries({ to: "", subject: "", title: "", body }, null);
    expect(d.map((x) => x.label)).toEqual(["Open X", "Open Bluesky"]);
    expect(decodeURIComponent(d[0]?.url ?? "")).toContain("ref=launch");
  });
  it("goes to the thread first when it's a reply", () => {
    const d = CHANNEL_DEFS.post.deliveries({ to: "", subject: "", title: "", body }, "https://bsky.app/profile/x/post/1");
    // Its words go on the clipboard in the same click, to paste into the reply.
    expect(d[0]).toEqual({ label: "Open the thread to reply", url: "https://bsky.app/profile/x/post/1", paste: true });
  });
});

describe("the proof page and badge", () => {
  const facts = [
    { text: "tract check fails when a fact's code changes", status: "verified" as const, anchor: { kind: "file" as const, raw: "src/cli.ts", path: "src/cli.ts" } },
    { text: "Agents never send", status: "unverified" as const, anchor: null },
  ];
  it("counts what the code proves", () => {
    expect(proofLine({ facts })).toBe("1 of 2 facts proven by code");
    expect(proofLine({ facts: facts.slice(0, 1) })).toBe("1 fact proven by code");
  });
  it("is green only when every fact holds", () => {
    expect(proofBadge({ facts: facts.slice(0, 1) })).toContain("#2f9e44");
    expect(proofBadge({ facts })).not.toContain("#2f9e44");
    expect(proofBadge({ facts })).toMatch(/^<svg [^>]*aria-label="tract: 1 of 2 facts proven by code"/);
  });
  it("puts each fact beside its proof, and the bet's number", () => {
    const md = proofPage({ name: "Tract", facts, bet: { says: "Results become visible", n: 0, pass: "3 products", by: "2027-02-01" }, commit: "abc1234", today: "2026-12-07" });
    expect(md).toContain("| tract check fails when a fact's code changes | [src/cli.ts](src/cli.ts) | ✓ |");
    expect(md).toContain("| Agents never send | none yet | not proven yet |");
    expect(md).toContain("0 so far, against 3 products by 2027-02-01.");
    expect(md).toContain("at abc1234");
  });
  it("links a phrase proof to the line it watches, and says only that line is watched", () => {
    const keep = { text: "Keeps your last 5 releases", status: "verified" as const, anchor: { kind: "phrase" as const, raw: "src/release.js#KEEP_RELEASES = 5", path: "src/release.js", phrase: "KEEP_RELEASES = 5" }, line: 12 };
    const md = proofPage({ name: "Canalside", facts: [keep], bet: null, commit: null, today: "2026-12-07" });
    expect(md).toContain("| Keeps your last 5 releases | [src/release.js:12](src/release.js#L12) | ✓ |");
    expect(md).not.toContain("stops a commit that makes one of these untrue");
    expect(md).toContain("it doesn't read the code around it");
  });
});

describe("a thread Tract opens", () => {
  it("is a web address, never a script", () => {
    expect(isWebUrl("https://news.ycombinator.com/item?id=1")).toBe(true);
    expect(isWebUrl("http://example.com")).toBe(true);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl("data:text/html,hi")).toBe(false);
    expect(isWebUrl("not a url")).toBe(false);
  });
});
