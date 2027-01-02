// The way in and the way back: `tract init` reads what the repo says about itself, "what you
// shipped" counts only work since Tract started following the product, and the morning digest
// (one notification, a LaunchAgent) brings the person back.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { dropLease, noteJob, takeLease } from "../src/canvas/schedule.ts";
import { localDay } from "../src/core/dates.ts";
import type { Decision } from "../src/core/decide.ts";
import { morningCheck, seenOf, type BranchTally } from "../src/core/morning.ts";
import { digestAtStart, digestPlist, digestPlistXml, digestSummary, installDigest, jobsLine, lastDigest, logDigest, uninstallDigest } from "../src/digest.ts";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { startServer } from "../src/server/http.ts";
import { nodeLauncher, tractAt, trimLog } from "../src/server/launch.ts";
import { memoryStore } from "../src/shared/store.ts";
import { unannounced } from "../src/truth/shipped.ts";
import { marketingNotes, readmePrice, readmeSays, readRepo, startRepo } from "../src/truth/start.ts";
import { readDoc } from "../src/truth/files.ts";

const temp = (name: string) => mkdtempSync(join(tmpdir(), `tract-${name}-`));

describe("tract init reads the repo", () => {
  it("takes the name as the README's title writes it, and the README's first paragraph as the draft promise", () => {
    const dir = temp("init");
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@acme/buffalo-projects", description: "Monorepo" }));
    writeFileSync(join(dir, "README.md"), "# Buffalo Projects\n\n[![CI](https://x/badge.svg)](https://x)\n\n<img src=\"logo.png\">\n\nThe open lab where **Buffalo** builders ship [side projects](https://bp.dev) together.\n\n## Setup\n\nRun it.\n");
    const r = startRepo(dir);
    expect(r.name).toBe("Buffalo Projects");
    expect(r.slug).toBe("buffalo-projects");
    const file = readFileSync(join(dir, r.file), "utf8");
    expect(file).toContain("name: Buffalo Projects");
    expect(file).toContain("The open lab where Buffalo builders ship side projects together.");
    expect(file).not.toContain("Replace with");
    expect(r.says?.from).toEqual({ name: "README.md", promise: "README.md" });
  });

  it("keeps package.json's casing, and prefers its description when it says something", () => {
    const dir = temp("init");
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "rodentRadar", description: "Find where rodents get into a house before they do." }));
    expect(readRepo(dir)).toEqual({ name: "rodentRadar", promise: "Find where rodents get into a house before they do.", from: { name: "package.json", promise: "package.json" } });
  });

  it("drops what a title trails, skips badges and code, and invents nothing when the repo is silent", () => {
    expect(readmeSays("# Tract: go-to-market as code\n\n```sh\nnpm i\n```\n\nEach product's strategy lives next to its code.")).toEqual({ title: "Tract", paragraph: "Each product's strategy lives next to its code." });
    expect(readmeSays("Kit Shop\n========\n\nKits for pest pros, sold in packs of forty.").title).toBe("Kit Shop");
    const dir = temp("silent");
    expect(readRepo(dir)).toEqual({ name: null, promise: null, from: { name: null, promise: null } });
    const r = startRepo(dir);
    // No hint text written as the product's words: what the repo doesn't say stays empty.
    const file = readFileSync(join(dir, r.file), "utf8");
    expect(file).not.toMatch(/Replace with|Who pays, in one line|What they get and what it costs/);
    expect(readDoc(join(dir, r.file))).toMatchObject({ promise: "", buyer: "", offer: "" });
  });

  it("drafts the offer from a price the README states, and leaves the buyer empty", () => {
    expect(readmePrice("# Snowday\n\n```\nPRICE=$9/month\n```\n\nTexts when school closes.\n\n## Pricing\n\n- **$4/month** per family. Cancel any time.\n")).toEqual({ price: "$4/month per family", sentence: "$4/month per family." });
    expect(readmePrice("Save $5 on your first order.")).toBeNull();
    expect(readmePrice("Plans start at $12 per seat a month, billed yearly.")?.price).toBe("$12 per seat a month");
    const dir = temp("priced");
    writeFileSync(join(dir, "README.md"), "# Snowday\n\nA text the minute your kid's school calls a snow day.\n\nIt costs $4/month per family, across 40+ districts.\n");
    const r = startRepo(dir);
    expect(r.says).toMatchObject({ price: "$4/month per family", offer: "It costs $4/month per family, across 40+ districts.", from: { offer: "README.md" } });
    expect(readDoc(join(dir, r.file))).toMatchObject({ buyer: "", offer: "It costs $4/month per family, across 40+ districts.", price: "$4/month per family" });
    // A line that is only the price sets the price and leaves the offer for the person.
    const bare = temp("bare-price");
    writeFileSync(join(bare, "README.md"), "# Snowday\n\n## Pricing\n\n$4/month per family. Covers 40+ districts.\n");
    expect(readDoc(join(bare, startRepo(bare).file))).toMatchObject({ offer: "", price: "$4/month per family" });
  });

  it("reads the hint text older inits wrote as empty", () => {
    const dir = temp("old-init");
    const r = startRepo(dir);
    const path = join(dir, r.file);
    writeFileSync(path, readFileSync(path, "utf8").replace('buyer: ""', 'buyer: "Who pays, in one line: role, size, situation."').replace('offer: ""', "offer: What they get and what it costs."));
    expect(readFileSync(path, "utf8")).toContain("Who pays, in one line");
    expect(readDoc(path)).toMatchObject({ buyer: "", offer: "" });
  });

  it("reads the marketingskills notes for a start, as data", () => {
    const dir = temp("notes");
    expect(marketingNotes(dir)).toBeNull();
    mkdirSync(join(dir, ".agents"));
    writeFileSync(join(dir, ".agents", "product-marketing.md"), "# Product marketing\n\nWho pays: landlords with 5-50 units.\n");
    expect(marketingNotes(dir)).toContain("landlords with 5-50 units");
  });
});

describe("what you shipped counts only since Tract started following", () => {
  const env = (date?: string) => ({ ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) });
  const commit = (repo: string, m: string, date?: string, file = "f.txt") => {
    writeFileSync(join(repo, file), m);
    execFileSync("git", ["-C", repo, "add", file], { stdio: "ignore", env: env(date) });
    execFileSync("git", ["-C", repo, "commit", "-q", "-m", m], { stdio: "ignore", env: env(date) });
  };
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

  it("never the commit that added the .tract file, nor the history before it", async () => {
    const repo = temp("shipped");
    execFileSync("git", ["init", "-q", repo]);
    commit(repo, "Owners can sign up", daysAgo(5));
    commit(repo, "Add the pricing page", daysAgo(4));
    commit(repo, "init", daysAgo(3), "product.tract");
    commit(repo, "Owners can undo a change", daysAgo(2));
    commit(repo, "Receipts for every change", daysAgo(1));
    expect((await unannounced(repo, null)).commits.map((c) => c.subject)).toEqual(["Receipts for every change", "Owners can undo a change"]);
  });

  it("since a bare day counts from that day's start, not from this time of day", async () => {
    const repo = temp("shipped");
    execFileSync("git", ["init", "-q", repo]);
    commit(repo, "init", daysAgo(3), "product.tract");
    // Yesterday, a second after local midnight: still news when asked about "since yesterday" any time of day.
    const y = new Date(Date.now() - 86_400_000);
    const day = localDay(y.getTime());
    commit(repo, "Slack alerts", new Date(`${day}T00:00:01`).toISOString());
    expect((await unannounced(repo, day)).commits.map((c) => c.subject)).toEqual(["Slack alerts"]);
  });

  it("with the .tract file not committed yet, the work before it was written is history", async () => {
    const repo = temp("shipped");
    execFileSync("git", ["init", "-q", repo]);
    commit(repo, "init", daysAgo(3));
    commit(repo, "Owners can sign up", daysAgo(1));
    writeFileSync(join(repo, "product.tract"), "tract: 1\n");
    expect((await unannounced(repo, null)).commits).toEqual([]);
    commit(repo, "Owners can undo a change", new Date(Date.now() + 120_000).toISOString());
    expect((await unannounced(repo, null)).commits.map((c) => c.subject)).toEqual(["Owners can undo a change"]);
  });
});

describe("the morning digest", () => {
  const d = (product: string, name: string, title: string): Decision => ({ id: "x", kind: "count", title, sub: "", ref: null, product, name, score: 1 });

  it("says how many things wait, then the first by product, and opens its board", () => {
    const s = digestSummary([d("buffalo-projects", "Buffalo Projects", "Count weekly visitors"), d("rodentradar", "RodentRadar", "Write the bet"), d("tract", "Tract", "Check 2 facts")]);
    expect(s?.text).toBe("Tract: 3 things wait on you · Buffalo Projects: count weekly visitors");
    expect(s?.message).toBe("3 things wait on you · Buffalo Projects: count weekly visitors");
    expect(s?.url).toMatch(/\/#\/p\/buffalo-projects$/);
    expect(digestSummary([d("tract", "Tract", "AI Overviews dropped you")])?.text).toBe("Tract: 1 thing waits on you · Tract: AI Overviews dropped you");
    expect(digestSummary([])).toBeNull();
  });

  it("leads with what came back overnight on each branch against its prediction, then what waits", () => {
    const branch = (id: string, name: string, over: Partial<BranchTally["branch"]> = {}): BranchTally["branch"] => ({ id, name, main: id === "main", status: "live", results: {}, n: 0, prediction: null, recommend: null, ...over });
    const yesterday: BranchTally[] = [
      { product: "kitshop", productName: "Kitshop", branch: branch("main", "Main", { results: { reply: 1 } }) },
      { product: "kitshop", productName: "Kitshop", branch: branch("landlords", "Landlords", { results: { reply: 2, visit: 40 }, prediction: { says: "", pass: "3 payments", of: 3, counts: "payment", by: "2026-12-20" } }) },
      { product: "kitshop", productName: "Kitshop", branch: branch("at-19", "At $19", { status: "draft" }) },
    ];
    const seen = seenOf(yesterday);
    const today: BranchTally[] = [
      yesterday[0] as BranchTally,
      { ...(yesterday[1] as BranchTally), branch: branch("landlords", "Landlords", { results: { reply: 4, visit: 90, payment: 1 }, n: 1, prediction: { says: "", pass: "3 payments", of: 3, counts: "payment", by: "2026-12-20" }, recommend: { act: "merge", why: "1 paid through it." } }) },
      { product: "kitshop", productName: "Kitshop", branch: branch("pta", "PTA-first", { results: { reply: 1 }, recommend: { act: "kill", why: "A big gap." } }) },
    ];
    const check = morningCheck(today, seen);
    // Only what grew since the last digest; visits stay out unless the prediction counts them; counts, no names.
    expect(check).toEqual({ line: "Overnight: Landlords got 1 payment, 2 replies (1 of 3 predicted); PTA-first got 1 reply (no prediction yet). Tract would merge Landlords. Tract would kill PTA-first.", product: "kitshop" });
    // Nothing new and no call to make: it says so, plainly. Nothing is out yet: no line at all.
    expect(morningCheck(yesterday, seen)?.line).toBe("Nothing came back overnight.");
    expect(morningCheck([{ product: "kitshop", productName: "Kitshop", branch: branch("main", "Main", { status: "draft" }) }], null)).toBeNull();
    // Two products: each branch says which.
    expect(morningCheck([...today, { product: "rodentradar", productName: "RodentRadar", branch: branch("main", "Main", { results: { signup: 2 } }) }], seen)?.line).toContain("RodentRadar main got 2 sign-ups");

    // One notification: the checks first, then what waits. It opens the board where the news is.
    const s = digestSummary([d("tract", "Tract", "Check 2 facts")], check);
    expect(s?.message.split("\n")).toEqual([check?.line, "1 thing waits on you · Tract: check 2 facts"]);
    expect(s?.text.startsWith("Tract: Overnight: Landlords got 1 payment")).toBe(true);
    expect(s?.url).toMatch(/\/#\/p\/kitshop$/);
    expect(digestSummary([], check)?.message).toBe(`${check?.line}\nNothing waits on you.`);
  });

  it("says what the jobs did in one clause, and nothing when they did nothing", () => {
    expect(jobsLine({ results: [], code: [], lists: [] })).toBe("");
    expect(jobsLine({ results: [{ product: "a", did: "over_budget" }], code: [{ product: "a", merged: ["Undo"], proved: null }], lists: [{ product: "a", card: "leads", did: "filled" }] })).toBe("1 merged, filled 1 list, the day's budget is spent");
  });

  describe("on disk", () => {
    const saved = { HOME: process.env.HOME, XDG_STATE_HOME: process.env.XDG_STATE_HOME, TRACT_LAUNCHCTL: process.env.TRACT_LAUNCHCTL };
    let home: string;
    beforeEach(() => {
      home = temp("home");
      process.env.HOME = home;
      process.env.XDG_STATE_HOME = join(home, "state");
      // Never tell this machine's launchd about a test's plist.
      process.env.TRACT_LAUNCHCTL = "off";
    });
    afterEach(() => {
      // Unset again what wasn't set before (a deleted key, not the string "undefined").
      for (const [k, v] of Object.entries(saved)) {
        Reflect.deleteProperty(process.env, k);
        if (v !== undefined) process.env[k] = v;
      }
    });

    it("writes a LaunchAgent for 08:30 that plutil accepts, finds node when it runs, and turns off", () => {
      const xml = digestPlistXml({ bin: "/opt/tract/bin/tract.mjs", node: "/usr/local/bin/node", env: { XDG_STATE_HOME: "/tmp/s & t", PATH: "/nope" } });
      expect(xml).toContain("<key>Label</key><string>com.tract.digest</string>");
      expect(xml).toContain("<key>Hour</key><integer>8</integer><key>Minute</key><integer>30</integer>");
      expect(xml).toContain("<key>XDG_STATE_HOME</key><string>/tmp/s &amp; t</string>");
      expect(xml).not.toContain("PATH");
      const r = installDigest({ bin: "/opt/tract/bin/tract.mjs", node: "/usr/local/bin/node" });
      expect(r).toEqual({ path: join(home, "Library", "LaunchAgents", "com.tract.digest.plist"), loaded: null });
      expect(digestPlist().startsWith(home)).toBe(true);
      if (process.platform === "darwin") expect(spawnSync("plutil", ["-lint", r.path], { encoding: "utf8" }).stdout).toContain("OK");
      expect(uninstallDigest()).toBe(true);
      expect(uninstallDigest()).toBe(false);
    });

    it("tract start turns the digest on once, says so, and leaves it off after tract digest --off", () => {
      const o = { bin: "/opt/tract/bin/tract.mjs", node: "/usr/local/bin/node" };
      // Isolated runs and tests: nothing written, and a line that says how to turn it on.
      expect(digestAtStart(o, "darwin")).toMatch(/^Morning digest: left off \(TRACT_LAUNCHCTL=off\)\. tract digest --on turns it on\.$/);
      expect(existsSync(digestPlist())).toBe(false);
      // This HOME isn't the person's own, so launchd is never told; the file is written.
      Reflect.deleteProperty(process.env, "TRACT_LAUNCHCTL");
      expect(digestAtStart(o, "linux")).toBeNull();
      expect(digestAtStart(o, "darwin")).toMatch(/^✓ Morning digest on: at 8:30 each day.*tract digest --off turns it off\.$/);
      expect(existsSync(digestPlist())).toBe(true);
      // Already on: nothing more to say.
      expect(digestAtStart(o, "darwin")).toBeNull();
      // Turned off by hand: the next start leaves it off; --on clears that.
      uninstallDigest();
      expect(digestAtStart(o, "darwin")).toBeNull();
      expect(existsSync(digestPlist())).toBe(false);
      installDigest(o);
      uninstallDigest();
      installDigest(o);
      expect(uninstallDigest()).toBe(true);
      process.env.TRACT_LAUNCHCTL = "off";
    });

    it("a digest that can't be written says so in one line instead of failing start", () => {
      Reflect.deleteProperty(process.env, "TRACT_LAUNCHCTL");
      // ~/Library is a file, so the LaunchAgents folder can't be made.
      writeFileSync(join(home, "Library"), "");
      expect(digestAtStart({ bin: "/b", node: "/n" }, "darwin")).toMatch(/^! Couldn't turn on the morning digest: .*tract digest --on tries again\.$/);
      process.env.TRACT_LAUNCHCTL = "off";
    });

    it("keeps one line per run, and doctor reads the last", () => {
      expect(lastDigest()).toBeNull();
      logDigest("Nothing waits.", new Date("2026-12-07T13:30:00Z"));
      logDigest("Tract: 1 thing waits on you · Tract: write the bet", new Date("2026-12-08T13:30:00Z"));
      expect(lastDigest()).toEqual({ at: "2026-12-08T13:30:00.000Z", said: "Tract: 1 thing waits on you · Tract: write the bet" });
    });
  });

  it("the launcher script is valid zsh, tries PATH's node first and the setup-time one last", () => {
    const script = nodeLauncher("/opt/tract/bin/tract.mjs", ["window"], "/Users/x/.nvm/versions/node/v24.15.0/bin/node");
    const f = join(temp("launcher"), "tract");
    writeFileSync(f, script);
    if (spawnSync("zsh", ["--version"]).status === 0) expect(spawnSync("zsh", ["-n", f]).status).toBe(0);
    expect(script.indexOf("command -v node")).toBeLessThan(script.indexOf("/opt/homebrew/bin/node"));
    expect(script).toMatch(/'\/Users\/x\/\.nvm\/versions\/node\/v24\.15\.0\/bin\/node'; do/);
  });

  it("a log over the limit keeps its newest lines", () => {
    const f = join(temp("log"), "server.log");
    writeFileSync(f, Array.from({ length: 2000 }, (_, i) => `line ${i}`).join("\n"));
    expect(trimLog(f, 1000, 200)).toBe(true);
    expect(statSync(f).size).toBeLessThan(300);
    expect(readFileSync(f, "utf8")).toContain("line 1999");
    expect(trimLog(f, 1000, 200)).toBe(false);
  });
});

describe("two processes, one job", () => {
  let gtm: Gtm;
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("only one process holds a product's job at a time, until it lets go or the lease runs out", async () => {
    const now = Date.parse("2026-12-07T08:30:00Z");
    expect(await takeLease(gtm, "alpha", "results", now)).toBe(true);
    expect(await takeLease(gtm, "alpha", "results", now + 1000)).toBe(false);
    expect(await takeLease(gtm, "beta", "results", now)).toBe(true);
    expect(await takeLease(gtm, "alpha", "results", now + 16 * 60_000)).toBe(true);
    await dropLease(gtm, "alpha", "results");
    expect(await takeLease(gtm, "alpha", "results", now)).toBe(true);
  });

  it("a job that waits on the budget says so in the activity feed once a day", async () => {
    const now = Date.parse("2026-12-07T12:00:00Z");
    const line = "Today's budget for agent work is spent, so filling leads waits until tomorrow.";
    expect(await noteJob(gtm, "alpha", "list:leads", line, now)).toBe(true);
    expect(await noteJob(gtm, "alpha", "list:leads", line, now + 3_600_000)).toBe(false);
    expect(await noteJob(gtm, "alpha", "list:leads", line, now + 86_400_000)).toBe(true);
    const feed = await gtm.activity.list("alpha");
    expect(feed.map((a) => [a.who, a.said])).toEqual([
      ["Tract", line],
      ["Tract", line],
    ]);
  });
});

describe("tract open on a port that's taken", () => {
  it("rejects with EADDRINUSE instead of crashing, and knows another program isn't Tract", async () => {
    const other = createServer((_, res) => {
      res.writeHead(426);
      res.end();
    });
    await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
    const port = (other.address() as AddressInfo).port;
    try {
      expect(await tractAt(`http://127.0.0.1:${port}`)).toBe(false);
      const g = await createGtm(await memoryStore());
      await expect(startServer(g, port)).rejects.toMatchObject({ code: "EADDRINUSE" });
    } finally {
      other.close();
    }
  });
});
