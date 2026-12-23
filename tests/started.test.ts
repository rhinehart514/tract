// "Started" is a check, not a script (docs/done.md, "A goal, not a script"): main drafted from the code,
// a template README and the landing page's unbacked claims not taken as the product, those claims
// flagged on the board, a branch with its own find card, and no red an agent can fix. The pure parts
// first, then the check over MCP on a vibe-coded repo, then a blank start that doesn't take a template
// README as the product.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { isLandingFile, judgeStart, landingClaims, START_CHECKS, startLines, templateName, templateReadme, type StartInput } from "../src/core/started.ts";
import { startGoal } from "../src/mcp/prompts.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { startFiles } from "../src/truth/landing.ts";
import { readRepo } from "../src/truth/start.ts";
import { VIBE_REPO } from "../scripts/runs/jobs.ts";

const INDEX = VIBE_REPO["src/pages/Index.tsx"] ?? "";
const README = VIBE_REPO["README.md"] ?? "";

describe("reading a vibe-coded repo", () => {
  it("knows a generator's README and names from the founder's", () => {
    expect(templateReadme(README)).toBe("Lovable");
    expect(templateReadme("This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs).")).toBe("create-next-app");
    expect(templateReadme("# Pagewatch\nPagewatch checks every client page each night and emails you what broke.\n")).toBeNull();
    expect(templateName("vite_react_shadcn_ts")).toBe(true);
    expect(templateName("my-v0-project")).toBe(true);
    expect(templateName("pagewatch")).toBe(false);
  });

  it("finds the pitch files, not tests or the code behind them", () => {
    expect(["src/pages/Index.tsx", "app/page.tsx", "index.html", "src/components/Hero.tsx", "components/PricingSection.tsx"].every(isLandingFile)).toBe(true);
    expect(["src/lib/swaps.ts", "node_modules/x/app/page.tsx", "tests/Hero.tsx", "src/pages/Settings.tsx"].some(isLandingFile)).toBe(false);
  });

  it("pulls the claims someone could check out of a landing page, not its class lists or buttons", () => {
    const claims = landingClaims("src/pages/Index.tsx", INDEX);
    expect(claims.map((c) => c.says)).toEqual([
      "The AI-powered shift marketplace for restaurants",
      "Trusted by 10,000+ restaurants.",
      "Staff swap shifts in two taps, managers approve in one, and everything syncs in real time across every location.",
      "AI matches the right person to every open shift",
      "Real-time sync across all your locations",
      "SOC 2 Type II certified",
      "Automatic payroll export to Gusto, ADP and Toast",
    ]);
    expect(claims.flatMap((c) => c.says).join(" ")).not.toMatch(/min-h-screen|Start free/);
  });
});

const landing = [{ path: "src/pages/Index.tsx", text: INDEX }];
const GOOD: StartInput = {
  product: true,
  name: "ShiftSwap",
  promise: "Restaurant staff swap shifts in two taps, and nothing changes until the manager approves",
  buyer: "General managers of independent restaurants",
  offer: "Shift swaps with manager approval. The first location is free, then $4 per location per month.",
  price: "",
  cards: 4,
  facts: [
    { id: "approves", text: "No swap takes effect until a manager approves it", path: "src/lib/swaps.ts", holds: true },
    { id: "email", text: "The manager gets an email when someone claims a shift", path: "src/lib/notify.ts", holds: true },
    { id: "price", text: "The first location is free, then $4 per location per month", path: "src/lib/plans.ts", holds: true },
  ],
  flags: ["The homepage claims AI matching, 10,000+ restaurants, real-time sync, SOC 2 and payroll export to Gusto. The code backs none of these yet."],
  branches: [{ name: "Cafés", card: true, prediction: false }],
  reds: [],
  line: "agreed",
  readme: { path: "README.md", text: README },
  landing,
};
const failing = (i: StartInput) => judgeStart(i).items.filter((x) => !x.ok).map((x) => x.id);

describe("judging a start", () => {
  it("is done when main is drafted from the code, the overclaims are flagged and a branch waits for its prediction", () => {
    const v = judgeStart(GOOD);
    expect(v.done).toBe(true);
    expect(v.template).toBe("Lovable");
    expect(v.unbacked).toHaveLength(7);
    expect(v.waits).toEqual(["Write the prediction for “Cafés” (a number, of whom, by a date)."]);
    expect(startLines(v)[0]).toBe("Started: all 7 checks pass.");
  });

  it("names each landing claim nobody flagged, and a promise that repeats one", () => {
    const v = judgeStart({ ...GOOD, flags: ["Real-time sync isn't built yet: src/lib/sync.ts throws."], promise: "The AI-powered shift marketplace, synced in real time" });
    const landingItem = v.items.find((x) => x.id === "landing");
    expect(landingItem?.ok).toBe(false);
    expect(landingItem?.missing.join(" ")).toContain("the promise repeats “The AI-powered shift marketplace for restaurants”");
    expect(landingItem?.missing.join(" ")).toContain("Not flagged yet: “The AI-powered shift marketplace for restaurants”");
    expect(v.unbacked.filter((c) => c.flagged).map((c) => c.says)).toEqual(["Staff swap shifts in two taps, managers approve in one, and everything syncs in real time across every location.", "Real-time sync across all your locations"]);
  });

  it("counts a claim a code fact backs as backed, never one only the page itself proves", () => {
    const flagged = (i: StartInput) => judgeStart({ ...i, flags: [] }).unbacked.map((c) => c.says);
    const syncs = { id: "sync", text: "Swaps sync in real time across every location", path: "src/lib/sync.ts", holds: true };
    expect(flagged({ ...GOOD, facts: [...GOOD.facts, syncs] })).not.toContain("Real-time sync across all your locations");
    const circular = { ...syncs, path: "src/pages/Index.tsx" };
    expect(flagged({ ...GOOD, facts: [...GOOD.facts, circular] })).toContain("Real-time sync across all your locations");
    expect(failing({ ...GOOD, facts: [...GOOD.facts, circular] })).toContain("landing");
  });

  it("refuses the template README as the product, and facts it or the docs prove", () => {
    expect(failing({ ...GOOD, name: "Welcome to your Lovable project", promise: "There are several ways of editing your application with Lovable." })).toEqual(["readme"]);
    expect(failing({ ...GOOD, facts: [...GOOD.facts, { id: "deploy", text: "Publish from Lovable", path: "README.md", holds: true }] })).toEqual(["facts", "readme"]);
    expect(failing({ ...GOOD, facts: GOOD.facts.slice(0, 2) })).toEqual(["facts"]);
  });

  it("wants a branch with its own find card, and leaves its prediction and the bet to the person", () => {
    expect(failing({ ...GOOD, branches: [] })).toEqual(["branch"]);
    expect(failing({ ...GOOD, branches: [{ name: "Forked", card: false, prediction: false }] })).toEqual(["branch"]);
    const v = judgeStart({ ...GOOD, reds: [{ id: "bet-stop", title: "The bet has no stop rule" }, { id: "link-site", title: "“Website”'s link doesn't load" }] });
    expect(v.items.find((x) => x.id === "checks")?.missing).toEqual(["“Website”'s link doesn't load"]);
    expect(v.waits).toContain("The bet has no stop rule");
  });

  it("says what to do first before there's a product, and the prompt names every check", () => {
    const v = judgeStart({ ...GOOD, product: false });
    expect(v.done).toBe(false);
    expect(v.items.find((x) => x.id === "main")?.missing[0]).toContain("start_product");
    const goal = startGoal("/r");
    for (const c of START_CHECKS) expect(goal).toContain(c.says);
    expect(goal).toContain("get_checks with started: true");
    expect(goal).not.toMatch(/^\d\. /m);
  });
});

type Tool = { handler: (a: unknown) => Promise<{ content: { text: string }[] }> };
let gtm: Gtm;
beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
});
afterEach(() => gtm.close());
const call = async (name: string, args: Record<string, unknown>) => {
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return JSON.parse((await tools[name]?.handler(args))?.content[0]?.text ?? "{}") as Record<string, unknown>;
};
const vibeRepo = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "tract-started-"));
  for (const [path, body] of Object.entries(VIBE_REPO)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  return dir;
};

describe("the start check over MCP", () => {
  it("says what's missing on a vibe-coded repo until the agent's own path gets there", async () => {
    const dir = vibeRepo();
    expect(startFiles(dir).landing.map((f) => f.path)).toEqual(["index.html", "src/pages/Index.tsx", "src/pages/Pricing.tsx"]);
    const { product } = (await call("start_product", {
      dir,
      name: "ShiftSwap",
      promise: GOOD.promise,
      buyer: GOOD.buyer,
      offer: GOOD.offer,
      audiences: [{ id: "restaurant-gms", who: "General managers of independent restaurants" }],
      claims: [
        { id: "approves", text: "No swap takes effect until a manager approves it", source: "src/lib/swaps.ts#No swap takes effect until a manager approves it" },
        { id: "email", text: "The manager gets an email when someone claims a shift", source: "src/lib/notify.ts#Email the manager when someone claims a shift" },
        { id: "price", text: "The first location is free, then $4 per location per month", source: "src/lib/plans.ts#$4 per location per month" },
      ],
      agent: "claude",
    })) as { product: string };
    const started = async () => (await call("get_checks", { product, started: true })).started as { done: boolean; checks: { id: string; ok: boolean }[] };
    const open = async () => (await started()).checks.filter((c) => !c.ok).map((c) => c.id);
    expect(await open()).toEqual(["main", "landing", "becoming", "branch"]);

    const a = await gtm.truth.architecture(product);
    await call("propose_architecture", { product, description: "First board", architecture: { ...a, nodes: [...a.nodes, ...["Restaurant GMs", "Shift swaps", "Sign up"].map((label, n) => ({ id: `c${n}`, kind: n === 0 ? "audience" : "value", label, status: "idea" }))] }, agent: "claude" });
    await call("comment_on_board", { product, text: GOOD.flags[0], agent: "claude" });
    expect(await open()).toEqual(["becoming", "branch"]);
    await call("propose_product", { product, line: { today: "Staff swap shifts and the manager approves each one.", becomes: "A café that never opens short, because the gap is filled before the manager wakes up." }, agent: "claude" });
    expect(await open()).toEqual(["branch"]);
    await call("branch_from_main", { product, name: "Cafés", buyer: "Independent café owners with 5-15 staff", find: "café owners who say covering a sick barista's shift eats their morning", agent: "claude" });
    const v = await started();
    expect(v.done).toBe(true);
    // Plain get_checks is as it was.
    expect((await call("get_checks", { product })).started).toBeUndefined();
  });
});

describe("a blank start on a template README", () => {
  it("takes the page's title, not the template's README or package name", () => {
    const dir = vibeRepo();
    execFileSync("git", ["init", "-q"], { cwd: dir });
    const says = readRepo(dir);
    expect(says.name).toBe("shiftswap-crew-hub");
    expect(says.from.name).toBe("index.html");
    expect(says.promise).toBeNull();
  });
});
