import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb } from "../src/core/db.ts";
import { lintMessage, unbackedFigures } from "../src/core/lint.ts";
import { Gtm } from "../src/core/service.ts";
import { loadTruth, parseClaims } from "../src/core/truth.ts";
import { buildServer } from "../src/mcp/server.ts";

const EXAMPLE = fileURLToPath(new URL("../examples/strelva", import.meta.url));

const copyProduct = (slug: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `gtm-${slug}-`));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "gtm", "gtm.md");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${slug}`));
  return dir;
};

let gtm: Gtm;
let dirA: string;

beforeEach(() => {
  gtm = new Gtm(openDb(":memory:"));
  dirA = copyProduct("alpha");
  gtm.register(dirA);
  gtm.register(copyProduct("beta"));
});

const writeAndApprove = (product: string, email: string, url: string) => {
  const { card } = gtm.addSignal({ product, title: "Agency post", sourceUrl: url, person: { name: "Dana", email } });
  gtm.act(card.id, "write");
  gtm.saveDraft(card.id, { to: email, subject: "client repos", body: "Dana, saw your post about client repos. Would owner approval help you?" });
  return card.id;
};

describe("truth files", () => {
  it("parses the example and versions it", () => {
    const t = loadTruth(EXAMPLE);
    expect(t.product).toBe("strelva");
    expect(t.pillars).toHaveLength(3);
    expect(t.plays.map((p) => p.id)).toEqual(["agency-agents", "registry"]);
    expect(t.version).toMatch(/^[0-9a-f]{8}$/);
  });

  it("changes version when a truth file changes, and marks old cards stale", () => {
    const { card } = gtm.addSignal({ product: "alpha", title: "x" });
    expect(gtm.detail(card.id).stale).toBe(false);
    writeFileSync(join(dirA, "gtm", "claims.md"), "- price: $20/site (source: plans.ts)\n");
    expect(gtm.detail(card.id).stale).toBe(true);
  });

  it("reads claim lines", () => {
    expect(parseClaims("- price: $20/site (source: src/plans.ts)\nnot a claim")).toEqual([
      { key: "price", text: "$20/site", source: "src/plans.ts" },
    ]);
  });
});

describe("message checks", () => {
  it("flags figures that no claim backs", () => {
    expect(unbackedFigures("It costs $30/site for 40 agencies", ["$20/site"])).toEqual(["$30/site", "40"]);
    expect(unbackedFigures("It costs $20/site", ["$20/site"])).toEqual([]);
  });

  it("passes a short, single-ask message", () => {
    const checks = lintMessage("client repos", "Dana, saw your post. Would owner approval help you?", { claimTexts: [], avoid: [], firstTouch: true });
    expect(checks.filter((c) => !c.ok).map((c) => c.id)).toEqual([]);
  });

  it("fails long, linked, multi-ask messages", () => {
    const body = `${"word ".repeat(120)} 50% off at https://x.com? Really? `;
    const failed = lintMessage("FREE offer 50% off now", body, { claimTexts: [], avoid: [], firstTouch: true }).filter((c) => !c.ok).map((c) => c.id);
    expect(failed).toEqual(expect.arrayContaining(["words", "asks", "links", "subject", "claims"]));
  });
});

describe("approval and sending", () => {
  it("drops approval when the text changes after approving", () => {
    const id = writeAndApprove("alpha", "dana@lakeview.example", "https://e.example/1");
    gtm.approve(id);
    expect(gtm.card(id).lane).toBe("approved");
    gtm.saveDraft(id, { to: "dana@lakeview.example", subject: "client repos", body: "Changed text. Would owner approval help?" });
    expect(gtm.card(id).lane).toBe("writing");
    expect(() => gtm.markSent(id)).toThrow(/Approve/);
  });

  it("blocks unbacked claims at approval", () => {
    const { card } = gtm.addSignal({ product: "alpha", title: "x", person: { name: "Dana", email: "d@x.example" } });
    gtm.act(card.id, "write");
    gtm.saveDraft(card.id, { to: "d@x.example", subject: "repos", body: "We serve 400 agencies. Want in?" });
    expect(() => gtm.approve(card.id)).toThrow(/Unbacked figures: 400/);
  });

  it("caps one email a week per person across every product", () => {
    const a = writeAndApprove("alpha", "dana@lakeview.example", "https://e.example/a");
    gtm.approve(a);
    gtm.markSent(a);
    const b = writeAndApprove("beta", "DANA@lakeview.example", "https://e.example/b");
    expect(() => gtm.approve(b)).toThrow(/already got an email/);
  });
});

describe("learning from clicks", () => {
  it("proposes a rule after the same not-a-fit reason three times, and accepting writes voice.md", () => {
    for (let i = 0; i < 3; i++) {
      const { card } = gtm.addSignal({ product: "alpha", title: `t${i}`, sourceUrl: `https://e.example/n${i}` });
      gtm.act(card.id, "not_a_fit", "Too small");
    }
    const rule = gtm.state().rules[0];
    expect(rule?.text).toMatch(/Too small/);
    gtm.decideRule(rule?.id ?? 0, "accepted");
    expect(readFileSync(join(dirA, "gtm", "voice.md"), "utf8")).toMatch(/Too small/);
  });
});

describe("mcp", () => {
  it("gives agents no tool that approves or sends", async () => {
    const server = buildServer(gtm);
    const names = Object.keys((server as unknown as { _registeredTools: Record<string, unknown> })._registeredTools ?? {});
    expect(names.length).toBeGreaterThan(5);
    expect(names.some((n) => /approve|send|sent/.test(n))).toBe(false);
  });
});

describe("find scoring", () => {
  it("rates relevance to the buyer, and drops disqualified matches", async () => {
    const { scoreFit } = await import("../src/sources/find.ts");
    const t = loadTruth(EXAMPLE);
    const play = t.plays[0] ?? { trigger: "" };
    const fit = scoreFit("Our agency runs client sites from repos and we use Claude Code on care plans", t, play);
    const jobs = scoreFit("New grad internships 2027 list", t, play);
    const wix = scoreFit("Agency moving client sites to Wix templates", t, play);
    expect(fit).toBeGreaterThan(60);
    expect(jobs).toBeLessThan(40);
    expect(wix).toBeLessThan(fit);
  });
});
