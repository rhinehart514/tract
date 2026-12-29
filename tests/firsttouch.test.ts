// The first touch and its guardrails (docs/done.md steps 5 and 7): the pure rules, then the whole path
// through the backend on a copy of the fixture: an agent's draft, the person's yes, what was delivered.

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { fixFirst } from "../src/core/checks.ts";
import { localDay } from "../src/core/dates.ts";
import { communityOf, bansAi, firstTouchChecks, firstTouchFaults, firstTouchesOn, isFirstTouch, pausesInForce, remoteCommunity, type FirstTouchContext, type TouchCopy, type TouchSignal } from "../src/core/firsttouch.ts";
import { OUTCOME_KINDS } from "../src/core/outcomes.ts";
import { buildServer } from "../src/mcp/server.ts";
import { resolveCommunity } from "../src/signal/communities.ts";
import { memoryStore } from "../src/shared/store.ts";
import { updateDoc } from "../src/truth/files.ts";

const sig = (id: number, o: Partial<TouchSignal> = {}): TouchSignal => ({ id, entityId: null, evidence: "Exporting reports to CSV takes me an hour every Friday", sourceUrl: `https://www.reddit.com/r/selfhosted/comments/${id}/x/`, ...o });
const copy = (id: string, o: Partial<TouchCopy> = {}): TouchCopy => ({ id, to: null, replies: [], delivered: null, items: [], ...o });
const GOOD = "“Exporting reports to CSV takes me an hour every Friday” — what do you do with the file after?";

describe("communities, from a find's link", () => {
  it("names subreddits, GitHub repos, Discord servers and forums, and not a person's own feed", () => {
    expect(communityOf("https://www.reddit.com/r/SelfHosted/comments/abc/x/")).toEqual({ id: "reddit.com/r/selfhosted", label: "r/SelfHosted", kind: "subreddit" });
    expect(communityOf("https://old.reddit.com/r/selfhosted")?.id).toBe("reddit.com/r/selfhosted");
    expect(communityOf("https://github.com/Acme/Widget/issues/12")).toMatchObject({ id: "github.com/acme/widget", kind: "github" });
    expect(communityOf("https://github.com/acme/widget/discussions/3")?.id).toBe("github.com/acme/widget");
    expect(communityOf("https://discord.com/channels/123/456")).toMatchObject({ id: "discord.com/123", kind: "discord" });
    expect(communityOf("https://news.ycombinator.com/item?id=1")).toMatchObject({ id: "news.ycombinator.com", label: "Hacker News" });
    expect(communityOf("https://forum.example.org/t/some-topic/9")).toMatchObject({ id: "forum.example.org", kind: "forum" });
    for (const feed of ["https://x.com/ana/status/1", "https://bsky.app/profile/ana/post/1", "https://www.linkedin.com/feed/", "https://www.reddit.com/user/ana", null, "mailto:ana@x.test", "not a link"]) expect(communityOf(feed)).toBeNull();
  });

  it("reads the product's own repo from its git remote, in either form", () => {
    expect(remoteCommunity("git@github.com:Acme/Widget.git")).toBe("github.com/acme/widget");
    expect(remoteCommunity("https://github.com/acme/widget")).toBe("github.com/acme/widget");
    expect(remoteCommunity("https://token@github.com/acme/widget.git")).toBe("github.com/acme/widget");
    expect(remoteCommunity("git@gitlab.com:acme/widget.git")).toBeNull();
    expect(remoteCommunity(null)).toBeNull();
  });

  it("takes a community by link, by r/name, or by the id a check names", () => {
    expect(resolveCommunity("r/selfhosted")?.id).toBe("reddit.com/r/selfhosted");
    expect(resolveCommunity("https://www.reddit.com/r/selfhosted/about/rules")?.id).toBe("reddit.com/r/selfhosted");
    expect(resolveCommunity("reddit.com/r/selfhosted")?.id).toBe("reddit.com/r/selfhosted");
    expect(resolveCommunity("discord.com/123")?.id).toBe("discord.com/123");
    expect(resolveCommunity("forum.example.org")?.id).toBe("forum.example.org");
    expect(resolveCommunity("x.com")).toBeNull();
  });
});

describe("who a first touch is", () => {
  it("is a reply to someone nobody has told anything yet", () => {
    expect(isFirstTouch(copy("re", { replies: [1] }), [], [sig(1)])).toBe(true);
    // Not a reply: never a first touch here.
    expect(isFirstTouch(copy("post"), [], [sig(1)])).toBe(false);
  });

  it("isn't, once other copy reached the same person: by a reply to anything they said, or by their address", () => {
    const signals = [sig(1, { entityId: 7 }), sig(2, { entityId: 7 })];
    expect(isFirstTouch(copy("again", { replies: [2] }), [copy("first", { replies: [1], delivered: { on: "2026-12-01T10:00:00Z" } })], signals)).toBe(false);
    expect(isFirstTouch(copy("again", { replies: [2] }), [copy("mail", { to: "Ana <ANA@x.test>", delivered: { on: "2026-12-01" } })], signals, [{ id: 7, email: "ana@x.test" }])).toBe(false);
    // A draft to them that never went out told them nothing.
    expect(isFirstTouch(copy("again", { replies: [2] }), [copy("first", { replies: [1] })], signals)).toBe(true);
  });

  it("stays a first touch after it goes: only copy before it counts", () => {
    const first = copy("first", { replies: [1], delivered: { on: "2026-12-01T10:00:00Z" } });
    const later = copy("later", { replies: [1], delivered: { on: "2026-12-02T10:00:00Z" } });
    expect(isFirstTouch(first, [first, later], [sig(1)])).toBe(true);
    expect(isFirstTouch(later, [first, later], [sig(1)])).toBe(false);
  });

  it("counts the first touches delivered on a day, per community", () => {
    const day = (iso: string) => iso.slice(0, 10);
    const signals = [sig(1), sig(2), sig(3, { sourceUrl: "https://news.ycombinator.com/item?id=3" }), sig(4)];
    const all = [
      copy("a", { replies: [1], delivered: { on: "2026-12-08T09:00:00Z" } }),
      copy("b", { replies: [2], delivered: { on: "2026-12-08T10:00:00Z" } }),
      copy("c", { replies: [3], delivered: { on: "2026-12-08T11:00:00Z" } }),
      // Yesterday, and a follow-up to someone already told: neither counts today.
      copy("d", { replies: [4], delivered: { on: "2026-12-07T11:00:00Z" } }),
      copy("e", { replies: [1], delivered: { on: "2026-12-08T12:00:00Z" } }),
    ];
    expect(firstTouchesOn("2026-12-08", day, all, signals)).toEqual({ "reddit.com/r/selfhosted": 2, "news.ycombinator.com": 1 });
    expect(firstTouchesOn("2026-12-08", day, all, signals, [], "a")).toEqual({ "reddit.com/r/selfhosted": 1, "news.ycombinator.com": 1 });
  });
});

describe("what a first touch says", () => {
  it("passes a quote of what they said and one question", () => {
    expect(firstTouchFaults(GOOD, [sig(1).evidence])).toEqual([]);
    // Pointing at it counts as much as quoting it.
    expect(firstTouchFaults("You mentioned the Friday export in your post. What breaks first?", [sig(1).evidence])).toEqual([]);
    // Their own question, quoted, isn't a second one, and a tool they named isn't a pitch.
    expect(firstTouchFaults("“Can I check out a free trial anywhere?” Which part of the trial matters most to you?", ["Can I check out a free trial anywhere?"])).toEqual([]);
  });

  it("says why, in plain words, when it isn't one", () => {
    expect(firstTouchFaults(`${GOOD} https://strelva.app`, [sig(1).evidence])).toContain("it has a link");
    expect(firstTouchFaults(`${GOOD} strelva.app?ref=re`, [sig(1).evidence])).toContain("it carries a ref");
    expect(firstTouchFaults(`${GOOD} I built a tool for this.`, [sig(1).evidence])).toContain("it pitches (“I built”)");
    expect(firstTouchFaults(`${GOOD} Strelva does it.`, [sig(1).evidence], ["Strelva"])).toContain("it pitches (“Strelva”)");
    expect(firstTouchFaults("“Exporting reports to CSV takes me an hour.” Same here.", [sig(1).evidence])).toContain("it asks nothing: end on one question");
    expect(firstTouchFaults(`${GOOD} And which tool?`, [sig(1).evidence])).toContain("it asks 2 questions: keep one");
    expect(firstTouchFaults("Hey there, how is your week going?", [sig(1).evidence])).toContain("it doesn't quote or point to what they said");
    expect(firstTouchFaults(`${GOOD} ${"really ".repeat(60)}`, [sig(1).evidence]).some((f) => /words: a quote and a question fit in 60/.test(f))).toBe(true);
  });
});

const ctx = (o: Partial<FirstTouchContext> = {}): FirstTouchContext => ({ body: GOOD, theirWords: [sig(1).evidence], productNames: ["Strelva"], community: communityOf(sig(1).sourceUrl), rules: [], today: {}, own: null, pauses: new Map(), ...o });
const byId = (checks: ReturnType<typeof firstTouchChecks>, id: string) => checks.find((c) => c.id === id);

describe("the guardrails", () => {
  it("needs the community's rule read and quoted with the day, from the index or as recorded", () => {
    expect(byId(firstTouchChecks(ctx()), "community_rules")).toMatchObject({ ok: false, hard: true, value: "Cofork hasn't read r/selfhosted's rules yet" });
    const read = { community: "reddit.com/r/selfhosted", label: "r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", checkedAt: "2026-12-08" };
    expect(byId(firstTouchChecks(ctx({ rules: [read] })), "community_rules")).toMatchObject({ ok: true, value: "read Dec 8: “No spam or excessive self-promotion.”", hint: read.source });
    // Hacker News is in the index already.
    expect(byId(firstTouchChecks(ctx({ community: communityOf("https://news.ycombinator.com/item?id=1") })), "community_rules")).toMatchObject({ ok: true, value: expect.stringContaining("Please don't use HN primarily for promotion") });
    // A reply to someone's own feed has no community, so no community checks.
    expect(firstTouchChecks(ctx({ community: null })).map((c) => c.id)).toEqual(["first_touch"]);
  });

  it("keeps an agent's words out of a community that bans them, whatever else was read there", () => {
    const rule = (quote: string) => ({ community: "reddit.com/r/selfhosted", label: "r/selfhosted", quote, source: "https://www.reddit.com/r/selfhosted/", checkedAt: "2026-12-16" });
    for (const quote of ["#4 no AI responses (rule 1: You Must Be Qualified to Answer Questions Here)", "9 No Ai Generated Content", "5 Bot accounts will be banned. REPORT BOT ACTIVITY TO THE MODS.", "Do not use ChatGPT to write answers.", "AI-generated posts are not allowed.", "LLM content will be removed."])
      expect(bansAi(quote), quote).toBe(true);
    for (const quote of ["No spam or excessive self-promotion.", "Posts about AI are welcome on Fridays.", "No memes. Bots like AutoModerator answer common questions.", "Email us for details; no surveys."]) expect(bansAi(quote), quote).toBe(false);
    // The newest rule read is about self-promotion; the older ban still holds.
    const rules = [rule("No spam or excessive self-promotion."), rule("9 No Ai Generated Content")];
    expect(byId(firstTouchChecks(ctx({ rules })), "community_no_ai")).toMatchObject({ ok: false, hard: true, label: "r/selfhosted bans AI-written posts" });
    expect(byId(firstTouchChecks(ctx({ rules: rules.slice(0, 1) })), "community_no_ai")).toBeUndefined();
    expect(fixFirst("community_no_ai")).toBe(true);
  });

  it("holds the sixth first touch into one community a day", () => {
    expect(byId(firstTouchChecks(ctx({ today: { "reddit.com/r/selfhosted": 4 } })), "first_touch_cap")).toBeUndefined();
    expect(byId(firstTouchChecks(ctx({ today: { "reddit.com/r/selfhosted": 5 } })), "first_touch_cap")).toMatchObject({ ok: false, hard: true, value: "5 first touches in r/selfhosted today; the next can go tomorrow" });
  });

  it("sends nothing cold into the product's own repo", () => {
    const own = communityOf("https://github.com/acme/widget/issues/4");
    expect(byId(firstTouchChecks(ctx({ community: own, own: "github.com/acme/widget" })), "own_community")).toMatchObject({ ok: false, hard: true });
    expect(byId(firstTouchChecks(ctx({ community: own, own: "github.com/acme/other" })), "own_community")).toBeUndefined();
  });

  it("pauses a community on a removal, a flag or “is this a bot?”, until the person resumes it", () => {
    const p = (kind: "removed" | "flagged" | "bot_question", at: string) => ({ community: "reddit.com/r/selfhosted", kind, on: at.slice(0, 10), at });
    const pauses = pausesInForce([p("removed", "2026-12-07 10:00:00")], []);
    expect(byId(firstTouchChecks(ctx({ pauses })), "community_paused")).toMatchObject({ ok: false, hard: true, value: "Paused: a post was removed on Dec 7", community: "reddit.com/r/selfhosted" });
    // Resumed after it: lifted. Paused again after the resume: paused again, by the latest.
    expect(pausesInForce([p("removed", "2026-12-07 10:00:00")], [{ community: "reddit.com/r/selfhosted", at: "2026-12-07 11:00:00" }]).size).toBe(0);
    const again = pausesInForce([p("removed", "2026-12-07 10:00:00"), p("bot_question", "2026-12-08 09:00:00")], [{ community: "reddit.com/r/selfhosted", at: "2026-12-07 11:00:00" }]);
    expect(byId(firstTouchChecks(ctx({ pauses: again })), "community_paused")?.value).toBe("Paused: someone asked “is this a bot?” on Dec 8");
  });

  it("lets no reason past a guardrail, and the shape only with one", () => {
    for (const id of ["community_rules", "first_touch_cap", "own_community", "community_paused", "claims_backed"]) expect(fixFirst(id)).toBe(true);
    expect(fixFirst("first_touch")).toBe(false);
    for (const k of ["removed", "flagged", "bot_question"]) expect(OUTCOME_KINDS).toContain(k);
  });
});

// ---- The whole path, on a copy of the fixture ----

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";
type Tool = { handler: (args: unknown) => Promise<{ structuredContent: Record<string, unknown> }> };
let gtm: Gtm;
let dir: string;
const tool = (name: string) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name] as Tool;
const tools = () => Object.keys((buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools);
const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  dir = mkdtempSync(join(tmpdir(), "tract-touch-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const f = join(dir, "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${P}`));
  git("init", "-q");
  git("remote", "add", "origin", "git@github.com:acme/widget.git");
  git("add", ".");
  git("commit", "-q", "-m", "First");
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

const find = async (n: number, url = `https://www.reddit.com/r/selfhosted/comments/t${n}/x/`) =>
  (await gtm.signal.addSignal({ product: P, kind: "community", title: `Friday exports (${n})`, evidence: `Exporting reports to CSV takes me an hour every Friday (${n})`, sourceName: "Reddit", sourceUrl: url })).signal.id;
// An agent drafts the reply; the person takes it, approves it, posts it and says so.
const draft = async (id: string, replies: number[], body = GOOD) => {
  await gtm.assets.suggest(P, id, { kind: "post", replies, title: "", body, why: "They asked.", by: "claude" });
  await gtm.assets.decide(P, id, true);
};
const send = async (id: string) => {
  const a = (await gtm.assets.list(P)).find((x) => x.id === id);
  await gtm.assets.approve(P, id, a?.hash as string, undefined, a?.reads);
  await gtm.assets.deliver(P, id, "copied");
};
const checksOf = async (id: string) => {
  const a = (await gtm.assets.list(P)).find((x) => x.id === id);
  if (!a) throw new Error(`no ${id}`);
  return (await gtm.assets.verdict(P, a)).checks;
};

describe("first touches, end to end", () => {
  it("sends an agent's draft back until it's a first touch and the community's rules are read; the guardrails hold what the person approves", async () => {
    const s1 = await find(1);
    // A pitch with a link never reaches the person: the agent fixes it in its own run.
    await expect(draft("re-1", [s1], `${GOOD} I built Strelva for this: https://strelva.app`)).rejects.toThrow(/it has a link; it pitches/);
    // Nobody read r/selfhosted's rules: the agent is told to, and how to write them down.
    await expect(draft("re-1", [s1])).rejects.toThrow(/Cofork hasn't read r\/selfhosted's rules yet: read its rule on self-promotion and call record_community_rule with community reddit.com\/r\/selfhosted/);
    const rec = await tool("record_community_rule").handler({ community: "reddit.com/r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", read_on: localDay(), agent: "claude" });
    expect(rec.structuredContent).toMatchObject({ rule: { community: "reddit.com/r/selfhosted", quote: "No spam or excessive self-promotion." } });
    await draft("re-1", [s1]);
    expect((await checksOf("re-1")).find((c) => c.id === "community_rules")).toMatchObject({ ok: true, value: expect.stringContaining("No spam or excessive self-promotion.") });

    // Five go out today; the sixth is held, and no reason gets it past.
    await send("re-1");
    for (const n of [2, 3, 4, 5]) {
      await draft(`re-${n}`, [await find(n)]);
      await send(`re-${n}`);
    }
    await draft("re-6", [await find(6)]);
    expect((await checksOf("re-6")).find((c) => c.id === "first_touch_cap")?.value).toBe("5 first touches in r/selfhosted today; the next can go tomorrow");
    const six = (await gtm.assets.list(P)).find((x) => x.id === "re-6");
    await expect(gtm.assets.approve(P, "re-6", six?.hash as string, "it's fine", six?.reads)).rejects.toThrow(/Fix these first: First touches today \(5 first touches in r\/selfhosted today/);

    // A follow-up to someone already told is no first touch: none of these checks.
    await draft("follow-1", [s1], "Thanks. Here's the link you asked for: https://strelva.app");
    expect((await checksOf("follow-1")).some((c) => c.id === "first_touch" || c.id === "first_touch_cap")).toBe(false);

    // Somewhere else, the same day, is its own count.
    const hn = await find(7, "https://news.ycombinator.com/item?id=7");
    await draft("re-hn", [hn]);
    expect((await checksOf("re-hn")).filter((c) => !c.ok).map((c) => c.id)).not.toContain("first_touch_cap");
  });

  it("counts the team's first touches: each one sent is logged in the file without whom, and teammates' lines fill the cap", async () => {
    await tool("record_community_rule").handler({ community: "reddit.com/r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", read_on: localDay(), agent: "claude" });
    for (const n of [1, 2]) {
      await draft(`re-${n}`, [await find(n)]);
      await send(`re-${n}`);
    }
    const file = join(dir, "strelva.tract");
    const { lines, me } = await gtm.truth.touches(P, localDay());
    expect(lines.map((l) => Object.keys(l).sort())).toEqual([["by", "community", "id", "on"], ["by", "community", "id", "on"]]);
    expect(lines.every((l) => l.by === me && l.community === "reddit.com/r/selfhosted")).toBe(true);
    // Three a teammate sent from their clone, merged in: with this computer's two, the cap is reached.
    for (const id of ["t1", "t2", "t3"]) updateDoc(file, (d) => d.touches.push({ on: localDay(), community: "reddit.com/r/selfhosted", by: "Ana Teammate", id }));
    await draft("re-3", [await find(3)]);
    expect((await checksOf("re-3")).find((c) => c.id === "first_touch_cap")?.value).toBe("5 first touches in r/selfhosted today; the next can go tomorrow");
  });

  it("holds a branch's first touch until the branch has its prediction, and no reason gets past it (step 3)", async () => {
    await tool("record_community_rule").handler({ community: "r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", read_on: localDay(), agent: "claude" });
    // On main, a first touch needs no prediction of its own.
    await draft("re-main", [await find(1)]);
    expect((await checksOf("re-main")).some((c) => c.id === "branch_prediction")).toBe(false);
    // A branch, opened: the agent's draft lands on it and reaches the person, but can't be approved yet.
    await gtm.truth.addPage(P, "Agencies", true);
    await draft("re-branch", [await find(2)]);
    expect((await checksOf("re-branch")).find((c) => c.id === "branch_prediction")).toMatchObject({ ok: false, hard: true, value: "Agencies has no prediction yet: write the prediction first" });
    const a = (await gtm.assets.list(P)).find((x) => x.id === "re-branch");
    await expect(gtm.assets.approve(P, "re-branch", a?.hash as string, "it's fine", a?.reads)).rejects.toThrow(/write the prediction first/);
    await gtm.truth.setBet(P, { stage: "testing", says: "Agencies reply to a question about Friday exports", primary: "", log: [], test: { by: "2027-01-15", pass: "3 replies" } });
    expect((await checksOf("re-branch")).some((c) => c.id === "branch_prediction")).toBe(false);
    await send("re-branch");
  });

  it("checks a first touch as it will read: a link inside a named value doesn't slip past", async () => {
    await tool("record_community_rule").handler({ community: "r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", read_on: localDay(), agent: "claude" });
    await gtm.truth.setGtmOffer(P, (await gtm.truth.pages(P)).page, { offer: "Try it free at https://strelva.app" });
    // The words say {offer}; as they read, that's a link.
    await expect(draft("re-offer", [await find(1)], `${GOOD} {offer}`)).rejects.toThrow(/it has a link/);
  });

  it("leaves a reply filled in for many alone: those are approved as a batch, not as first touches", async () => {
    const s1 = await find(1);
    await gtm.assets.suggest(P, "asked-friday", { kind: "email", replies: [s1], items: [{ to: "ana@agency.test", with: { name: "Ana" } }], title: "It shipped", body: "Hi {item.name}, the export is in now: https://strelva.app", why: "They asked.", by: "claude" });
    await gtm.assets.decide(P, "asked-friday", true);
    expect((await checksOf("asked-friday")).some((c) => c.id === "first_touch")).toBe(false);
  });

  it("holds a cold first touch into the product's own repo", async () => {
    const own = await find(1, "https://github.com/acme/widget/issues/1");
    await tool("record_community_rule").handler({ community: "https://github.com/acme/widget", quote: "Be kind. No advertising in issues.", source: "https://github.com/acme/widget/blob/main/CONTRIBUTING.md", read_on: localDay(), agent: "claude" });
    await draft("re-own", [own]);
    expect((await checksOf("re-own")).find((c) => c.id === "own_community")).toMatchObject({ ok: false, value: "acme/widget's issues are your own product's" });
    // Someone else's repo is fine.
    const theirs = await find(2, "https://github.com/other/thing/issues/2");
    await tool("record_community_rule").handler({ community: "https://github.com/other/thing", quote: "Please keep issues about the project.", source: "https://github.com/other/thing/blob/main/CONTRIBUTING.md", read_on: localDay(), agent: "claude" });
    await draft("re-theirs", [theirs]);
    expect((await checksOf("re-theirs")).filter((c) => c.hard && !c.ok)).toEqual([]);
  });

  it("pauses a community for every first touch once a removal is recorded, until the person resumes it, and resuming is no MCP tool", async () => {
    await tool("record_community_rule").handler({ community: "r/selfhosted", quote: "No spam or excessive self-promotion.", source: "https://www.reddit.com/r/selfhosted/about/rules", read_on: localDay(), agent: "claude" });
    await draft("re-1", [await find(1)]);
    await send("re-1");
    await draft("re-2", [await find(2)]);
    expect((await checksOf("re-2")).some((c) => c.id === "community_paused")).toBe(false);

    // The person records that the mods removed it, by hand (the CLI's cofork outcomes add, or an agent's record_outcome).
    await gtm.recordOutcome({ product: P, ref: "re-1", kind: "removed", observedAt: localDay(), source: "you", createdBy: "you" });
    const paused = (await checksOf("re-2")).find((c) => c.id === "community_paused");
    expect(paused).toMatchObject({ ok: false, hard: true, community: "reddit.com/r/selfhosted" });
    expect(paused?.value).toMatch(/^Paused: a post was removed on [A-Z][a-z]{2} \d{1,2}$/);
    const listed = (await tool("get_communities").handler({ product: P })).structuredContent as { paused: { label: string; kind: string }[]; cap: number };
    expect(listed).toMatchObject({ paused: [{ label: "r/selfhosted", kind: "removed" }], cap: 5 });

    // A pause names a reply that went into a community.
    await expect(gtm.recordOutcome({ product: P, ref: "nothing-here", kind: "flagged", observedAt: localDay(), source: "you", createdBy: "you" })).rejects.toThrow(/No copy is called/);

    // Only a person resumes it: no MCP tool can.
    expect(tools().some((t) => /resume|unpause/.test(t))).toBe(false);
    await gtm.resumeCommunity(P, "r/selfhosted");
    expect((await checksOf("re-2")).some((c) => c.id === "community_paused")).toBe(false);

    await expect(gtm.resumeCommunity(P, "r/selfhosted")).rejects.toThrow(/isn't paused/);
    // An approval doesn't outlast a pause recorded after it: it's read again when it goes.
    const two = (await gtm.assets.list(P)).find((x) => x.id === "re-2");
    await gtm.assets.approve(P, "re-2", two?.hash as string, undefined, two?.reads);
    // Recorded times are to the second: the flag lands after the resume.
    await new Promise((r) => setTimeout(r, 1100));
    await gtm.recordOutcome({ product: P, ref: "re-1", kind: "flagged", observedAt: localDay(), source: "you", createdBy: "you" });
    await expect(gtm.assets.deliver(P, "re-2", "copied")).rejects.toThrow(/Paused: a post was flagged/);
  });
});
