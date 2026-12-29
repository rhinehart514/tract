// What stopped agents doing real go-to-market work (docs/evaluation/tract-and-agents.md, rodentradar.md):
// reading what shipped, an ask that fits the request cap with any number of commits, numbered steps
// read as figures, a post too long for X that said "Checks pass", a placeholder approved in braces,
// and one research run flooding the list with a decision per find. The runner's web tools are tested
// in runner.test.ts.

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { catchUpAsk, shipAsk } from "../src/core/asks.ts";
import { checkCopy } from "../src/core/checks.ts";
import { unbackedFigures } from "../src/core/claimtext.ts";
import { findDecisions, type OpenFind } from "../src/core/decide.ts";
import { placesNamed } from "../src/core/distribution.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "strelva";
type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> };
const tools = (g: Gtm) => (buildServer(g) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;

let gtm: Gtm;
let dir: string;
const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "tract-execute-"));
  cpSync(FIXTURE, dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

const blank = { to: "", subject: "", title: "", body: "" };
const post = (body: string, meant: string[] = []) => checkCopy({ ...blank, body }, { channel: "post", audience: "default", claims: [], rules: [], evidence: [], firstTouch: false, meant });

describe("Reading what shipped", () => {
  it("get_shipped gives every unannounced commit with its body and the files it touched, read-only", async () => {
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "Start");
    for (let i = 0; i < 17; i++) {
      writeFileSync(join(dir, `feature-${i}.ts`), `export const f${i} = ${i};\n`);
      git("add", ".");
      git("commit", "-q", "-m", `Owners can approve change ${i} from their phone`, "-m", `The approval page now fits a phone screen.\n\nCo-Authored-By: Someone <x@example.com>`);
    }
    const out = await tools(gtm).get_shipped?.handler({ product: P });
    const got = JSON.parse(out?.content[0]?.text ?? "{}") as { count: number; commits: { title: string; body: string; files: string[] }[] };
    // The commit that added the .tract file is where Cofork started following: not news.
    expect(got.count).toBe(17);
    expect(got.commits[0]).toMatchObject({ title: "Owners can approve change 16 from their phone", body: "The approval page now fits a phone screen.", files: ["feature-16.ts"] });
    // Who wrote it isn't what changed.
    expect(got.commits.some((c) => c.body.includes("Co-Authored-By"))).toBe(false);
  });

  it("the ask to write it up fits the request cap with any number of commits, and points at get_shipped", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ sha: `abc${i}`, subject: `A long commit subject that describes change number ${i} in plain words for people` }));
    const ask = shipAsk(many);
    expect(ask.length).toBeLessThan(2000);
    expect(ask).toMatch(/get_shipped/);
    expect(ask).toMatch(/50\+ commits/);
    expect(ask).not.toContain(many[0]?.subject);
  });
});

describe("Numbers that only order things", () => {
  it("doesn't read list numbering, steps, ordinals, times or dates as figures", () => {
    const reply = ["Here's how to find where they get in:", "1. Walk the outside at dusk.", "2) Check where pipes enter.", "(3) Look behind the dryer.", "Step 4: seal gaps with steel wool.", "Do it on the 2nd day, before 9am or at 18:30, by Dec 12 or 12/14/2026."].join("\n");
    expect(unbackedFigures(reply, [])).toEqual([]);
    expect(post(reply).blocking.map((c) => c.id)).not.toContain("claims_backed");
  });

  it("still holds real figures: a price, a count, a percentage", () => {
    expect(unbackedFigures("1. Order the kit: $295.\n2. 500 homes use it.\n3. Cuts visits by 40%.", [])).toEqual(["$295", "500", "40%"]);
    expect(post("1. It's $295.").blocking.map((c) => c.id)).toContain("claims_backed");
  });
});

describe("Punctuation after a figure", () => {
  // RodentRadar's drafted Brownstoner reply in round 2 (docs/evaluation/round-2.md), word for word. "$295," was read
  // as a figure with its comma, so no fact backed it and the hard check blocked approval.
  const reply = [
    "Mice only need a gap about the size of a dime, so the hunt is for small gaps, not holes. Here's how I'd find them:",
    "",
    "1. Start where pipes, wires and gas lines enter the house: under sinks, behind the stove and fridge, around the boiler or water heater. Gaps around these are the most common way in.",
    "2. Go down to the basement or cellar and look along the top of the foundation wall and where the sill meets the stone or brick. Old brownstone masonry with crumbling mortar is a favorite.",
    "3. Look for rub marks (greasy smudges along baseboards and wall edges), droppings, and gnawed edges. The heaviest trail usually points to the entry.",
    "4. Use a flashlight held low and sideways against the wall. Light from outside shows through any gap you can't see in daylight. Have a second person check from outside.",
    "5. Dust flour or baby powder lightly along a wall overnight and look for tracks in the morning.",
    "6. Seal with steel wool or copper mesh packed in tight, then caulk or mortar over it. Foam alone gets chewed through.",
    "7. Check outside too: vents, the roofline and cornice, dryer vents, and the gaps around the front stoop and area-way.",
    "",
    "If you can't pin it down after that, I work on RodentRadar. It's a kit of eight motion sensors that records overnight movement on a floorplan, so you know where to look. It costs $295, and you can return it for $100 back: https://rodentradar.com/?ref=brownstoner-mice-reply",
  ].join("\n");
  const facts = ["A kit costs $295 at checkout.", "Send the kit back within 60 days of delivery and we refund $100, so your total is $195."];

  it("passes RodentRadar's reply: the comma after $295 isn't part of the figure", () => {
    expect(unbackedFigures(reply, facts)).toEqual([]);
  });

  it("leaves a comma, full stop, semicolon, colon, bracket or quote off the figure", () => {
    for (const end of [",", ".", ";", ":", ")", "]", "\"", "”", "'"]) expect(unbackedFigures(`It costs $295${end} and more`, [])).toEqual(["$295"]);
    expect(unbackedFigures("(it's $295), or 40%; then 7.", [])).toEqual(["$295", "40%", "7"]);
  });

  it("still reads 1,000 and $1,295.50 as one number each", () => {
    expect(unbackedFigures("1,000 homes, at $1,295.50, and $25/month.", [])).toEqual(["1,000", "$1,295.50", "$25/month"]);
    expect(unbackedFigures("1,000 homes, at $1,295.50.", ["1000 homes paid $1295.50"])).toEqual([]);
  });
});

describe("A post meant for X", () => {
  const long = `${"Every change your agent makes now waits for the owner's yes on the exact version they saw. ".repeat(5)}`.trim();

  it("knows it's for X from what it's called", () => {
    expect(placesNamed("post", ["launch-portfolio-x", "", ""])).toEqual(["X"]);
    expect(placesNamed("post", ["", "", "Twitter"])).toEqual(["X"]);
    // Hacker News is a place of its own: its limit is the title's, not X's.
    expect(placesNamed("post", ["launch-portfolio", "", "Hacker News"])).toEqual(["Hacker News"]);
    expect(placesNamed("post", ["launch-portfolio", "", "Product news"])).toEqual([]);
  });

  it("fails plainly and blocks when it's over X's limit; any other post only shows it", () => {
    expect(long.length).toBeGreaterThan(280);
    const forX = post(long, ["X"]).checks.find((c) => c.id === "post_len");
    expect(forX).toMatchObject({ ok: false, hard: true });
    expect(forX?.value).toMatch(/too long for X/);
    expect(post(long).checks.find((c) => c.id === "post_len")).toMatchObject({ ok: false, hard: false });
  });

  it("isn't offered until it fits: the agent is told what to fix in the same run", async () => {
    const t = tools(gtm);
    // The MCP server turns this into an error result the agent reads.
    await expect(t.suggest_asset?.handler({ product: P, asset_id: "launch-x", kind: "post", title: "", body: long, why: "Launch post.", agent: "claude" })).rejects.toThrow(/Not offered yet: Fits X \(\d+\/280 chars: too long for X\)/);
    expect((await gtm.assets.list(P)).some((a) => a.id === "launch-x")).toBe(false);
    // Shortened, it's offered.
    const ok = await t.suggest_asset?.handler({ product: P, asset_id: "launch-x", kind: "post", title: "", body: long.slice(0, 200), why: "Launch post.", agent: "claude" });
    expect(ok?.isError).toBeFalsy();
    expect((await gtm.assets.list(P)).find((a) => a.id === "launch-x")?.suggested?.body).toBe(long.slice(0, 200).trim());
    // A long post for Hacker News is fine.
    const hn = await t.suggest_asset?.handler({ product: P, asset_id: "launch-hn", kind: "post", title: "", body: long, why: "For HN.", agent: "claude" });
    expect(hn?.isError).toBeFalsy();
  });

  it("a suggestion waiting for a yes that fails a check keeps the header off \"Checks pass\"", async () => {
    await gtm.assets.suggest(P, "launch-hn", { kind: "post", title: "", body: "Used by 500 agencies.", why: "x", by: "claude" });
    const c = await gtm.checks(P);
    expect(c.status).not.toBe("pass");
    expect(c.checks.find((x) => x.asset === "launch-hn")?.detail).toMatch(/Suggested words, Numbers backed: 500/);
  });
});

describe("A name left in braces", () => {
  it("blocks single copy, and no reason gets it past", async () => {
    const a = await gtm.assets.save(P, "launch", { kind: "post", body: "Your agent never sends: {agents-cant-send}" });
    const v = await gtm.assets.verdict(P, a);
    expect(v.blocking.find((c) => c.id === "claims_filled")?.value).toBe("{agents-cant-send}");
    await expect(gtm.assets.approve(P, "launch", a.hash, "I'm sure")).rejects.toThrow(/Every name filled in/);
  });

  it("holds a template item whose fill-in names nothing, and fills in a fact named inside one", async () => {
    await gtm.assets.save(P, "invite", { kind: "email", title: "For {item.name}", body: "Hi {item.name}. {item.ask}" });
    const a = await gtm.assets.save(P, "invite", {
      items: [
        { to: "ana@agency.test", with: { name: "Ana", ask: "{keys}." } },
        { to: "ben@agency.test", with: { name: "Ben", ask: "Your agent can't send: {agents-cant-send}" } },
        { to: "cy@agency.test", with: { name: "Cy" } },
      ],
    });
    const [ana, ben, cy] = a.items;
    // A fact named in a fill-in reads as the fact, not in braces.
    expect(ana?.body).toBe("Hi Ana. The agent never handles a client's credentials.");
    const r = await gtm.assets.approveTemplate(P, "invite", { hash: a.hash, sample: a.template?.sample ?? [], touches: a.template?.touches ?? "" });
    expect(r.approved).toEqual([ana?.key]);
    expect(r.held.map((h) => h.key)).toEqual([ben?.key, cy?.key]);
    expect(r.held.find((h) => h.key === ben?.key)?.why.join(" ")).toMatch(/Every name filled in \(\{agents-cant-send\}\)/);
    // An {item.*} an item doesn't fill holds it too.
    expect(r.held.find((h) => h.key === cy?.key)?.why.join(" ")).toMatch(/\{item\.ask\}/);
  });
});

describe("Finds, grouped by what they ask about", () => {
  const find = (id: number, themes: string[]): OpenFind => ({ id, kind: "community", title: `Thread ${id}`, evidence: `How do I sell what I build? (${id})`, sourceName: "Indie Hackers", themes });

  it("one research run is one decision per theme, not one per find", () => {
    const finds = [...Array.from({ length: 8 }, (_, i) => find(i + 1, i < 3 ? ["build-no-sell", "many-products"] : ["build-no-sell"])), find(9, ["agent-approval"]), find(10, ["agent-approval"]), find(11, [])];
    const { items } = findDecisions(finds, []);
    expect(items.map((t) => t.title)).toEqual(["8 people asked about build no sell", "2 people asked about agent approval", "“How do I sell what I build? (11)”"]);
    expect(items[0]?.ref).toEqual({ signals: [1, 2, 3, 4, 5, 6, 7, 8], theme: "build-no-sell" });
    expect(items[2]?.ref).toEqual({ signal: 11 });
  });

  it("holds the drafted replies, and says when they're all drafted", () => {
    const finds = [find(1, ["pricing"]), find(2, ["pricing"]), find(3, ["pricing"])];
    const some = findDecisions(finds, [{ asset: "reply-1", replies: [1], approved: false }]);
    expect(some.items[0]?.title).toBe("3 people asked about pricing: 1 of 3 replies drafted");
    const all = findDecisions(finds, [
      { asset: "reply-1", replies: [1], approved: true },
      { asset: "reply-2", replies: [2, 3], approved: false },
    ]);
    expect(all.items[0]).toMatchObject({ title: "3 people asked about pricing: replies drafted", ref: { asset: "reply-2" } });
    expect([...all.inside]).toEqual(["reply-1", "reply-2"]);
  });

  it("the Inbox shows one decision for them, with the drafts inside instead of a row each", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 4; i++) ids.push((await gtm.signal.addSignal({ product: P, kind: "community", title: `Asks about approvals ${i}`, evidence: `How do clients approve changes? (${i})`, sourceName: "Reddit", sourceUrl: `https://reddit.example/r/${i}`, themes: ["client-approval"] })).signal.id);
    await gtm.assets.suggest(P, `reply-${ids[0]}`, { kind: "post", title: "", body: "“How do clients approve changes?” Do they approve on a phone, or at a desk?", why: "Answers them", by: "claude", replies: [ids[0] ?? 0] });
    const waiting = await gtm.waiting(P);
    const finds = waiting.filter((t) => t.kind === "find");
    expect(finds).toHaveLength(1);
    expect(finds[0]).toMatchObject({ title: "4 people asked about client approval: 1 of 4 replies drafted", ref: { asset: `reply-${ids[0]}` } });
    expect(waiting.some((t) => t.kind === "copy" && t.ref?.asset === `reply-${ids[0]}`)).toBe(false);
  });
});

describe("catching up", () => {
  it("catches up within the request's 2,000 characters, without sending", () => {
    expect(catchUpAsk().length).toBeLessThanOrEqual(2000);
    expect(catchUpAsk()).toContain("contact no one");
  });
});
