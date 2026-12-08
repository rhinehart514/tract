// `tract merge` with real git (src/truth/merge.ts): two branches that each change the board, merged by
// `git merge` through the driver tract init installs. The result parses, keeps both sides' independent
// changes, and leaves every true clash as a comment on the card or frame it's about, never as conflict
// markers. Also an older board (map cards, hand-drawn lines) merged against a branch that folded it.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ArchNode } from "../src/core/types.ts";
import { readDoc, readRaw, writeDoc, type Tract } from "../src/truth/files.ts";
import { installMergeDriver, MERGE_ATTRIBUTE } from "../src/truth/start.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

// A repo with the driver installed the way tract init installs it, run from the sources (tract may not
// be on PATH here), and the file written by the repo's own writer.
const repoWith = (file: string) => {
  const repo = mkdtempSync(join(tmpdir(), "tract-merge-"));
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
  const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", env });
  git("init", "-q", "-b", "main");
  const path = join(repo, "alpha.tract");
  writeFileSync(path, file);
  expect(installMergeDriver(repo)).toBe("added");
  expect(readFileSync(join(repo, ".gitattributes"), "utf8")).toContain(MERGE_ATTRIBUTE);
  expect(git("config", "--get", "merge.tract.driver").trim()).toBe("tract merge %O %A %B");
  git("config", "merge.tract.driver", `node ${CLI} merge %O %A %B`);
  git("add", "-A");
  git("commit", "-qm", "base");
  const change = (f: (d: Tract) => void) => {
    const d = readDoc(path);
    f(d);
    writeDoc(path, d);
  };
  return { repo, path, git, change };
};

const card = (d: Tract, id: string): ArchNode => {
  const n = d.board.nodes.find((x) => x.id === id);
  if (!n) throw new Error(`no card ${id}`);
  return n;
};
const set = (d: Tract, id: string, patch: Partial<ArchNode>) => (d.board.nodes = d.board.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)));
const frame = (d: Tract, id: string) => d.board.frames?.find((f) => f.id === id);
const noMarkers = (text: string) => expect(text).not.toMatch(/^(<{7}|={7}|>{7})/m);

const BASE = `tract: 1
product: alpha
name: Alpha
promise: Ship it with a yes
offer: Undo on every change
price: $19 a month
facts:
  - id: setup-time
    says: Set up in two minutes
board:
  nodes:
    - { id: promise, kind: named, value: promise }
    - { id: price, kind: named, value: price }
    - { id: hero, kind: copy, copy: hero-a, frame: hero-desktop }
    - { id: post, kind: copy, copy: post-a, frame: x-post }
    - { id: setup, kind: fact, claim: setup-time }
    - { id: tighten, kind: note, label: Tighten the hero, on: hero }
  frames:
    - { id: pricing, label: Pricing, at: [0, 0], size: [1600, 900], values: { price: $19 a month } }
layout:
  promise: [40, 60]
  price: [300, 60]
  hero: [40, 220]
  post: [600, 220]
  setup: [1100, 60]
  tighten: [40, 180]
assets:
  hero-a: { kind: hero, title: Undo anything, body: "From {price}. {promise}." }
  post-a: { kind: post, body: "Now {price}." }
`;

describe("tract merge, two real branches", () => {
  const run = () => {
    const r = repoWith(BASE);
    // pricing-test: rewords a value, adds a copy card, edits a frame's values, and clashes.
    r.git("checkout", "-qb", "pricing-test");
    r.change((d) => {
      d.promise = "Ship it safely";
      d.assets["hero-b"] = { kind: "hero", title: "Roll back anything", body: "{promise} for {price}." };
      d.board.nodes.push({ id: "hero-b", kind: "copy", label: "", copy: "hero-b", frame: "hero-mobile", at: [40, 600] });
      const f = frame(d, "pricing");
      if (f) f.values = { price: "$39 a month", promise: "Ship in a week" };
      set(d, "post", { frame: "listing" });
    });
    r.git("commit", "-qam", "pricing-test");
    // main: moves cards and adds a comment, and clashes on the same card's pointer and frame value.
    r.git("checkout", "-q", "main");
    r.change((d) => {
      set(d, "price", { at: [300, 400], pinned: true });
      set(d, "setup", { at: [1200, 500] });
      d.board.nodes.push({ id: "ask-post", kind: "note", label: "Is this the right channel?", on: "post", at: [600, 180] });
      const f = frame(d, "pricing");
      if (f) f.values = { price: "$29 a month" };
      set(d, "post", { frame: "bluesky-post" });
    });
    r.git("commit", "-qam", "main");
    r.git("merge", "-q", "--no-edit", "pricing-test");
    return r;
  };

  it("merges clean: no conflict markers, nothing left unmerged, and the file reads", () => {
    const r = run();
    noMarkers(readFileSync(r.path, "utf8"));
    expect(r.git("status", "--porcelain").trim()).toBe("");
    expect(() => readDoc(r.path)).not.toThrow();
  });

  it("keeps both sides' independent changes", () => {
    const d = readDoc(run().path);
    // main's moves (one pinned) and comment.
    expect(card(d, "price")).toMatchObject({ at: [300, 400], pinned: true });
    expect(card(d, "setup").at).toEqual([1200, 500]);
    expect(card(d, "ask-post")).toMatchObject({ kind: "note", on: "post", label: "Is this the right channel?" });
    // pricing-test's reworded value, new copy card and its copy, and the frame value only it set.
    expect(d.promise).toBe("Ship it safely");
    expect(card(d, "hero-b")).toMatchObject({ kind: "copy", copy: "hero-b", frame: "hero-mobile", at: [40, 600] });
    expect(d.assets["hero-b"]?.title).toBe("Roll back anything");
    expect(frame(d, "pricing")?.values?.promise).toBe("Ship in a week");
    // Untouched on both sides: as it was.
    expect(card(d, "hero")).toMatchObject({ copy: "hero-a", frame: "hero-desktop", at: [40, 220] });
    expect(card(d, "tighten")).toMatchObject({ on: "hero", label: "Tighten the hero" });
  });

  it("leaves the clash on a card's pointer as ours, with theirs in a comment on the card", () => {
    const d = readDoc(run().path);
    expect(card(d, "post").frame).toBe("bluesky-post");
    const said = d.board.nodes.filter((n) => n.kind === "note" && n.on === "post" && n.id !== "ask-post");
    expect(said.map((n) => n.label)).toEqual(["On `pricing-test` this was drawn as “listing”"]);
  });

  it("leaves the clash on a frame's value as ours, with theirs in a comment on the frame", () => {
    const d = readDoc(run().path);
    expect(frame(d, "pricing")?.values?.price).toBe("$29 a month");
    const said = d.board.nodes.filter((n) => n.kind === "note" && n.on === "pricing");
    expect(said.map((n) => n.label)).toEqual(["On `pricing-test` this frame's {price} was “$39 a month”"]);
    // Placed inside the frame it's about.
    const f = frame(d, "pricing");
    const at = said[0]?.at;
    expect(at && f && at[0] >= f.at[0] && at[0] <= f.at[0] + f.size[0] && at[1] >= f.at[1] && at[1] <= f.at[1] + f.size[1]).toBe(true);
  });

  it("writes the merged file in today's shape: a second write changes nothing", () => {
    const r = run();
    const once = readFileSync(r.path, "utf8");
    writeDoc(r.path, readDoc(r.path));
    expect(readFileSync(r.path, "utf8")).toBe(once);
  });
});

// An older file: map cards (an audience with a subject, an intent, a conversion), a loose note and
// hand-drawn lines, every card's `at` on the card.
const LEGACY = `tract: 1
product: alpha
name: Alpha
promise: Ship it with a yes
subjects:
  - { id: agencies, kind: audience, name: Agencies }
board:
  nodes:
    - { id: who, kind: audience, label: Agencies, subject: agencies, at: [40, 40] }
    - { id: why, kind: intent, label: Wants fewer reverts, notes: From three calls, at: [300, 40] }
    - { id: signups, kind: conversion, label: Signups, at: [600, 40] }
    - { id: idea, kind: note, label: Try a calculator, at: [40, 300] }
  edges:
    - { from: who, to: why, label: because, says: They lost a client to a bad deploy }
    - { from: why, to: signups }
`;

describe("tract merge, an older board against a branch that folded it", () => {
  const run = () => {
    const r = repoWith(LEGACY);
    // old-tract: a branch made with an older Tract, still writing the old shape by hand.
    r.git("checkout", "-qb", "old-tract");
    writeFileSync(
      r.path,
      LEGACY.replace("label: Wants fewer reverts", "label: Wants zero reverts")
        .replace("    - { id: idea, kind: note, label: Try a calculator, at: [40, 300] }\n", "    - { id: idea, kind: note, label: Try a calculator, at: [40, 300] }\n    - { id: rival, kind: competitor, label: Vercel rollbacks, at: [900, 40] }\n")
        .replace("    - { from: why, to: signups }\n", "    - { from: why, to: signups }\n    - { from: rival, to: who, label: conflicts, says: They already undo deploys }\n"),
    );
    r.git("commit", "-qam", "old-tract");
    // main: this Tract reads and writes it once (the fold), then moves a card.
    r.git("checkout", "-q", "main");
    r.change((d) => set(d, "signups", { at: [600, 400] }));
    r.git("commit", "-qam", "folded");
    r.git("merge", "-q", "--no-edit", "old-tract");
    return r;
  };

  it("merges to a file in today's shape that reads, with no lines left", () => {
    const r = run();
    const text = readFileSync(r.path, "utf8");
    noMarkers(text);
    expect(text).not.toMatch(/^\s+edges:/m);
    const kinds = (readRaw(r.path)?.board as { nodes: { kind: string }[] }).nodes.map((n) => n.kind);
    expect(kinds.filter((k) => !["named", "fact", "copy", "number", "note"].includes(k))).toEqual([]);
    expect(r.git("status", "--porcelain").trim()).toBe("");
    expect(() => readDoc(r.path)).not.toThrow();
  });

  it("keeps the folded side's cards and move, and the old side's new words, card and line", () => {
    const d = readDoc(run().path);
    expect(card(d, "who")).toMatchObject({ kind: "named", value: "subject:agencies" });
    expect(card(d, "signups")).toMatchObject({ kind: "number", source: { from: "reading", card: "signups" }, at: [600, 400] });
    // The intent folded into a comment; the old side's rewording reaches it.
    expect(card(d, "why")).toMatchObject({ kind: "note" });
    expect(card(d, "why").label).toBe("Wants zero reverts. From three calls");
    // Not a clash: only the old side changed those words, once both are read in today's shape.
    expect(d.board.nodes.filter((n) => n.id.endsWith("-on-other"))).toEqual([]);
    // The old side's new rival, and its new line, which folds into a comment on the rival.
    expect(d.subjects.some((s) => s.kind === "rival" && s.name === "Vercel rollbacks")).toBe(true);
    expect(d.board.nodes.some((n) => n.kind === "note" && /They already undo deploys/.test(n.label))).toBe(true);
    // The base's line with words became one comment, not two.
    expect(d.board.nodes.filter((n) => n.kind === "note" && /lost a client/.test(n.label))).toHaveLength(1);
    // Every comment is on something that's there.
    const ids = new Set([...d.board.nodes.map((n) => n.id), ...(d.board.frames ?? []).map((f) => f.id)]);
    for (const n of d.board.nodes.filter((x) => x.kind === "note")) expect(ids.has(n.on ?? ""), n.id).toBe(true);
  });
});
