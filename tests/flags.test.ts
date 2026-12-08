// The opt-in reality check (docs/explorations/visual-canvas.md, section 3): each deterministic check pins
// its finding to the card it's on, a fixed problem clears on the next pass, and an agent's judgment
// cites what it rests on and is cleared only by its agent or the person.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { resolveCards } from "../src/core/cards.ts";
import { boardChecks, scopeCards, type FlagInput } from "../src/core/flagchecks.ts";
import { hardcodedValues } from "../src/core/ripple.ts";
import type { GtmOffer } from "../src/core/offers.ts";
import type { ArchNode, Architecture, Asset, Claim, Offer } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

// ------------------------------------------------------------------ pure checks

const asset = (over: Partial<Asset> & { id: string }): Asset => ({
  kind: "post", card: null, title: "", body: "", file: null, approved: null, published: null, suggested: null, hash: "h", to: null, replies: [], delivered: null, gtm: null,
  shown: { title: over.title ?? "", body: over.body ?? "" }, reads: "r", values: [], lapsed: [], items: [], template: null, pr: null, ...over,
});
const claim = (id: string, text: string, status: Claim["status"] = "verified"): Claim => ({ id, text, anchor: { kind: "file", raw: "src/a.ts", path: "src/a.ts" }, status, confirmedExcerpt: "x", currentExcerpt: "x" });
const gtm0: GtmOffer = { id: "production", name: "Main", promise: "Undo any change your agent makes in one click", offer: "One plan for every product you run", price: "$19 a month", audiences: [], own: [] };
const offer = (over: Partial<Offer> = {}): Offer => ({
  product: "alpha", name: "Alpha", primaryPromise: gtm0.promise, pillars: [], audiences: [], offer: gtm0.offer, price: gtm0.price, disqualifiers: [],
  gtms: [gtm0, { id: "teams", name: "Teams", promise: gtm0.promise, offer: gtm0.offer, price: "$49 a month", audiences: [], own: ["price"] }],
  claims: [], pricingTiers: [], held: [], rules: [], bet: null, version: "v", dir: "/x", ...over,
});
const node = (id: string, over: Partial<ArchNode>): ArchNode => ({ id, kind: "value", label: id, status: "idea", at: [0, 0], ...over });

const inputOf = (nodes: ArchNode[], assets: Asset[], claims: Claim[], o: Offer = offer({ claims })): FlagInput => {
  const board: Architecture = { nodes, edges: [], frames: [{ id: "f1", label: "Launch", at: [-10, -10], size: [500, 500] }] };
  return { board, cards: resolveCards({ board, offer: gtm0, claims, assets, readings: {}, results: {}, bet: null }), assets, claims, offer: o, gtm: gtm0 };
};
const all = { board: true } as const;

describe("the board's checks", () => {
  it("proof: a fact card or a {fact} value nobody confirmed, on that card", () => {
    const claims = [claim("undo", "Every change undoes in one click", "unverified"), claim("keys", "The agent never holds keys", "stale")];
    const flags = boardChecks(inputOf([node("f", { kind: "fact", claim: "undo" }), node("v", { kind: "named", value: "fact:keys" }), node("idea", {})], [], claims), all);
    expect(flags.map((f) => [f.card, f.check, f.level])).toEqual([
      ["f", "proof", "warn"],
      ["v", "proof", "fail"],
    ]);
    expect(flags.every((f) => f.cites.length > 0)).toBe(true);
  });

  it("drift: copy that uses a fact the code no longer backs", () => {
    const claims = [claim("keys", "The agent never holds a client's keys", "stale")];
    const a = asset({ id: "post-1", body: "Good news. {keys}." });
    const flags = boardChecks(inputOf([node("c", { kind: "copy", copy: "post-1", frame: "x-post" })], [a], claims), all, ["drift"]);
    expect(flags).toEqual([expect.objectContaining({ card: "c", check: "drift", level: "fail", cites: ["c", "keys", "post-1"] })]);
  });

  it("limit: copy its frame cuts", () => {
    const a = asset({ id: "long", body: "word ".repeat(70).trim() });
    const flags = boardChecks(inputOf([node("c", { kind: "copy", copy: "long", frame: "x-post" })], [a], []), all, ["limit"]);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ card: "c", check: "limit", level: "fail" });
    expect(flags[0]?.says).toMatch(/349 chars where this frame fits 280: 69 chars over/);
  });

  it("coherence: one value read two ways, a contradiction, another GTM's value, a lapsed approval", () => {
    const claims = [claim("approval", "The owner approves every change before it goes live")];
    const here = asset({ id: "here", body: "Only {price}.", shown: { title: "", body: "Only $19 a month." }, values: [{ id: "price", text: "$19 a month" }] });
    const there = asset({ id: "there", gtm: "teams", body: "Only {price}.", shown: { title: "", body: "Only $49 a month." }, values: [{ id: "price", text: "$49 a month" }] });
    const against = asset({ id: "against", body: "Changes go live without the owner approving them.", lapsed: [{ id: "price", was: "$9", now: "$19 a month" }] });
    const named = asset({ id: "named", body: "Teams pay {price.teams}." });
    const nodes = [node("a", { kind: "copy", copy: "here", frame: "x-post" }), node("b", { kind: "copy", copy: "there", frame: "x-post" }), node("c", { kind: "copy", copy: "against", frame: "x-post" }), node("d", { kind: "copy", copy: "named", frame: "x-post" })];
    const flags = boardChecks(inputOf(nodes, [here, there, against, named], claims), all, ["coherence"]);
    const on = (card: string) => flags.filter((f) => f.card === card).map((f) => f.says);
    // The card reading another GTM's price is the one flagged, citing the one that reads it right.
    expect(on("a")).toEqual([]);
    expect(on("b")).toEqual([expect.stringMatching(/Reads \{price\} as “\$49 a month”; .* reads it as “\$19 a month”/)]);
    expect(flags.find((f) => f.card === "b")?.cites).toEqual(["b", "a", "there"]);
    expect(on("c")).toEqual(expect.arrayContaining([expect.stringMatching(/may say the opposite of the fact/), expect.stringMatching(/Approved when \{price\} read “\$9”/)]));
    expect(on("d")).toEqual([expect.stringMatching(/Names \{price\.teams\}, the price of the Teams GTM/)]);
  });

  it("hygiene: the product's rules, craft advice, and a value typed out where {price} would follow it", () => {
    const rules = [{ id: "no-hype", scope: "global", kind: "avoid", value: "revolutionary" }] as Offer["rules"];
    const a = asset({ id: "p", body: "A revolutionary way in, for $19 a month. https://a.dev https://b.dev" });
    const flags = boardChecks(inputOf([node("c", { kind: "copy", copy: "p", frame: "x-post" })], [a], [], offer({ rules })), all, ["hygiene"]);
    expect(flags.map((f) => f.says)).toEqual(
      expect.arrayContaining([expect.stringMatching(/At most one link/), expect.stringMatching(/Avoid "revolutionary": found/), expect.stringMatching(/Types “\$19 a month” where \{price\} would change with it/)]),
    );
    expect(flags.find((f) => /Avoid/.test(f.says))?.cites).toContain("rule:no-hype");
  });

  it("literal values (ripple's hardcodedValues): only what's typed, never what a {name} fills in", () => {
    const o = (x: Partial<{ price: string; promise: string; offer: string }>) => ({ price: "", promise: "", offer: "", ...x });
    expect(hardcodedValues("From $19 a month", o({ price: "$19 a month" })).map((h) => [h.token, h.words])).toEqual([["{price}", "$19 a month"]]);
    expect(hardcodedValues("From $19 today", o({ price: "$19 a month" })).map((h) => [h.token, h.words, h.partial])).toEqual([["{price}", "$19", true]]);
    expect(hardcodedValues("From {price}", o({ price: "$19 a month" }))).toEqual([]);
    expect(hardcodedValues("From $199", o({ price: "$19 a month" }))).toEqual([]);
    expect(hardcodedValues("Undo any change your agent makes in one click.", o({ promise: "Undo any change your agent makes in one click" })).map((h) => h.token)).toEqual(["{promise}"]);
  });

  it("trail: a number nothing backs, on copy and on the board's own cards", () => {
    const a = asset({ id: "p", body: "Teams ship 40% faster." });
    const flags = boardChecks(inputOf([node("c", { kind: "copy", copy: "p", frame: "x-post" }), node("m", { label: "3,000 agencies in the US" })], [a], []), all, ["trail"]);
    expect(flags.map((f) => [f.card, f.says])).toEqual([
      ["c", expect.stringMatching(/^40%: no fact/)],
      ["m", expect.stringMatching(/^3,000: no fact/)],
    ]);
    // A reading backs it.
    expect(boardChecks({ ...inputOf([node("c", { kind: "copy", copy: "p", frame: "x-post" })], [a], []), trail: ["speed 40%"] }, all, ["trail"])).toEqual([]);
  });

  it("price: the caller's findings pass through for the cards in scope", () => {
    const i = { ...inputOf([node("a", {}), node("b", { at: [900, 900] })], [], []), priceChecks: [{ card: "a", level: "fail" as const, check: "price" as const, says: "Stripe says $29.", cites: ["a"] }, { card: "b", level: "fail" as const, check: "price" as const, says: "Stripe says $29.", cites: ["b"] }] };
    expect(boardChecks(i, { frame: "Launch" }).map((f) => f.card)).toEqual(["a"]);
  });

  it("scopes: cards, a frame by name or id, the view, the board", () => {
    const i = inputOf([node("a", {}), node("b", { at: [900, 900] })], [], []);
    expect(scopeCards(i, { cards: ["b", "zz"] })).toEqual(["b"]);
    expect(scopeCards(i, { frame: "launch" })).toEqual(["a"]);
    expect(scopeCards(i, { frame: "f1" })).toEqual(["a"]);
    expect(scopeCards({ ...i, inView: ["b"] }, { view: true })).toEqual(["b"]);
    expect(scopeCards(i, { view: true })).toEqual(["a", "b"]);
    expect(scopeCards(i, { board: true })).toEqual(["a", "b"]);
  });
});

// ------------------------------------------------------------------ pinning, clearing, the MCP

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> };

let gtm: Gtm;
let t: Record<string, Tool>;
const call = async (name: string, args: Record<string, unknown>) => {
  const tool = t[name];
  if (!tool) throw new Error(`no tool ${name}`);
  const r = await tool.handler({ product: "alpha", agent: "Codex", ...args });
  if (r.isError) throw new Error(r.content[0]?.text);
  return JSON.parse(r.content[0]?.text ?? "null");
};
const putPost = async (body: string) => {
  await gtm.assets.save("alpha", "launch-post", { kind: "post", title: "", body });
  const base = await gtm.truth.architecture("alpha");
  if (base.nodes.some((n) => n.id === "launch-card")) return;
  const next = structuredClone(base);
  next.nodes.push({ id: "launch-card", kind: "copy", label: "", status: "idea", copy: "launch-post", frame: "x-post", at: [4000, 0] });
  await gtm.truth.saveProduction("alpha", next, base);
};

beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  const dir = mkdtempSync(join(tmpdir(), "flags-"));
  cpSync(FIXTURE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", "product: alpha"));
  await gtm.truth.register(dir);
  t = (buildServer(gtm, { product: "alpha" }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
});
afterEach(async () => {
  await gtm.close();
});

describe("checking the board", () => {
  it("pins a flag on the card, shows it on the card, and clears it once the problem's fixed", async () => {
    await putPost("Strelva ".repeat(40).trim());
    const first = await gtm.flags.checkBoard("alpha", { cards: ["launch-card"] }, { by: "you", checks: ["limit"] });
    expect(first.flags).toEqual([expect.objectContaining({ card: "launch-card", check: "limit", by: "check" })]);
    expect(first.passed).toEqual([]);
    const ws = await gtm.workspace("alpha");
    expect(ws.cards.find((c) => c.id === "launch-card")?.flags.map((f) => f.check)).toEqual(["limit"]);
    // Checking again while it's still over keeps the same flag, not a second one.
    const again = await gtm.flags.checkBoard("alpha", { board: true }, { by: "you", checks: ["limit"] });
    expect(again.flags.map((f) => f.id)).toEqual(first.flags.map((f) => f.id));
    await putPost("Strelva checks it's live.");
    const fixed = await gtm.flags.checkBoard("alpha", { cards: ["launch-card"] }, { by: "you", checks: ["limit"] });
    expect(fixed).toMatchObject({ flags: [], passed: ["limit"], cleared: 1 });
    expect((await gtm.workspace("alpha")).cards.find((c) => c.id === "launch-card")?.flags).toEqual([]);
    expect((await gtm.activity.list("alpha")).filter((e) => e.kind === "flag").map((e) => e.said)[0]).toMatch(/nothing to fix; 1 cleared/);
  });

  it("leaves a check's flags outside the scope alone", async () => {
    await putPost("Strelva ".repeat(40).trim());
    await gtm.flags.checkBoard("alpha", { board: true }, { by: "you", checks: ["limit"] });
    const elsewhere = await gtm.flags.checkBoard("alpha", { cards: ["home"] }, { by: "you", checks: ["limit"] });
    expect(elsewhere.cleared).toBe(0);
    expect((await gtm.flags.open("alpha")).map((f) => f.card)).toEqual(["launch-card"]);
  });
});

describe("check_board and flag_cards", () => {
  it("are tools, and none approves, confirms, commits or sends", () => {
    const names = Object.keys(t);
    expect(names).toEqual(expect.arrayContaining(["check_board", "flag_cards", "clear_flag"]));
    expect(names.some((x) => /approve|override|commit|confirm|send|execute|deliver/.test(x))).toBe(false);
  });

  it("check_board lands in the agent's run and says what passed", async () => {
    await putPost("Strelva ".repeat(40).trim());
    await call("begin_run", { prompt: "check the launch" });
    const out = await call("check_board", { scope: { cards: ["launch-card"] }, checks: ["limit", "drift"] });
    expect(out.flags).toHaveLength(1);
    expect(out.passed).toEqual(["drift"]);
    const runs = await gtm.activity.runs("alpha", []);
    expect(out.flags[0].run).toBe(runs[0]?.id);
    expect((await gtm.activity.list("alpha")).find((e) => e.kind === "flag")).toMatchObject({ who: "Codex", run: runs[0]?.id });
  });

  it("flag_cards refuses no cites, cites that resolve to nothing, a missing card, and more than eight", async () => {
    const f = (over: Record<string, unknown> = {}) => ({ card: "home", level: "warn", check: "coherence", says: "The hero promises speed; the post promises safety.", cites: ["home", "approval"], ...over });
    await expect(call("flag_cards", { flags: [f({ cites: [] })] })).rejects.toThrow(/cites nothing/);
    await expect(call("flag_cards", { flags: [f({ cites: ["home", "no-such-thing"] })] })).rejects.toThrow(/isn't a card, fact, copy or evidence id/);
    await expect(call("flag_cards", { flags: [f({ card: "nope" })] })).rejects.toThrow(/No card "nope"/);
    await expect(gtm.flags.file("alpha", Array.from({ length: 9 }, () => f() as never), { by: "Codex" })).rejects.toThrow(/At most 8/);
    expect(await gtm.flags.open("alpha")).toEqual([]);
    const out = await call("flag_cards", { flags: [f()] });
    expect(out.flags).toEqual([expect.objectContaining({ card: "home", by: "Codex", cites: ["home", "approval"] })]);
    // Filing it again returns the same flag.
    expect((await call("flag_cards", { flags: [f()] })).flags[0].id).toBe(out.flags[0].id);
  });

  it("an agent clears only its own flags; the person clears any", async () => {
    await putPost("Strelva ".repeat(40).trim());
    const mine = (await call("flag_cards", { flags: [{ card: "home", level: "warn", check: "coherence", says: "Two promises.", cites: ["home"] }] })).flags[0];
    const check = (await gtm.flags.checkBoard("alpha", { board: true }, { by: "you", checks: ["limit"] })).flags[0];
    await expect(call("clear_flag", { flag_id: check?.id })).rejects.toThrow(/a check's, not yours/);
    await expect(call("clear_flag", { flag_id: mine.id, agent: "Cursor" })).rejects.toThrow(/Codex's, not yours/);
    expect((await call("clear_flag", { flag_id: mine.id })).flag.clearedAt).toBeTruthy();
    expect((await gtm.flags.clear("alpha", check?.id ?? 0, "you")).clearedAt).toBeTruthy();
    expect(await gtm.flags.open("alpha")).toEqual([]);
  });

  it("an agent's next pass on the same cards clears the judgment it didn't file again, and keeps what it did", async () => {
    const f = (card: string, says: string) => ({ card, level: "warn", check: "coherence", says, cites: [card] });
    await call("begin_run", { prompt: "first pass" });
    await call("check_board", { scope: { cards: ["home", "website-check"] } });
    const [a, b] = (await call("flag_cards", { flags: [f("home", "Promises speed."), f("website-check", "Promises safety.")] })).flags;
    // Someone else's judgment on the same card stays whatever this agent does.
    const theirs = (await gtm.flags.file("alpha", [{ card: "home", level: "info", check: "hygiene", says: "Long.", cites: ["home"] }], { by: "Cursor", run: null }))[0];
    await call("begin_run", { prompt: "second pass" });
    await call("check_board", { scope: { cards: ["home", "website-check"] } });
    const again = (await call("flag_cards", { flags: [f("home", "Promises speed.")] })).flags[0];
    expect(again.id).toBe(a.id);
    const open = (await gtm.flags.open("alpha")).filter((x) => x.by !== "check").map((x) => x.id);
    expect(open.sort()).toEqual([a.id, theirs?.id].sort());
    expect(open).not.toContain(b.id);
  });
});
