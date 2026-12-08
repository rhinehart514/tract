// The agent's visual surface (docs/explorations/visual-canvas.md, section 4): placement that never lands
// on a card, what the person is looking at, cards placed and pointed at kernel objects, and one run's review.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { sizeOf, type Point } from "../src/core/cards.ts";
import { findFrame, freeSpots, placeAll, rectOf, touches, type Rect } from "../src/core/placement.ts";
import type { ArchNode, Architecture } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

const card = (id: string, at: Point, kind: ArchNode["kind"] = "audience", extra: Partial<ArchNode> = {}): ArchNode => ({ id, kind, label: id, status: "idea", at, ...extra });
const noOverlap = (rects: Rect[]) => {
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(touches(rects[i] as Rect, rects[j] as Rect, 0), `${i} and ${j} overlap`).toBe(false);
};

describe("placeAll", () => {
  const board: Architecture = {
    nodes: [card("a", [0, 0]), card("b", [300, 0]), card("hero", [0, 200], "copy", { copy: "h", frame: "hero-desktop" })],
    edges: [],
    frames: [{ id: "lane-0", label: "Market", at: [1000, 0], size: [700, 700], area: "intelligence" }],
  };

  it("puts a card just right of the one it's near, lower down when that's taken", () => {
    const r = placeAll(board, [{ id: "n", kind: "note", place: { near: "a" } }]);
    // Right of a is where b sits, so it goes below b's row, still in a's column to the right.
    const [p] = r.placed;
    expect(p?.at[0]).toBe(260 + 24);
    expect(touches({ at: p?.at as Point, size: p?.size as Point }, rectOf(board.nodes[1] as ArchNode), 0)).toBe(false);
    expect(r.skipped).toEqual([]);
  });

  it("goes into a frame by its section's name, under the heading, and skips a frame that isn't there", () => {
    expect(findFrame(board.frames ?? [], "market")?.id).toBe("lane-0");
    const r = placeAll(board, [
      { id: "x", kind: "audience", place: { into: "Market" } },
      { id: "y", kind: "audience", place: { into: "Market" } },
      { id: "z", kind: "audience", place: { into: "Nowhere" } },
    ]);
    const [x, y] = r.placed;
    expect(x?.at[0]).toBeGreaterThanOrEqual(1000);
    expect(x?.at[1]).toBeGreaterThanOrEqual(190);
    expect(y && x && touches({ at: x.at, size: x.size }, { at: y.at, size: y.size }, 0)).toBe(false);
    expect(r.skipped).toEqual([{ id: "z", why: expect.stringContaining("No frame or section") }]);
  });

  it("fills the largest clear spot in view, and every card of mixed sizes lands clear of the rest", () => {
    const view = { x: -100, y: -100, w: 1600, h: 1000 };
    const r = placeAll(
      board,
      [
        { id: "h2", kind: "copy", frame: "hero-desktop" },
        { id: "e", kind: "copy", frame: "email-inbox" },
        { id: "n", kind: "number" },
        { id: "m", kind: "copy", frame: "hero-mobile" },
      ],
      view,
    );
    expect(r.placed.map((p) => p.id)).toEqual(["h2", "e", "n", "m"]);
    for (const p of r.placed) {
      expect(p.size).toEqual(sizeOf({ kind: p.id === "n" ? "number" : "copy", frame: p.id === "h2" ? "hero-desktop" : p.id === "e" ? "email-inbox" : p.id === "m" ? "hero-mobile" : undefined }));
      expect(p.at[0]).toBeGreaterThanOrEqual(view.x);
      expect(p.at[1]).toBeGreaterThanOrEqual(view.y);
      expect(p.at[0] + p.size[0]).toBeLessThanOrEqual(view.x + view.w);
      expect(p.at[1] + p.size[1]).toBeLessThanOrEqual(view.y + view.h);
    }
    noOverlap([...board.nodes.map(rectOf), ...r.placed.map((p) => ({ at: p.at, size: p.size }))]);
  });

  it("gathers one call's cards together near the middle of the view, not in its far corners", () => {
    const view = { x: -400, y: -400, w: 3000, h: 2000 };
    const r = placeAll(board, [{ id: "p", kind: "note" }, { id: "q", kind: "note" }, { id: "s", kind: "note" }], view);
    const mid = (p: { at: Point; size: Point }) => [p.at[0] + p.size[0] / 2, p.at[1] + p.size[1] / 2];
    const [a, ...rest] = r.placed.map(mid);
    for (const m of rest) expect(Math.hypot((m[0] ?? 0) - (a?.[0] ?? 0), (m[1] ?? 0) - (a?.[1] ?? 0))).toBeLessThan(700);
    noOverlap([...board.nodes.map(rectOf), ...r.placed.map((p) => ({ at: p.at, size: p.size }))]);
  });

  it("without a view, places right of everything, frames included", () => {
    const r = placeAll(board, [{ id: "n", kind: "note" }]);
    expect(r.placed[0]?.at[0]).toBeGreaterThan(1700);
    expect(r.placed[0]?.note).toContain("isn't open");
  });

  it("never moves a card already there, pinned or not, and an at on top of one moves down", () => {
    const pinned = new Set(["b"]);
    const before = structuredClone(board);
    const r = placeAll(board, [{ id: "b", kind: "note" }, { id: "on-b", kind: "note", place: { at: [300, 0] } }], null, pinned);
    expect(board).toEqual(before);
    expect(r.skipped[0]).toEqual({ id: "b", why: expect.stringContaining("pinned") });
    const p = r.placed[0];
    expect(p?.at[0]).toBe(300);
    expect(p?.at[1]).toBeGreaterThanOrEqual(120 + 24);
    expect(p?.note).toContain("moved down");
  });

  it("lists clear spots largest first, none touching a card", () => {
    const view = { x: 0, y: 0, w: 1200, h: 800 };
    const spots = freeSpots(view, board.nodes.map(rectOf));
    expect(spots.length).toBeGreaterThan(0);
    const areas = spots.map((s) => s.size[0] * s.size[1]);
    expect([...areas].sort((a, b) => b - a)).toEqual(areas);
    for (const s of spots) for (const n of board.nodes) expect(touches(s, rectOf(n), 0)).toBe(false);
  });
});

// ------------------------------------------------------------------ the tools

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; structuredContent?: unknown; isError?: boolean }> };
let gtm: Gtm;
let t: Record<string, Tool>;
let dir: string;
const call = async (name: string, args: Record<string, unknown>) => {
  const tool = t[name];
  if (!tool) throw new Error(`no tool ${name}`);
  const r = await tool.handler({ product: "alpha", agent: "claude", ...args });
  if (r.isError) throw new Error(r.content[0]?.text);
  return JSON.parse(r.content[0]?.text ?? "null");
};
const board = () => gtm.truth.architecture("alpha");
const look = (viewport: { x: number; y: number; w: number; h: number; zoom: number } | null, extra: Record<string, unknown> = {}) =>
  gtm.views.set("alpha", { page: "production", mode: "think", layout: "map", viewport, screen: [1440, 900], selection: [], card: null, ...extra }, "http://127.0.0.1:4317");

beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  dir = mkdtempSync(join(tmpdir(), "view-"));
  cpSync(FIXTURE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", "product: alpha"));
  await gtm.truth.register(dir);
  t = (buildServer(gtm, { product: "alpha" }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
});
afterEach(async () => {
  await gtm.close();
});

describe("tool names", () => {
  it("are there, and none approves, confirms, commits or sends", () => {
    const names = Object.keys(t);
    expect(names).toEqual(expect.arrayContaining(["get_view", "place_cards", "bind_card"]));
    expect(names.some((x) => /approve|override|commit|confirm|send|execute|deliver/.test(x))).toBe(false);
  });
});

describe("get_view", () => {
  it("says the app isn't open when it hasn't posted a view", async () => {
    const v = await call("get_view", {});
    expect(v).toMatchObject({ open: false, viewport: null, selection: null, inView: [], free: [] });
  });

  it("lists the cards in view at their real sizes and the clear spots, largest first", async () => {
    const b = await board();
    const home = b.nodes.find((n) => n.id === "home") as ArchNode;
    const [hx, hy] = home.at as Point;
    await look({ x: hx - 100, y: hy - 100, w: 900, h: 600, zoom: 1 }, { selection: ["home"], card: "home" });
    const v = await call("get_view", {});
    expect(v).toMatchObject({ open: true, mode: "think", layout: "map", selection: ["home"], card: "home" });
    const seen = v.inView.find((c: { id: string }) => c.id === "home");
    expect(seen).toMatchObject({ kind: "surface", size: sizeOf(home), flags: 0 });
    expect(v.free.length).toBeGreaterThan(0);
    for (const f of v.free as Rect[]) for (const n of b.nodes) expect(touches(f, rectOf(n), 0)).toBe(false);
  });

  it("says plainly why there's no picture instead of failing (e2e/agent-view.spec.ts takes a real one)", async () => {
    // Nothing is served at this view's origin here: the reason comes back, and the rest of the view with it.
    await gtm.views.set("alpha", { page: "production", mode: "run", layout: "map", viewport: { x: 0, y: 0, w: 800, h: 500, zoom: 1 }, screen: [1440, 900], selection: [], card: null }, "");
    const v = await call("get_view", { picture: true });
    expect(v.picture).toBeUndefined();
    expect(v.problem).toMatch(/loopback/);
    expect(v.open).toBe(true);
  });

  it("drops a view older than two minutes", async () => {
    await look({ x: 0, y: 0, w: 800, h: 500, zoom: 1 });
    expect(await gtm.views.latest("alpha", 0)).toBeNull();
  });
});

describe("place_cards", () => {
  it("places three cards inside the person's view, clear of every card, as Claude's change in the run", async () => {
    const b = await board();
    const xs = b.nodes.map((n) => n.at?.[0] ?? 0);
    const ys = b.nodes.map((n) => n.at?.[1] ?? 0);
    const vp = { x: Math.min(...xs) - 200, y: Math.min(...ys) - 200, w: Math.max(...xs) - Math.min(...xs) + 1200, h: Math.max(...ys) - Math.min(...ys) + 900, zoom: 0.5 };
    await look(vp);
    await call("begin_run", { prompt: "Lay out three hero angles" });
    const r = await call("place_cards", {
      why: "Three angles for the hero",
      cards: [
        { kind: "copy", frame: "hero-desktop", draft: { title: "Sell to the next fifty clients", body: "Your agent builds it. The owner says yes." } },
        { kind: "named", value: "promise" },
        { kind: "fact", claim: "approval", place: { view: true } },
      ],
      link: [{ from: "approval", to: "home", label: "backs" }],
    });
    expect(r.skipped).toEqual([]);
    expect(r.inView).toBe(true);
    expect(r.placed).toHaveLength(3);
    const after = await board();
    const rects = after.nodes.map(rectOf);
    noOverlap(rects);
    for (const p of r.placed as { id: string; at: Point; size: Point }[]) {
      expect(p.at[0]).toBeGreaterThanOrEqual(vp.x);
      expect(p.at[1] + p.size[1]).toBeLessThanOrEqual(vp.y + vp.h);
      const n = after.nodes.find((x) => x.id === p.id);
      expect(n?.by).toBe("claude");
      expect(n?.at).toEqual(p.at);
    }
    // The new copy is a suggestion tied to its card, of the kind its frame's channel takes.
    const copyCard = after.nodes.find((n) => n.kind === "copy");
    const asset = (await gtm.assets.list("alpha")).find((a) => a.id === copyCard?.copy);
    expect(asset).toMatchObject({ kind: "hero", card: copyCard?.id });
    expect(asset?.suggested?.title).toBe("Sell to the next fifty clients");
    expect(after.edges).toEqual(expect.arrayContaining([{ from: "approval", to: "home", label: "backs" }]));
    // Undoable: it's a change of the agent's, not settled.
    const h = await gtm.truth.history("alpha");
    expect(h[0]?.added).toEqual(expect.arrayContaining((r.placed as { id: string }[]).map((p) => p.id)));
  });

  it("skips what points at nothing, with why, and places the rest", async () => {
    const r = await call("place_cards", {
      why: "Try a few",
      cards: [{ kind: "fact", claim: "nope" }, { kind: "copy", asset: "missing" }, { kind: "note", text: "Ask about Webflow", place: { near: "home" } }, { kind: "note", text: "x", place: { into: "Nowhere" } }],
    });
    expect(r.placed.map((p: { id: string }) => p.id)).toEqual(["ask-about-webflow"]);
    expect(r.skipped.map((s: { why: string }) => s.why)).toEqual([expect.stringContaining("No fact"), expect.stringContaining("No copy"), expect.stringContaining("No frame or section")]);
  });

  it("refuses more than twelve at once", async () => {
    await expect(call("place_cards", { why: "Flood", cards: Array.from({ length: 13 }, (_, i) => ({ kind: "note", text: `n${i}` })) })).rejects.toThrow();
  });
});

describe("bind_card", () => {
  it("turns Claude's note into a value card and returns it as it reads", async () => {
    const r = await call("place_cards", { why: "A note", cards: [{ kind: "note", text: "The price goes here" }] });
    const id = r.placed[0].id;
    const bound = await call("bind_card", { card: id, to: { to: "named", value: "promise" }, why: "Show the promise" });
    expect(bound.card).toMatchObject({ id, kind: "named", value: "promise", label: "Promise", reads: expect.stringContaining("Your agent can build") });
    expect(bound.was).toBe("note");
    const n = (await board()).nodes.find((x) => x.id === id);
    expect(n).toMatchObject({ kind: "named", value: "promise", by: "claude" });
    expect(n?.on).toBeUndefined();
  });

  it("refuses the person's card, a kind that doesn't match, and a target that isn't there", async () => {
    await expect(call("bind_card", { card: "home", to: { to: "fact", claim: "approval" }, why: "x" })).rejects.toThrow(/person's card/);
    const r = await call("place_cards", { why: "A fact", cards: [{ kind: "fact", claim: "approval" }] });
    const id = r.placed[0].id;
    await expect(call("bind_card", { card: id, to: { to: "named", value: "price" }, why: "x" })).rejects.toThrow(/fact card/);
    await expect(call("bind_card", { card: id, to: { to: "fact", claim: "nope" }, why: "x" })).rejects.toThrow(/No fact/);
    const ok = await call("bind_card", { card: id, to: { to: "fact", claim: "keys" }, why: "The other fact" });
    expect(ok.card).toMatchObject({ kind: "fact", claim: "keys", text: "The agent never handles a client's credentials" });
  });
});

describe("get_architecture", () => {
  it("returns every card resolved beside the board", async () => {
    await call("place_cards", { why: "A fact", cards: [{ kind: "fact", claim: "approval" }] });
    const a = await call("get_architecture", {});
    expect(a.architecture.nodes.length).toBe(a.cards.length);
    expect(a.cards.find((c: { kind: string }) => c.kind === "fact")).toMatchObject({ claim: "approval", text: expect.stringContaining("owner's yes") });
  });
});

describe("the run review", () => {
  it("lists the board's changes with words before and after, proposals with their ripple, suggested copy and code changes", async () => {
    // Copy that names the price, so a price proposal ripples through it.
    await gtm.assets.save("alpha", "pricing-page", { kind: "pricing", title: "Pricing", body: "Strelva is {price}." });
    await call("begin_run", { prompt: "Rework the offer" });
    const placed = await call("place_cards", { why: "Hero angle", cards: [{ kind: "copy", frame: "x-post", draft: { body: "Your agent builds it; the owner says yes." } }, { kind: "note", text: "Try annual" }] });
    const note = placed.placed[1].id;
    await call("bind_card", { card: note, to: { to: "named", value: "price" }, why: "Show the price" });
    await call("propose_offer_change", { price: "$49 a month", rationale: "Owners pay monthly" });
    await call("propose_code_change", { title: "Keep ?ref through checkout", change: "In src/checkout.ts, keep the ref param.", why: "The bet counts by ref." });
    const run = (await gtm.workspace("alpha")).runs[0];
    expect(run?.prompt).toBe("Rework the offer");
    const r = await gtm.reviewRun("alpha", run?.id ?? "");
    expect(r?.board.added.map((c) => c.id)).toEqual(expect.arrayContaining(placed.placed.map((p: { id: string }) => p.id)));
    const priceCard = r?.board.added.find((c) => c.id === note);
    // A lens card reads as what it shows: the price as the GTM says it; new copy as its suggested words.
    expect(priceCard).toMatchObject({ kind: "named", label: expect.stringMatching(/^Price: /), was: null, now: expect.stringMatching(/^Price: /) });
    expect(r?.board.added.find((c) => c.kind === "copy")?.now).toBe("Your agent builds it; the owner says yes.");
    expect(r?.proposals).toHaveLength(1);
    expect(r?.proposals[0]).toMatchObject({ kind: "offer", title: "Price", changes: [{ what: "Price", now: "$49 a month" }], inbox: expect.stringMatching(/^proposal-/) });
    expect(r?.proposals[0]?.ripple?.copy[0]).toMatchObject({ asset: "pricing-page", now: expect.stringContaining("$49 a month"), lapses: false });
    expect(r?.copy).toHaveLength(1);
    expect(r?.copy[0]).toMatchObject({ kind: "post", frame: "x-post", shown: { body: "Your agent builds it; the owner says yes." }, inbox: expect.stringMatching(/^copy-/) });
    expect(r?.code[0]).toMatchObject({ title: "Keep ?ref through checkout", pr: null, inbox: expect.stringMatching(/^change-/) });
    // Each piece of work records its run, so the review matches it by id.
    expect((await gtm.truth.proposals("alpha"))[0]?.run).toBe(run?.id);
    expect((await gtm.changes.list("alpha"))[0]?.run).toBe(run?.id);
    expect((await gtm.assets.list("alpha")).find((a) => a.suggested)?.suggested?.run).toBe(run?.id);
    // Work from another run, even by the same agent in this run's time, isn't this run's.
    await gtm.truth.propose("alpha", "rule", { scope: "global", kind: "avoid", value: "synergy" }, "why", "claude", { run: "another-run" });
    expect((await gtm.reviewRun("alpha", run?.id ?? ""))?.proposals).toHaveLength(1);
  });

  it("is null for a run that isn't there", async () => {
    expect(await gtm.reviewRun("alpha", "nope")).toBeNull();
  });
});
