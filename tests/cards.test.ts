import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { countedFit, names, resolveCards, sizeOf, type CardsInput } from "../src/core/cards.ts";
import type { Asset, Claim } from "../src/core/types.ts";
import { readDoc, writeDoc } from "../src/truth/files.ts";

const FILE = `tract: 1
product: alpha
name: Alpha
promise: Ship it with a yes
price: $19 a month
board:
  nodes:
    - id: price
      kind: named
      value: price
    - id: hero
      kind: copy
      copy: hero-v1
      frame: hero-desktop
    - id: proof
      kind: fact
      claim: undo
    - id: visits
      kind: number
      source:
        from: results
        asset: hero-v1
        kind: visit
    - id: idea
      kind: note
      label: One click undo
      on: hero
`;

const asset = (over: Partial<Asset>): Asset => ({
  id: "hero-v1", kind: "hero", card: null, title: "Undo anything", body: "From {price}.\n- one\n- two", file: null, approved: null, published: null, suggested: null, hash: "h", to: null, replies: [], delivered: null, gtm: null,
  shown: { title: "Undo anything", body: "From $19 a month.\n- one\n- two" }, reads: "r", values: [], lapsed: [], items: [], template: null, pr: null, ...over,
});
const claim: Claim = { id: "undo", text: "Every change undoes in one click", anchor: { kind: "file", raw: "src/a.ts", path: "src/a.ts" }, status: "verified", confirmedExcerpt: "x", currentExcerpt: "undo()" };

describe("lens cards", () => {
  it("round-trip the file with only their pointer stored", () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-cards-"));
    const path = join(dir, "alpha.tract");
    writeFileSync(path, FILE);
    const d = readDoc(path);
    writeDoc(path, d);
    const again = readDoc(path);
    // Written sorted by id (src/truth/files.ts), so a reorder in memory never shows as a diff.
    expect(again.board.nodes.map((n) => [n.id, n.kind])).toEqual([["hero", "copy"], ["idea", "note"], ["price", "named"], ["proof", "fact"], ["visits", "number"]]);
    expect(readFileSync(path, "utf8")).not.toMatch(/label: ""/);
  });

  it("refuses a lens card with no pointer", () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-cards-"));
    const path = join(dir, "alpha.tract");
    writeFileSync(path, FILE.replace("      value: price\n", ""));
    expect(() => readDoc(path)).toThrow(/value card needs value/);
  });

  it("resolve to their object's words, fit and numbers", () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-cards-"));
    const path = join(dir, "alpha.tract");
    writeFileSync(path, FILE);
    const board = readDoc(path).board;
    const input: CardsInput = {
      board: { nodes: board.nodes },
      offer: { id: "main", name: "Main", promise: "Ship it with a yes", offer: "", price: "$19 a month", audiences: [], own: [] },
      claims: [claim],
      assets: [asset({})],
      readings: {},
      results: { "hero-v1": { n: { visit: 31, signup: 2, payment: 0, reply: 0, install: 0, cancel: 0, booking: 0, call: 0, donation: 0, listing: 0, subscriber: 0, other: 0 }, money: {}, first: null, last: null, outcomes: 33 } },
      bet: null,
    };
    const [price, hero, proof, visits, idea] = resolveCards(input);
    expect(price).toMatchObject({ kind: "named", reads: "$19 a month", usedBy: ["hero-v1"] });
    expect(hero).toMatchObject({ kind: "copy", frame: "hero-desktop", state: "draft" });
    expect(proof).toMatchObject({ kind: "fact", status: "verified", excerpt: "undo()" });
    expect(visits).toMatchObject({ kind: "number", value: 31 });
    expect(idea).toMatchObject({ kind: "note", text: "One click undo", on: "hero" });
    expect(resolveCards({ ...input, assets: [] })[1]).toMatchObject({ kind: "missing", was: "copy" });
    // A real 0 among other results stays 0; copy with no results at all has nothing measuring it yet.
    const had = input.results["hero-v1"] as CardsInput["results"][string];
    const zero = { ...had, n: { ...had.n, visit: 0 } };
    expect(resolveCards({ ...input, results: { "hero-v1": zero } })[3]).toMatchObject({ kind: "number", value: 0 });
    expect(resolveCards({ ...input, results: { "hero-v1": { ...zero, n: { ...zero.n, signup: 0 }, outcomes: 0 } } })[3]).toMatchObject({ kind: "number", value: null });
    expect(resolveCards({ ...input, results: {} })[3]).toMatchObject({ kind: "number", value: null });
    // Copy an agent drafted reads as its suggestion, filled in, until the person accepts it.
    const drafted = asset({ title: "", body: "", shown: { title: "", body: "" }, suggested: { title: "Undo it", body: "From {price}, and {undo}.", why: "w", by: "claude", at: "t", stale: false } });
    expect(resolveCards({ ...input, assets: [drafted] })[1]).toMatchObject({ kind: "copy", state: "suggested", title: "Undo it", shown: { title: "Undo it", body: "From $19 a month, and Every change undoes in one click." } });
  });

  it("count where a frame cuts copy", () => {
    const long = "word ".repeat(12).trim();
    const fit = countedFit("hero-desktop", { title: long, body: "" });
    expect(fit.cut.find((c) => c.limit === "headline_words")).toMatchObject({ n: 12, max: 10, over: true });
    expect(fit.belowFold).toContain("title");
    expect(countedFit("x-post", { title: "", body: "a".repeat(281) }).cut[0]?.over).toBe(true);
    expect(sizeOf({ kind: "copy", frame: "email-inbox" })).toEqual([360, 300]);
  });

  it("find copy that names a value", () => {
    expect(names("From {price}.", "price")).toBe(true);
    expect(names("From {price.pro}.", "price")).toBe(true);
    expect(names("Says {undo}", "fact:undo")).toBe(true);
    expect(names("$19", "price")).toBe(false);
  });
});
