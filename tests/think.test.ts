// Claude thinking on the board (docs/intent.md, docs/adr/0023): comments on a card or frame, merging
// comments, a conflict as a flag, openings to judge, its cursor, and the brief a coding session starts with.

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { besideCard, CARD_W, isSaid, looseNotes, sessionBrief, type Openings } from "../src/core/think.ts";
import type { ArchNode, Architecture } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> };
const tools = (g: Gtm) => (buildServer(g, { product: "alpha" }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;

let gtm: Gtm;
let dir: string;
let t: Record<string, Tool>;
const call = async (name: string, args: Record<string, unknown>) => {
  const tool = t[name];
  if (!tool) throw new Error(`no tool ${name}`);
  const r = await tool.handler({ product: "alpha", agent: "claude", ...args });
  if (r.isError) throw new Error(r.content[0]?.text);
  return JSON.parse(r.content[0]?.text ?? "null");
};
const board = () => gtm.truth.architecture("alpha");
const card = async (id: string): Promise<ArchNode | undefined> => (await board()).nodes.find((n) => n.id === id);
const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

// The person's notes, written as a person writes them.
const addNotes = async (...notes: ([string, string] | [string, string, string])[]) => {
  const base = await board();
  const next: Architecture = structuredClone(base);
  notes.forEach(([id, label, on], i) => next.nodes.push({ id, kind: "note", label, on: on ?? "agency-owners", at: [2000 + i * 300, 0] }));
  await gtm.truth.saveProduction("alpha", next, base);
};

beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  dir = mkdtempSync(join(tmpdir(), "think-"));
  cpSync(FIXTURE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", "product: alpha"));
  await gtm.truth.register(dir);
  t = tools(gtm);
});
afterEach(async () => {
  await gtm.close();
});

describe("tool names", () => {
  it("are all there, and none approves, confirms, commits or sends", () => {
    const names = Object.keys(t);
    expect(names).toEqual(expect.arrayContaining(["comment_on_board", "group_notes", "draw_line", "get_openings", "show_working"]));
    expect(names.some((x) => /approve|override|commit|confirm|send|execute|deliver|merge|mail|gmail/.test(x))).toBe(false);
  });
});

describe("comment_on_board", () => {
  it("puts a note by Claude just right of the card, as a change the person can keep or undo", async () => {
    const home = await card("home");
    const r = await call("comment_on_board", { text: "People keep asking whether this works with Webflow.", on: "home", act: "Say it on the homepage" });
    const c = await card(r.comment);
    expect(c).toMatchObject({ kind: "note", by: "claude", on: "home", act: "Say it on the homepage", label: "People keep asking whether this works with Webflow." });
    expect(c?.at?.[0]).toBe((home?.at?.[0] ?? 0) + CARD_W + 24);
    const last = (await gtm.truth.history("alpha"))[0];
    expect(last?.added).toEqual([r.comment]);
    expect(last?.settled).toBeUndefined();
    await gtm.truth.undo("alpha", last?.at ?? "");
    expect(await card(r.comment)).toBeUndefined();
  });

  it("on a frame, lands inside it", async () => {
    const base = await board();
    await gtm.truth.saveProduction("alpha", { ...base, frames: [{ id: "proof", label: "Proof", at: [4000, 0], size: [800, 600] }] }, base);
    const r = await call("comment_on_board", { text: "Nothing in here says who pays.", on: "proof" });
    const c = await card(r.comment);
    expect(c?.on).toBe("proof");
    expect(c?.at?.[0]).toBeGreaterThanOrEqual(4000);
    expect(c?.at?.[1]).toBeLessThan(600);
  });

  it("refuses a comment on nothing, and a card or frame that isn't there", async () => {
    await expect(call("comment_on_board", { text: "Hm." })).rejects.toThrow(/No card or frame/);
    await expect(call("comment_on_board", { text: "Hm.", on: "nope" })).rejects.toThrow(/No card or frame "nope"/);
  });

  it("never lands on top of another comment", () => {
    const a: Architecture = { nodes: [{ id: "x", kind: "named", label: "", value: "price", at: [0, 0] }, { id: "c", kind: "note", label: "C", on: "x", at: [CARD_W + 24, 0] }] };
    expect(besideCard(a, "x")[1]).toBeGreaterThan(0);
  });
});

describe("group_notes", () => {
  it("merges comments on one card into one of Claude's; the person's stay until they remove them", async () => {
    await addNotes(["n1", "Agencies hate client logins"], ["n2", "Owners want to approve by email"], ["n3", "Unrelated"]);
    const mine = await call("comment_on_board", { text: "Owners never sign up.", on: "agency-owners" });
    const r = await call("group_notes", { notes: ["n1", "n2", mine.comment], idea: "Approve without an account", why: "All three are about owners never signing up." });
    const merged = await card(r.comment);
    expect(merged).toMatchObject({ kind: "note", by: "claude", on: "agency-owners", label: "Approve without an account: All three are about owners never signing up." });
    // Claude's own comment went into it; the person's are theirs to remove.
    expect(r.merged).toEqual([mine.comment]);
    expect(r.kept.sort()).toEqual(["n1", "n2"]);
    expect(await card(mine.comment)).toBeUndefined();
    expect((await card("n1"))?.by).toBe("you");
  });

  it("merges only comments, and only ones on the same card or frame", async () => {
    await addNotes(["n1", "One"], ["n2", "Two", "freelancers"]);
    await expect(call("group_notes", { notes: ["n1", "agency-owners"], idea: "X", why: "Y" })).rejects.toThrow(/not a comment/);
    await expect(call("group_notes", { notes: ["n1", "gone"], idea: "X", why: "Y" })).rejects.toThrow(/No comment "gone"/);
    await expect(call("group_notes", { notes: ["n1", "n2"], idea: "X", why: "Y" })).rejects.toThrow(/different cards/);
  });
});

describe("draw_line", () => {
  it("leaves a comment on from for an opening, undoable; a conflict files a flag citing both", async () => {
    const r = await call("draw_line", { from: "agency-owners", to: "website-check", kind: "opening", says: "They asked; it already does this." });
    const c = await card(r.comment);
    expect(c).toMatchObject({ kind: "note", by: "claude", on: "agency-owners", label: expect.stringMatching(/^An opening for “Free website check.*”: They asked; it already does this\.$/) });
    const f = await call("draw_line", { from: "agency-owners", to: "website-check", kind: "conflicts", says: "The page says otherwise." });
    expect(f.flag).toMatchObject({ card: "agency-owners", check: "coherence", says: "The page says otherwise.", cites: ["agency-owners", "website-check"], by: "Claude Code" });
    expect((await gtm.flags.open("alpha")).map((x) => x.id)).toContain(f.flag.id);
    const changes = await gtm.truth.history("alpha");
    // Undo takes back that one change (the newest): the comment goes, the earlier setup stays.
    await gtm.truth.undo("alpha", changes[0]?.at ?? "");
    expect(await card(r.comment)).toBeUndefined();
  });

  it("refuses a card that isn't there", async () => {
    await expect(call("draw_line", { from: "home", to: "nope", kind: "backs" })).rejects.toThrow(/No card "nope"/);
  });
});

describe("get_openings", () => {
  it("brings unsaid facts, recent asks, unanswered notes and the last two weeks of work", async () => {
    git("init", "-q");
    git("-c", "user.email=t@t.t", "-c", "user.name=t", "add", ".");
    git("-c", "user.email=t@t.t", "-c", "user.name=t", "commit", "-qm", "Team invites");
    const s = await gtm.signal.addSignal({ product: "alpha", kind: "person", title: "Asked on HN", evidence: "Does it work without giving the agent our client passwords?", whyNow: "", sourceName: "hn", sourceUrl: "https://news.ycombinator.com/item?id=1", strength: 60, themes: [] });
    await gtm.signal.addSignal({ product: "alpha", kind: "market", title: "A rival raised", evidence: "", whyNow: "", sourceName: "web", strength: 40, themes: [] });
    await addNotes(["n1", "Owners hate logins"], ["n2", "Answered already"]);
    await call("comment_on_board", { text: "Yes, and the facts back it.", on: "n2" });

    const o = await call("get_openings", {});
    const facts = (await gtm.truth.offer("alpha")).claims.filter((c) => c.status === "verified");
    expect(o.unsaid.length).toBeLessThanOrEqual(facts.length);
    for (const f of o.unsaid) expect(facts.map((c) => c.id)).toContain(f.id);
    expect(o.asks).toEqual([expect.objectContaining({ id: s.signal.id, quote: "Does it work without giving the agent our client passwords?", source: "hn", url: "https://news.ycombinator.com/item?id=1", cards: [], untrusted: true })]);
    // The person's comments nobody answered (the old board's words folded into comments are theirs too).
    expect(o.loose).toContainEqual({ id: "n1", label: "Owners hate logins" });
    expect(o.loose.map((n: { id: string }) => n.id)).not.toContain("n2");
    expect(o.work).toEqual([expect.objectContaining({ subject: "Team invites", files: expect.arrayContaining(["strelva.tract"]) })]);
  });

  it("counts a fact as said when copy carries most of its words or names it", () => {
    const f = { id: "keys", text: "The agent never handles a client's credentials" };
    expect(isSaid(f, ["Your agent handles every client without their credentials."])).toBe(true);
    expect(isSaid(f, ["Safe by design: {keys}"])).toBe(true);
    expect(isSaid(f, ["Ship faster."])).toBe(false);
  });

  it("leaves a comment Claude answered out of the loose ones", () => {
    const a: Architecture = { nodes: [{ id: "i", kind: "named", label: "", value: "price" }, { id: "n", kind: "note", label: "N", on: "i" }, { id: "r", kind: "note", label: "R", on: "n", by: "claude" }] };
    expect(looseNotes(a)).toEqual([]);
  });
});

describe("show_working", () => {
  it("on a request: its progress and the cards it's on", async () => {
    const r = await gtm.requests.file("alpha", ["home"], "Look at the homepage");
    await call("show_working", { on: ["home", "guides"], doing: "Checking the hero against the facts", request_id: r.id });
    expect(await gtm.requests.get(r.id)).toMatchObject({ progress: "Checking the hero against the facts", on: ["home", "guides"], status: "open" });
  });

  it("without one: a short-lived line the board reads", async () => {
    await call("show_working", { on: ["home"], doing: "Reading what buyers asked" });
    expect((await gtm.workspace("alpha")).presence).toEqual([expect.objectContaining({ who: "Claude Code", on: ["home"], doing: "Reading what buyers asked" })]);
    expect(await gtm.requests.presence("alpha", -1000)).toEqual([]);
  });

  it("refuses cards that aren't there", async () => {
    await expect(call("show_working", { on: ["nope"], doing: "x" })).rejects.toThrow(/No card/);
  });
});

describe("tract context", () => {
  it("is short, plain, and leads with what the product is going for", () => {
    const openings: Openings = {
      unsaid: [{ id: "keys", text: "The agent never handles a client's credentials" }],
      asks: Array.from({ length: 10 }, (_, i) => ({ id: i, quote: `Ask ${i}`, source: "hn", url: null, on: "2026-12-01", cards: [] })),
      loose: [{ id: "n1", label: "Owners hate logins" }],
      work: Array.from({ length: 20 }, (_, i) => ({ sha: `a${i}`, subject: `Commit ${i}`, on: "2026-12-02", files: [] })),
    };
    const text = sessionBrief({
      name: "Strelva",
      promise: "Your agent builds each client what they need.",
      buyer: "Agency owners",
      bet: { says: "Agencies pay", pass: "3 paying", by: "2027-02-01", n: 1 },
      gtm: "Main",
      notes: Array.from({ length: 30 }, (_, i) => ({ label: `Note ${i}`, by: i % 2 ? "claude" : "you", on: i % 2 ? "Homepage" : null, act: i % 2 ? "Park it" : null })),
      openings,
    });
    const lines = text.split("\n");
    expect(lines[0]).toBe("Tract: Strelva. Your agent builds each client what they need.");
    expect(text).toContain("Bet: Agencies pay (pass: 3 paying, by 2027-02-01, 1 so far)");
    expect(text).toContain("- Claude on Homepage: Note 1 [Park it]");
    expect(text).toContain("True, not said anywhere yet");
    expect(lines.length).toBeLessThanOrEqual(40);
    expect(lines.at(-1)).toMatch(/get_openings/);
  });
});
