// Claude thinking on the board (docs/intent.md): margin comments, grouping notes, lines that mean
// something, openings to judge, its cursor, and the brief a coding session starts with.

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { besideCard, CARD_W, intoFrame, isSaid, looseNotes, SECTION_HEAD, sessionBrief, type Openings } from "../src/core/think.ts";
import type { ArchNode, Architecture } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { readDoc, updateDoc } from "../src/truth/files.ts";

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
const addNotes = async (...notes: [string, string][]) => {
  const base = await board();
  const next: Architecture = structuredClone(base);
  notes.forEach(([id, label], i) => next.nodes.push({ id, kind: "note", label, status: "idea", at: [2000 + i * 300, 0] }));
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
    expect(names).toEqual(expect.arrayContaining(["comment_on_board", "group_notes", "draw_line", "arrange_board", "get_openings", "show_working"]));
    expect(names.some((x) => /approve|override|commit|confirm|send|execute|deliver|merge|mail|gmail/.test(x))).toBe(false);
  });
});

describe("arrange_board", () => {
  it("moves the person's own cards and makes a section, kept as it lands; undo puts every card back", async () => {
    await addNotes(["n1", "First note"], ["n2", "Second note"]);
    const before = await board();
    const was = (id: string) => before.nodes.find((n) => n.id === id)?.at;
    const r = await call("arrange_board", {
      frames: [{ id: "partners", label: "Partners", at: [5000, 0], size: [900, 600] }],
      moves: [{ card: "n1", into: "Partners" }, { card: "n2", beside: "n1" }, { card: "home", at: [5000, 900] }],
      why: "Pulled the notes into a Partners section",
    });
    expect(r.moved).toEqual(expect.arrayContaining(["n1", "n2", "home"]));
    const after = await board();
    const at = (id: string) => after.nodes.find((n) => n.id === id)?.at ?? [0, 0];
    // Inside the new frame, the second right of the first, words untouched and still the person's.
    expect(at("n1")[0]).toBeGreaterThanOrEqual(5000);
    expect(at("n1")[1]).toBeGreaterThanOrEqual(0);
    expect(at("n2")[0]).toBe(at("n1")[0] + CARD_W + 24);
    expect(at("home")).toEqual([5000, 900]);
    expect(after.nodes.find((n) => n.id === "n1")).toMatchObject({ label: "First note" });
    expect(after.nodes.find((n) => n.id === "n1")?.by).not.toBe("claude");
    expect(after.frames?.some((f) => f.id === "partners")).toBe(true);
    const last = (await gtm.truth.history("alpha"))[0];
    expect(last).toMatchObject({ settled: true, added: [], changed: [], removed: [] });
    await gtm.truth.undo("alpha", last?.at ?? "");
    const back = await board();
    for (const id of ["n1", "n2", "home"]) expect(back.nodes.find((n) => n.id === id)?.at).toEqual(was(id));
    expect(back.frames?.some((f) => f.id === "partners") ?? false).toBe(false);
  });

  it("undo puts back a card that had no stored place, so the board places it again", async () => {
    // Registering stores every card's place; take home's away, as an older or hand-written file has it.
    updateDoc(join(dir, "strelva.tract"), (d) => {
      d.board.nodes = (d.board.nodes as ArchNode[]).map((n) => (n.id === "home" ? { ...n, at: undefined } : n)) as typeof d.board.nodes;
    });
    const was = (await card("home"))?.at;
    await call("arrange_board", { moves: [{ card: "home", at: [7000, 900] }], why: "Move the site out of the way" });
    expect((await card("home"))?.at).toEqual([7000, 900]);
    const last = (await gtm.truth.history("alpha"))[0];
    await gtm.truth.undo("alpha", last?.at ?? "");
    const stored = readDoc(join(dir, "strelva.tract")).board.nodes as ArchNode[];
    expect(stored.find((n) => n.id === "home")?.at).toBeUndefined();
    expect((await card("home"))?.at).toEqual(was);
  });

  it("moves a card into a section before the app ever tidied the board, below the section's heading", async () => {
    const before = await board();
    expect((before.frames ?? []).some((f) => f.label === "Market")).toBe(false);
    await call("arrange_board", { moves: [{ card: "home", into: "Market" }], why: "Put the site with the market" });
    const after = await board();
    const market = after.frames?.find((f) => f.label === "Market");
    expect(market).toMatchObject({ id: "lane-0", area: "intelligence" });
    const at = after.nodes.find((n) => n.id === "home")?.at ?? [0, 0];
    const [fx, fy] = market?.at ?? [0, 0];
    expect(at[0]).toBeGreaterThanOrEqual(fx);
    expect(at[1]).toBeGreaterThanOrEqual(fy + SECTION_HEAD);
    // The same section again is the frame just made, not a second one.
    await call("arrange_board", { moves: [{ card: "guides", into: "market" }], why: "And the guides" });
    expect((await board()).frames?.filter((f) => f.label === "Market")).toHaveLength(1);
  });

  it("says where a card can't go", async () => {
    await expect(call("arrange_board", { moves: [{ card: "home", into: "Nowhere" }], why: "x" })).rejects.toThrow(/No frame or section/);
    await expect(call("arrange_board", { moves: [{ card: "ghost", at: [0, 0] }], why: "x" })).rejects.toThrow(/No card/);
    await expect(call("arrange_board", { moves: [{ card: "home" }], why: "x" })).rejects.toThrow(/Say where/);
  });

  it("fills a frame row by row, clear of what's already there", () => {
    const f = { at: [0, 0] as [number, number], size: [900, 600] as [number, number] };
    const first = intoFrame(f, []);
    const second = intoFrame(f, [{ id: "a", kind: "note", label: "a", status: "idea", at: first }]);
    expect(second[1]).toBe(first[1]);
    expect(second[0]).toBe(first[0] + CARD_W + 24);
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

  it("with no card, lands in open space right of everything", async () => {
    const r = await call("comment_on_board", { text: "Nothing on the board says who pays." });
    const b = await board();
    const right = Math.max(...b.nodes.filter((n) => n.id !== r.comment).map((n) => n.at?.[0] ?? 0));
    expect((await card(r.comment))?.at?.[0]).toBeGreaterThan(right + CARD_W);
    expect((await card(r.comment))?.on).toBeUndefined();
  });

  it("refuses a card that isn't there", async () => {
    await expect(call("comment_on_board", { text: "Hm.", on: "nope" })).rejects.toThrow(/No card "nope"/);
  });

  it("never lands on top of another comment", () => {
    const a: Architecture = { nodes: [{ id: "x", kind: "value", label: "X", status: "idea", at: [0, 0] }, { id: "c", kind: "note", label: "C", status: "idea", at: [CARD_W + 24, 0] }], edges: [] };
    expect(besideCard(a, "x")[1]).toBeGreaterThan(0);
  });
});

describe("group_notes", () => {
  it("adds one idea below the notes, with a backs line from each", async () => {
    await addNotes(["n1", "Agencies hate client logins"], ["n2", "Owners want to approve by email"], ["n3", "Unrelated"]);
    const r = await call("group_notes", { notes: ["n1", "n2"], idea: "Approve without an account", why: "Both are about owners never signing up." });
    const idea = await card(r.idea);
    expect(idea).toMatchObject({ kind: "value", status: "idea", by: "claude", label: "Approve without an account", notes: "Both are about owners never signing up." });
    expect(idea?.at?.[1]).toBeGreaterThan(0);
    const b = await board();
    expect(b.edges.filter((e) => e.to === r.idea)).toEqual([
      { from: "n1", to: r.idea, label: "backs" },
      { from: "n2", to: r.idea, label: "backs" },
    ]);
    // The notes are the person's and stay theirs.
    expect((await card("n1"))?.by).toBe("you");
  });

  it("only groups notes that exist", async () => {
    await addNotes(["n1", "One"]);
    await expect(call("group_notes", { notes: ["n1", "home"], idea: "X", why: "Y" })).rejects.toThrow(/not a note/);
    await expect(call("group_notes", { notes: ["n1", "gone"], idea: "X", why: "Y" })).rejects.toThrow(/No card "gone"/);
  });
});

describe("draw_line", () => {
  it("draws a line with its kind and words, rewrites it, and undo takes it back", async () => {
    const r = await call("draw_line", { from: "agency-owners", to: "website-check", kind: "opening", says: "They asked; it already does this." });
    expect(r.drawn).toBe(true);
    const line = () => board().then((b) => b.edges.filter((e) => (e.from === "agency-owners" && e.to === "website-check") || (e.from === "website-check" && e.to === "agency-owners")));
    const before = await line();
    expect(before.some((e) => e.label === "opening" && e.says === "They asked; it already does this.") || r.reversed).toBeTruthy();
    const r2 = await call("draw_line", { from: "agency-owners", to: "website-check", kind: "conflicts", says: "The page says otherwise." });
    // The line it took the place of is named, so nothing is overwritten silently.
    expect(r2.replaced).toEqual({ kind: "opening", says: "They asked; it already does this." });
    expect((await line()).filter((e) => e.label === "conflicts")).toHaveLength(1);
    expect((await line()).some((e) => e.label === "opening")).toBe(false);
    const changes = await gtm.truth.history("alpha");
    expect(changes[0]?.lines?.length).toBe(1);
    await gtm.truth.undo("alpha", changes.at(-1)?.at ?? "");
    expect((await line()).some((e) => e.label === "opening" || e.label === "conflicts")).toBe(false);
  });

  it("goes the other way round when the person already linked the two, and says so when both ways are taken", async () => {
    const base = await board();
    const next = structuredClone(base);
    next.edges = next.edges.filter((e) => !((e.from === "home" && e.to === "guides") || (e.from === "guides" && e.to === "home")));
    next.edges.push({ from: "home", to: "guides", label: "finds" });
    await gtm.truth.saveProduction("alpha", next, base);
    const r = await call("draw_line", { from: "home", to: "guides", kind: "conflicts", says: "Two promises." });
    // Named by what the link says, not by who drew it: edges don't record that.
    expect(r.reversed).toMatch(/“finds” link already runs from home to guides/);
    expect(r.reversed).not.toMatch(/person/);
    const b = await board();
    expect(b.edges.find((e) => e.from === "home" && e.to === "guides")).toEqual({ from: "home", to: "guides", label: "finds" });
    expect(b.edges.find((e) => e.from === "guides" && e.to === "home")).toEqual({ from: "guides", to: "home", label: "conflicts", says: "Two promises." });
    // Claude's own line is rewritten where it is.
    expect((await call("draw_line", { from: "home", to: "guides", kind: "opening" })).replaced).toEqual({ kind: "conflicts", says: "Two promises." });
    expect((await board()).edges.find((e) => e.from === "guides" && e.to === "home")?.label).toBe("opening");

    const base2 = await board();
    const both = structuredClone(base2);
    both.edges = both.edges.map((e) => (e.from === "guides" && e.to === "home" ? { from: "guides", to: "home", label: "tries" } : e));
    await gtm.truth.saveProduction("alpha", both);
    await expect(call("draw_line", { from: "home", to: "guides", kind: "conflicts" })).rejects.toThrow(/both ways/);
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
    expect(o.loose).toEqual([{ id: "n1", label: "Owners hate logins" }]);
    expect(o.work).toEqual([expect.objectContaining({ subject: "Team invites", files: expect.arrayContaining(["strelva.tract"]) })]);
  });

  it("counts a fact as said when copy carries most of its words or names it", () => {
    const f = { id: "keys", text: "The agent never handles a client's credentials" };
    expect(isSaid(f, ["Your agent handles every client without their credentials."])).toBe(true);
    expect(isSaid(f, ["Safe by design: {keys}"])).toBe(true);
    expect(isSaid(f, ["Ship faster."])).toBe(false);
  });

  it("leaves a note that backs an idea out of the loose ones", () => {
    const a: Architecture = { nodes: [{ id: "n", kind: "note", label: "N", status: "idea" }, { id: "i", kind: "value", label: "I", status: "idea" }], edges: [{ from: "n", to: "i", label: "backs" }] };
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

  it("leaves out what the file doesn't say yet", () => {
    const text = sessionBrief({ name: "Snowday", promise: "", buyer: "", bet: null, gtm: "Main", notes: [], openings: { unsaid: [], asks: [], loose: [], work: [] } });
    expect(text.split("\n")[0]).toBe("Tract: Snowday.");
    expect(text).not.toMatch(/Buyer|Bet:/);
  });
});
