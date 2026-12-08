// Older boards fold into the five primitives on read (docs/adr/0023, src/core/fold.ts), and the first
// save writes the new shape: no lines, every comment on a card or a frame.

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { foldBoard, isLegacy, LEFTOVER_FRAME, type LegacyBoard } from "../src/core/fold.ts";
import type { Architecture } from "../src/core/types.ts";
import { readDoc, writeDoc } from "../src/truth/files.ts";

const frame = { id: "who", label: "Who", at: [0, 0] as [number, number], size: [800, 600] as [number, number] };

describe("foldBoard", () => {
  it("turns an audience, rival or partner with a subject into a value showing that subject", () => {
    const b: LegacyBoard = {
      nodes: [
        { id: "owners", kind: "audience", label: "Agency owners", subject: "agency-owners", at: [10, 10], by: "you" },
        { id: "webflow", kind: "competitor", label: "Webflow", subject: "webflow" },
        { id: "vercel", kind: "partner", label: "Vercel", subject: "vercel" },
      ],
    };
    const out = foldBoard(b);
    expect(out.nodes).toEqual([
      { id: "owners", kind: "named", label: "", value: "subject:agency-owners", at: [10, 10], by: "you" },
      { id: "webflow", kind: "named", label: "", value: "subject:webflow" },
      { id: "vercel", kind: "named", label: "", value: "subject:vercel" },
    ]);
  });

  it("turns a conversion or loop into a number reading the same card's readings, keeping its id and name", () => {
    const out = foldBoard({ nodes: [{ id: "signup", kind: "conversion", label: "Sign-ups", at: [0, 0] }, { id: "referrals", kind: "loop", label: "Referrals" }] });
    expect(out.nodes).toEqual([
      { id: "signup", kind: "number", label: "Sign-ups", source: { from: "reading", card: "signup" }, at: [0, 0] },
      { id: "referrals", kind: "number", label: "Referrals", source: { from: "reading", card: "referrals" } },
    ]);
  });

  it("turns any other map card into a comment on the frame it sat in, keeping its words, notes and address", () => {
    const out = foldBoard({
      nodes: [{ id: "home", kind: "surface", label: "strelva.com", notes: "The front door", perception: "Agencies stay in control", url: "https://strelva.com", at: [40, 40] }],
      frames: [frame],
    });
    expect(out.nodes).toEqual([{ id: "home", kind: "note", label: "strelva.com. The front door. Agencies stay in control. https://strelva.com", on: "who", at: [40, 40] }]);
    expect(out.frames).toEqual([frame]);
  });

  it("hangs a loose note on its frame, else the nearest card, else a frame made for what's left", () => {
    const inFrame = foldBoard({ nodes: [{ id: "n", kind: "note", label: "Why?", at: [100, 100] }], frames: [frame] });
    expect(inFrame.nodes[0]).toMatchObject({ id: "n", on: "who" });
    const near = foldBoard({
      nodes: [
        { id: "far", kind: "fact", label: "", claim: "far", at: [5000, 5000] },
        { id: "close", kind: "fact", label: "", claim: "close", at: [1000, 1000] },
        { id: "n", kind: "note", label: "Is this true?", at: [1100, 1050] },
      ],
    });
    expect(near.nodes.find((n) => n.id === "n")).toMatchObject({ on: "close" });
    const alone = foldBoard({ nodes: [{ id: "a", kind: "note", label: "One" }, { id: "b", kind: "intent", label: "Two" }] });
    expect(alone.frames?.map((f) => f.id)).toEqual([LEFTOVER_FRAME]);
    expect(alone.nodes.map((n) => [n.id, n.kind, n.on])).toEqual([
      ["a", "note", LEFTOVER_FRAME],
      ["b", "note", LEFTOVER_FRAME],
    ]);
    for (const n of alone.nodes) expect(n.at).toBeDefined();
  });

  it("turns a line with words into a comment on its first card, and drops a line without words", () => {
    const out = foldBoard({
      nodes: [
        { id: "copy", kind: "copy", label: "", copy: "hero", frame: "hero-desktop", at: [0, 0] },
        { id: "fact", kind: "fact", label: "", claim: "undo", at: [600, 0] },
      ],
      edges: [
        { from: "copy", to: "fact", label: "conflicts", says: "The hero says instant; the code says a minute." },
        { from: "fact", to: "copy" },
        { from: "fact", to: "copy", label: "backs" },
      ],
    });
    const comments = out.nodes.filter((n) => n.kind === "note");
    expect(comments).toEqual([{ id: "line-copy-fact", kind: "note", label: "Conflicts with “fact”: The hero says instant; the code says a minute.", on: "copy", at: [0, -40] }]);
    expect("edges" in out).toBe(false);
  });

  it("moves a lens card's own words into a comment on it", () => {
    const out = foldBoard({ nodes: [{ id: "price", kind: "named", label: "Our price", notes: "Check with Stripe", value: "price", at: [0, 100] }] });
    expect(out.nodes).toEqual([
      { id: "price", kind: "named", label: "", value: "price", at: [0, 100] },
      { id: "price-note", kind: "note", label: "Our price. Check with Stripe", on: "price", at: [0, 60] },
    ]);
  });

  it("leaves a board already in the five primitives as it is", () => {
    const board: Architecture = {
      nodes: [
        { id: "price", kind: "named", label: "", value: "price", at: [0, 0], by: "you", pinned: true },
        { id: "hero", kind: "copy", label: "", copy: "hero", frame: "x-post", at: [300, 0] },
        { id: "undo", kind: "fact", label: "", claim: "undo", at: [700, 0] },
        { id: "visits", kind: "number", label: "Visits", source: { from: "results", asset: "hero", kind: "visit" } },
        { id: "why", kind: "note", label: "Why this price?", on: "price", act: "Check Stripe", by: "claude" },
        { id: "on-frame", kind: "note", label: "Empty so far", on: "who" },
      ],
      frames: [{ ...frame, values: { price: "$29" }, of: "main" }],
    };
    expect(isLegacy(board)).toBe(false);
    expect(foldBoard(board)).toEqual(board);
    expect(foldBoard(foldBoard(board))).toEqual(board);
  });
});

const LEGACY = `tract: 1
product: alpha
name: Alpha
promise: Undo any change in one click
audiences:
  - id: owners
    who: Agency owners
subjects: []
facts:
  - id: undo
    says: Every change undoes in one click
board:
  nodes:
    - id: owners
      kind: audience
      label: Agency owners
      status: live
      notes: Run 5-50 client sites.
    - id: home
      kind: surface
      label: Home
      status: live
      surface: owned
      url: https://alpha.example
      audience: owners
      shape: page
      area: distribution
    - id: signups
      kind: conversion
      label: Sign-ups
      status: building
    - id: idea
      kind: note
      label: Try a free tier
    - id: proof
      kind: fact
      claim: undo
  edges:
    - from: home
      to: signups
      label: "140 · 13%"
    - from: idea
      to: owners
      label: backs
      says: Owners asked for it twice.
  frames:
    - id: lane-0
      label: Market
      at: [-20, -20]
      size: [1200, 900]
      area: intelligence
layout:
  owners: [0, 0]
  home: [300, 0]
  signups: [600, 0]
  idea: [0, 300]
  proof: [300, 300]
`;

describe("a legacy .tract file", () => {
  it("reads folded, writes the new shape (no lines, every comment on something) and reads back the same", () => {
    const path = join(mkdtempSync(join(tmpdir(), "tract-fold-")), "alpha.tract");
    writeFileSync(path, LEGACY);
    const first = readDoc(path);
    // Reading never writes.
    expect(readFileSync(path, "utf8")).toBe(LEGACY);
    expect(first.board.nodes.map((n) => [n.id, n.kind])).toEqual([
      ["owners", "named"],
      ["signups", "number"],
      ["proof", "fact"],
      ["line-idea-owners", "note"],
      ["home", "note"],
      ["idea", "note"],
    ]);
    expect(first.board.nodes.find((n) => n.id === "owners")?.value).toBe("subject:owners");
    expect(first.subjects).toEqual([{ id: "owners", kind: "audience", name: "Agency owners", about: "Run 5-50 client sites." }]);
    expect(first.board.frames?.map((f) => f.id)).toEqual(["lane-0"]);

    writeDoc(path, first);
    const text = readFileSync(path, "utf8");
    const y = parse(text) as { board: { nodes: Record<string, unknown>[]; edges?: unknown }; audiences?: unknown };
    expect(y.board.edges).toBeUndefined();
    expect(y.audiences).toBeUndefined();
    for (const n of y.board.nodes) {
      expect(["named", "fact", "copy", "number", "note"]).toContain(n.kind);
      for (const k of ["status", "surface", "url", "audience", "notes", "shape", "area", "subject", "perception"]) expect(n[k]).toBeUndefined();
      if (n.kind === "note") expect(typeof n.on).toBe("string");
      else if (n.kind !== "number") expect(n.label).toBeUndefined();
    }
    expect(text).not.toContain("140 · 13%");

    const again = readDoc(path);
    // The file keeps cards sorted by id; nothing else about them changed.
    const sorted = (a: Architecture) => ({ ...a, nodes: [...a.nodes].sort((x, y) => x.id.localeCompare(y.id)) });
    expect(sorted(again.board)).toEqual(sorted(first.board));
    writeDoc(path, again);
    expect(readFileSync(path, "utf8")).toBe(text);
  });

  it("refuses to write a comment on nothing, or on a card that isn't there", () => {
    const path = join(mkdtempSync(join(tmpdir(), "tract-fold-")), "alpha.tract");
    writeFileSync(path, LEGACY);
    const d = readDoc(path);
    d.board.nodes.push({ id: "stray", kind: "note", label: "Hm", on: "nowhere" });
    expect(() => writeDoc(path, d)).toThrow(/nowhere/);
    d.board.nodes = d.board.nodes.filter((n) => n.id !== "stray");
    d.board.nodes.push({ id: "bare", kind: "note", label: "Hm" });
    expect(() => writeDoc(path, d)).toThrow(/isn't on anything/);
  });
});
