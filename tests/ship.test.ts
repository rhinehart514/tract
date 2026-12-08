// A frame forked with one value changed, and shipped through a diff the person reads (docs/adr/0023,
// src/core/ship.ts). The fork lands beside the frame with its own copy and undoes as one; the dry run
// writes nothing and says what changes, what billing says and what holds it; the ship refuses a picture
// that's out of date, writes the GTM, lapses approvals it should, and undoes; a pull request writes
// nothing locally. No MCP tool ships.

import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { createGtm, type Gtm } from "../src/app.ts";
import { sizeOf } from "../src/core/cards.ts";
import { ripple, ripples, type RippleInput } from "../src/core/ripple.ts";
import { approvalAfter, diffHunks, forkFramePlan, forkedFrom, holdId, sameHolds, shipChanges, type ShipDiff } from "../src/core/ship.ts";
import type { Architecture } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { readDoc, updateDoc } from "../src/truth/files.ts";
import type { GhRun } from "../src/truth/pullrequest.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

describe("forkFramePlan", () => {
  const board: Architecture = {
    frames: [
      { id: "pricing", label: "Pricing", at: [0, 0], size: [600, 500], values: { promise: "Ship safely" } },
      // Right where the fork would go first.
      { id: "other", label: "Other", at: [700, 0], size: [400, 400] },
    ],
    nodes: [
      { id: "hero-card", kind: "copy", label: "", copy: "hero", frame: "hero-desktop", at: [20, 40] },
      { id: "price-card", kind: "named", label: "", value: "price", at: [20, 360] },
      { id: "hero-visits", kind: "number", label: "", source: { from: "results", asset: "hero", kind: "visit" }, at: [300, 360] },
      { id: "on-hero", kind: "note", label: "Try shorter", on: "hero-card", at: [520, 40] },
      { id: "outside", kind: "fact", label: "", claim: "x", at: [2000, 2000] },
    ],
  };

  it("copies the frame clear of the next frame, its copy to new copy, pointers as pointers, comments along", () => {
    const p = forkFramePlan(board, "Pricing", { assets: ["hero", "hero-fork"], value: { id: "price", to: "$29 a month" } });
    expect(p.frame).toMatchObject({ id: "pricing-fork", label: "Pricing (fork)", size: [600, 500], of: "pricing", values: { promise: "Ship safely", price: "$29 a month" } });
    // Right of the frame hits "Other", so it goes below.
    expect(p.frame.at[0]).toBe(600 + 64);
    expect(p.frame.at[1]).toBeGreaterThanOrEqual(500);
    expect(p.copy).toEqual({ hero: "hero-fork-2" });
    expect(p.cards["outside"]).toBeUndefined();
    const adds = p.ops.flatMap((o) => (o.op === "add" ? [o.card] : []));
    expect(adds.find((c) => c.id === p.cards["hero-card"])).toMatchObject({ kind: "copy", copy: "hero-fork-2", frame: "hero-desktop" });
    expect(adds.find((c) => c.id === p.cards["price-card"])).toMatchObject({ kind: "named", value: "price" });
    expect(adds.find((c) => c.id === p.cards["hero-visits"])?.source).toEqual({ from: "results", asset: "hero-fork-2", kind: "visit" });
    expect(adds.find((c) => c.id === p.cards["on-hero"])).toMatchObject({ kind: "note", on: p.cards["hero-card"] });
    // Every card keeps its place inside the new frame.
    const at = p.ops.flatMap((o) => (o.op === "add" && "at" in o.place ? [o.place.at] : []));
    for (const [x, y] of at) expect(x >= p.frame.at[0] && y >= p.frame.at[1] && x <= p.frame.at[0] + 600 && y <= p.frame.at[1] + 500).toBe(true);
    expect(p.ops[0]).toEqual({ op: "frame", frame: p.frame });
    expect(sizeOf({ kind: "copy", frame: "hero-desktop" })[0]).toBeLessThan(600);
  });

  it("refuses an empty frame or one that isn't there", () => {
    expect(() => forkFramePlan({ nodes: [], frames: [{ id: "e", label: "Empty", at: [0, 0], size: [200, 200] }] }, "e", { assets: [] })).toThrow(/holds no cards/);
    expect(() => forkFramePlan(board, "nope", { assets: [] })).toThrow(/No frame/);
  });

  it("knows which copy a fork's copy came from", () => {
    const have = new Set(["hero", "hero-fork"]);
    expect(forkedFrom("hero-fork", have)).toBe("hero");
    expect(forkedFrom("hero-fork-2", have)).toBe("hero");
    expect(forkedFrom("hero-fork-fork", have)).toBe("hero-fork");
    expect(forkedFrom("hero", have)).toBeNull();
    expect(forkedFrom("gone-fork", have)).toBeNull();
  });
});

describe("approvalAfter", () => {
  const yes = { hash: "h", on: "2026-12-01" };
  const w = (body: string, approved: typeof yes | null = null) => ({ title: "", body, approved });
  it("keeps a yes, lapses it when a value the words name changes, and asks for one when nobody gave it", () => {
    expect(approvalAfter(w("Only {price}.", yes), w("Only {price}."), ["promise"])).toEqual({ approval: "approved", carry: false });
    expect(approvalAfter(w("Only {price}.", yes), w("Only {price}."), ["price"])).toEqual({ approval: "lapses", carry: false });
    expect(approvalAfter(w("Only {price}.", yes), w("Just {price}."), [])).toEqual({ approval: "needs-approval", carry: false });
    // New words the person approved in the frame carry their yes onto the copy they replace.
    expect(approvalAfter(w("Only {price}.", yes), w("Just {price}.", yes), [])).toEqual({ approval: "approved", carry: true });
    // The same words approved only in the fork bring that yes along too.
    expect(approvalAfter(w("Only {price}."), w("Only {price}.", yes), [])).toEqual({ approval: "approved", carry: true });
    // A frame that isn't a fork ships its own copy: nothing to carry.
    expect(approvalAfter(w("Only {price}.", yes), w("Only {price}.", yes), ["price"], true)).toEqual({ approval: "lapses", carry: false });
    expect(approvalAfter(null, w("New", yes), [])).toEqual({ approval: "approved", carry: false });
  });
});

describe("the diff and the holds", () => {
  it("diffs a file into hunks with context, line numbers on both sides", () => {
    const before = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join("\n");
    const after = before.replace("line 3", "line three").replace("line 18", "line 18\nline 18b");
    const h = diffHunks(before, after, 2);
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ a: 1, b: 1 });
    expect(h[0]?.lines.filter((l) => l.kind !== "same").map((l) => `${l.kind} ${l.text}`)).toEqual(["del line 3", "add line three"]);
    expect(h[1]?.lines.find((l) => l.kind === "add")).toMatchObject({ text: "line 18b", b: 19 });
    expect(diffHunks("same", "same")).toEqual([]);
  });

  it("gives a hold the same id while it says the same thing", () => {
    expect(holdId("price", "c1", "Stripe charges $24")).toBe(holdId("price", "c1", "Stripe charges $24"));
    expect(holdId("price", "c1", "Stripe charges $24")).not.toBe(holdId("price", "c1", "Stripe charges $29"));
    expect(holdId("stale", null, "anything")).toBe("stale");
    expect(sameHolds(["b", "a"], [{ id: "a", card: null, check: "stale", says: "" }, { id: "b", card: null, check: "stale", says: "" }])).toBe(true);
    expect(sameHolds([], [{ id: "a", card: null, check: "stale", says: "" }])).toBe(false);
    expect(shipChanges({ values: [], copy: [] })).toBe(false);
  });
});

describe("forking and shipping a frame", () => {
  type Tool = { handler: (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }> };
  let gtm: Gtm;
  let file: string;
  let dir: string;
  let t: Record<string, Tool>;
  const P = "alpha";
  const rev = () => gtm.truth.rev(P);
  const board = () => gtm.truth.architecture(P);
  const stripe = async (cents: number) => {
    const r = await t.record_price?.handler({ product: P, price: "price_1Pro", unit_amount: cents, currency: "usd", interval: "month", interval_count: 1, active: true, agent: "claude" });
    if (!r || r.isError) throw new Error(r?.content[0]?.text ?? "no record_price");
  };
  const copyOf = async (id: string) => (await gtm.assets.list(P)).find((a) => a.id === id);

  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    dir = mkdtempSync(join(tmpdir(), "ship-"));
    cpSync(FIXTURE, dir, { recursive: true });
    file = join(dir, "strelva.tract");
    writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", "product: alpha"));
    updateDoc(file, (d) => {
      d.price = "$19 a month";
      d.facts.push({ id: "price.pro", says: "Pro is $19 a month", proof: "stripe:price_1Pro" });
    });
    await gtm.truth.register(dir);
    t = (buildServer(gtm, { product: P }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    await stripe(1900);
    await gtm.confirmClaim(P, "price.pro");
    // Copy naming {price}, approved, and another piece that doesn't name it.
    const hero = await gtm.assets.save(P, "pro-hero", { kind: "hero", title: "Pro", body: "Every agency gets the full plan for {price}." });
    await gtm.assets.approve(P, hero.id, hero.hash);
    await gtm.assets.save(P, "pro-page", { kind: "page", title: "Why Pro", body: "Undo on every change." });
    const b = await board();
    const x = Math.max(...b.nodes.map((n) => (n.at?.[0] ?? 0) + 600));
    const r = await gtm.truth.applyOps(P, {
      base: await rev(),
      by: "you",
      why: "",
      ops: [
        { op: "frame", frame: { id: "pricing", label: "Pricing", at: [x, 0], size: [1100, 520] } },
        { op: "add", card: { id: "c-hero", kind: "copy", label: "", copy: "pro-hero", frame: "hero-desktop" }, place: { at: [x + 20, 40] } },
        { op: "add", card: { id: "c-page", kind: "copy", label: "", copy: "pro-page", frame: "link-card" }, place: { at: [x + 560, 40] } },
        { op: "add", card: { id: "note-hero", kind: "note", label: "Is $19 too cheap?", on: "c-hero" }, place: { at: [x + 20, 460] } },
      ],
    });
    expect(r.ok).toBe(true);
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("no agent tool ships, forks-and-ships or opens a pull request", () => {
    // get_shipped only reads what went out.
    expect(Object.keys(t).filter((x) => /(^|_)ship(_|$)|fork_and|pull_request|approve|commit|confirm|send|deliver/.test(x))).toEqual([]);
  });

  it("forks beside itself with its own copy and one value changed; undo takes it all back", async () => {
    const before = await board();
    const f = await gtm.frames.fork(P, "pricing", { base: await rev(), value: { id: "price", to: "$24 a month" } });
    const after = await board();
    const frame = after.frames?.find((x) => x.id === f.frame);
    expect(frame).toMatchObject({ label: "Pricing (fork)", of: "pricing", values: { price: "$24 a month" } });
    expect(after.frames?.find((x) => x.id === "pricing")?.values).toBeUndefined();
    const hero = after.nodes.find((n) => n.id === f.cards["c-hero"]);
    expect(hero).toMatchObject({ copy: "pro-hero-fork", by: "you" });
    expect(after.nodes.find((n) => n.id === f.cards["note-hero"])).toMatchObject({ kind: "note", on: f.cards["c-hero"] });
    // Same words, no approval; the card in the fork reads the fork's price, the original the GTM's.
    expect(await copyOf("pro-hero-fork")).toMatchObject({ body: "Every agency gets the full plan for {price}.", approved: null });
    const cards = (await gtm.workspace(P)).cards;
    const shown = (id: string) => cards.find((c) => c.id === id && c.kind === "copy");
    expect(shown(f.cards["c-hero"] ?? "")).toMatchObject({ shown: { body: "Every agency gets the full plan for $24 a month." } });
    expect(shown("c-hero")).toMatchObject({ shown: { body: "Every agency gets the full plan for $19 a month." } });

    await gtm.races.undo(P, f.step);
    const back = await board();
    expect(back.nodes.map((n) => n.id).sort()).toEqual(before.nodes.map((n) => n.id).sort());
    expect(back.frames).toEqual(before.frames);
    expect(await copyOf("pro-hero-fork")).toBeUndefined();
  });

  it("dry runs the ship: values, copy before and after, billing against Stripe, the file, and what holds it; writes nothing", async () => {
    const f = await gtm.frames.fork(P, "pricing", { base: await rev(), value: { id: "price", to: "$24 a month" } });
    const bytes = readFileSync(file, "utf8");
    const d = await gtm.frames.diff(P, f.frame, await rev());
    expect(readFileSync(file, "utf8")).toBe(bytes);
    expect(d.values).toEqual([{ id: "price", was: "$19 a month", now: "$24 a month" }]);
    const hero = d.copy.find((c) => c.card === f.cards["c-hero"]);
    expect(hero).toMatchObject({ asset: "pro-hero-fork", frame: "hero-desktop", was: { body: "Every agency gets the full plan for $19 a month." }, now: { body: "Every agency gets the full plan for $24 a month." }, approval: "lapses" });
    // Copy that doesn't name the price ships as it is; it was never approved, so it waits on a person.
    expect(d.copy.find((c) => c.card === f.cards["c-page"])).toMatchObject({ approval: "needs-approval" });
    expect(d.billing).toEqual([{ fact: "price.pro", price: "price_1Pro", says: "$24 a month", stripe: "$19 a month", matches: false }]);
    expect(d.holds.map((h) => h.check).sort()).toEqual(["approval", "price"]);
    expect(d.holds.find((h) => h.check === "price")).toMatchObject({ card: f.cards["c-hero"], says: expect.stringMatching(/Stripe charges \$19 a month/) });
    expect(d.ready).toBe(false);
    // The file before and after: the real writer's, with the GTM's price changing and the frame's values gone.
    expect(d.files).toHaveLength(1);
    expect(d.files[0]?.path).toBe("strelva.tract");
    expect(d.files[0]?.before).toBe(bytes);
    expect(d.files[0]?.after).toMatch(/price: \$24 a month/);
    const frames = (parse(d.files[0]?.after ?? "") as { board: Architecture }).board.frames ?? [];
    expect(frames.find((x) => x.id === f.frame)).toMatchObject({ of: "pricing" });
    expect(frames.find((x) => x.id === f.frame)?.values).toBeUndefined();
    // A diff made on an older revision says so.
    expect((await gtm.frames.diff(P, f.frame, "0000000000000000")).holds[0]).toMatchObject({ id: "stale", check: "stale" });
  });

  it("refuses a ship on an old picture, ships once fixed, lapses the approval, and undoes", async () => {
    const f = await gtm.frames.fork(P, "pricing", { base: await rev(), value: { id: "price", to: "$24 a month" } });
    let d: ShipDiff = await gtm.frames.diff(P, f.frame, await rev());
    // Held: a ship that says it saw no holds is refused with the diff as it is.
    const held = await gtm.frames.ship(P, f.frame, { base: d.base, how: "apply", holds: [] });
    expect(held).toMatchObject({ ok: false, reason: "changed" });
    const asked = await gtm.frames.ship(P, f.frame, { base: d.base, how: "apply", holds: d.holds.map((h) => h.id) });
    expect(asked).toMatchObject({ ok: false, reason: "held" });

    // Fix: Stripe charges $24 now and the person confirms it; the page copy is approved.
    await stripe(2400);
    await gtm.confirmClaim(P, "price.pro");
    const page = await copyOf("pro-page-fork");
    await gtm.assets.approve(P, "pro-page-fork", page?.hash ?? "");
    d = await gtm.frames.diff(P, f.frame, await rev());
    expect(d.holds).toEqual([]);
    expect(d.billing[0]).toMatchObject({ stripe: "$24 a month", matches: true });
    expect(d.ready).toBe(true);
    // An older base is refused, never shipped.
    expect(await gtm.frames.ship(P, f.frame, { base: "0000000000000000", how: "apply", holds: [] })).toMatchObject({ ok: false, reason: "stale" });

    const before = readFileSync(file, "utf8");
    const r = await gtm.frames.ship(P, f.frame, { base: d.base, how: "apply", holds: [] });
    expect(r).toMatchObject({ ok: true, how: "apply", pr: null });
    const o = await gtm.truth.offer(P);
    expect(o.gtms.find((g) => g.id === readDoc(file).page)?.price).toBe("$24 a month");
    // The frame's values are the GTM's now; its copy replaced the copy it forked from.
    expect((await board()).frames?.find((x) => x.id === f.frame)?.values).toBeUndefined();
    const hero = await copyOf("pro-hero");
    expect(hero).toMatchObject({ approved: null, shown: { body: "Every agency gets the full plan for $24 a month." } });
    expect(hero?.lapsed).toEqual([{ id: "price", was: "$19 a month", now: "$24 a month" }]);
    // The page copy's words were the same; the yes given in the fork came with them.
    expect((await copyOf("pro-page"))?.approved).not.toBeNull();

    if (!r.ok || !r.step) throw new Error("no step");
    await gtm.frames.undo(P, r.step);
    expect(readFileSync(file, "utf8")).toBe(before);
    expect((await copyOf("pro-hero"))?.approved).not.toBeNull();
    await expect(gtm.frames.undo(P, r.step)).rejects.toThrow(/can't be undone/);
  });

  it("opens a pull request with the same file through the person's gh, and writes nothing here", async () => {
    const f = await gtm.frames.fork(P, "pricing", { base: await rev(), value: { id: "promise", to: "Sell what your agent builds" } });
    const page = await copyOf("pro-page-fork");
    await gtm.assets.approve(P, "pro-page-fork", page?.hash ?? "");
    const d = await gtm.frames.diff(P, f.frame, await rev());
    expect(d.ready).toBe(true);
    const wrote: { file: string; text: string }[] = [];
    const calls: string[] = [];
    const run: GhRun = (cmd, args, cwd) => {
      calls.push(`${cmd} ${args.join(" ")}`);
      if (cmd === "git" && args[0] === "ls-remote") return "ref: refs/heads/main\tHEAD";
      if (cmd === "git" && args[0] === "add") wrote.push({ file: args[2] ?? "", text: readFileSync(join(cwd, args[2] ?? ""), "utf8") });
      if (cmd === "gh" && args[0] === "pr") return "https://github.com/acme/alpha/pull/7";
      return "";
    };
    const bytes = readFileSync(file, "utf8");
    const r = await gtm.frames.ship(P, f.frame, { base: d.base, how: "pr", holds: [], run });
    expect(r).toMatchObject({ ok: true, how: "pr", pr: "https://github.com/acme/alpha/pull/7", step: null });
    expect(readFileSync(file, "utf8")).toBe(bytes);
    expect(wrote).toEqual([{ file: "strelva.tract", text: d.files[0]?.after }]);
    expect(calls.some((c) => /^git push .*refs\/heads\/tract\/ship-pricing-fork-/.test(c))).toBe(true);
    expect(calls.some((c) => /^gh pr merge/.test(c))).toBe(false);
  });
  it("merges the ship into origin's copy by card, so what changed on origin since stays", async () => {
    const f = await gtm.frames.fork(P, "pricing", { base: await rev(), value: { id: "promise", to: "Sell what your agent builds" } });
    const page = await copyOf("pro-page-fork");
    await gtm.assets.approve(P, "pro-page-fork", page?.hash ?? "");
    const d = await gtm.frames.diff(P, f.frame, await rev());
    // Origin moved on since this copy was pulled: its product name changed there.
    const origin = readFileSync(file, "utf8").replace(/^name: .*$/m, "name: Renamed On Origin");
    let pushed = "";
    const run: GhRun = (cmd, args, cwd) => {
      if (cmd === "git" && args[0] === "ls-remote") return "ref: refs/heads/main\tHEAD";
      if (cmd === "git" && args[0] === "worktree" && args[1] === "add") {
        const work = args[4] ?? "";
        mkdirSync(work, { recursive: true });
        writeFileSync(join(work, "strelva.tract"), origin);
      }
      if (cmd === "git" && args[0] === "add") pushed = readFileSync(join(cwd, args[2] ?? ""), "utf8");
      if (cmd === "gh" && args[0] === "pr") return "https://github.com/acme/alpha/pull/8";
      return "";
    };
    const r = await gtm.frames.ship(P, f.frame, { base: d.base, how: "pr", holds: [], run });
    expect(r).toMatchObject({ ok: true, how: "pr" });
    expect(pushed).toContain("name: Renamed On Origin");
    expect(pushed).toContain("Sell what your agent builds");
  });
});

describe("ripple reads a frame's own values", () => {
  const main = { id: "main", name: "Main", promise: "Ship it with a yes", offer: "Undo on every change", price: "$19 a month", audiences: [], own: [] };
  const offer: RippleInput["offer"] = { name: "Alpha", primaryPromise: main.promise, offer: main.offer, price: main.price, pillars: [], audiences: [], gtms: [main], claims: [], rules: [], bet: null };
  const assets: RippleInput["assets"] = [
    { id: "hero", kind: "hero", title: "Pro", body: "All of it for {price}.", gtm: "main", approved: null },
    { id: "hero-fork", kind: "hero", title: "Pro", body: "All of it for {price}.", gtm: "main", approved: null },
  ];
  const board: RippleInput["board"] = {
    frames: [
      { id: "pricing", label: "Pricing", at: [0, 0], size: [600, 500] },
      { id: "pricing-fork", label: "Pricing (fork)", at: [700, 0], size: [600, 500], values: { price: "$24 a month" }, of: "pricing" },
    ],
    nodes: [
      { id: "c", kind: "copy", label: "", copy: "hero", frame: "hero-desktop", at: [20, 20] },
      { id: "c-fork", kind: "copy", label: "", copy: "hero-fork", frame: "hero-desktop", at: [720, 20] },
    ],
  };

  it("leaves copy in a fork that sets its own price alone when the GTM's price changes", () => {
    const r = ripple({ offer, assets, board }, { value: "price", to: "$29 a month", gtm: "main" });
    expect(r.copy.map((c) => c.card)).toEqual(["c"]);
    expect(r.copy[0]?.now.body).toBe("All of it for $29 a month.");
  });

  it("ripples a frame's own value through only the copy inside it, from the frame's value, and the GTM's stays", () => {
    const r = ripple({ offer, assets, board }, { value: "price", to: "$27 a month", frame: "pricing-fork" });
    expect(r.copy.map((c) => [c.card, c.was.body, c.now.body])).toEqual([["c-fork", "All of it for $24 a month.", "All of it for $27 a month."]]);
    expect([r.was, r.now]).toEqual(["$24 a month", "$27 a month"]);
    // The next change in the same batch still reads the GTM's price as it was.
    const [, next] = ripples({ offer, assets, board }, [{ value: "price", to: "$27 a month", frame: "pricing-fork" }, { value: "price", to: "$21 a month", gtm: "main" }]);
    expect(next?.was).toBe("$19 a month");
  });
});
