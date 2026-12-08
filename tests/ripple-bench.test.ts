// Ripple at the size a real board reaches (core/ripple.ts): 30 pieces of copy naming {price}, drawn in
// mixed frames, re-rippled on every keystroke in the price card. One keystroke must stay inside a 60fps
// frame: under 16ms median over 50 runs. Prints its numbers so the PR can report them.
import { describe, expect, it } from "vitest";
import type { FrameId } from "../src/core/distribution.ts";
import type { GtmOffer } from "../src/core/offers.ts";
import { ripple, type RippleInput } from "../src/core/ripple.ts";
import type { ArchNode, AssetKind, Claim } from "../src/core/types.ts";

const FRAMES: [FrameId, AssetKind][] = [
  ["hero-desktop", "hero"],
  ["hero-mobile", "hero"],
  ["email-inbox", "email"],
  ["email-open", "email"],
  ["x-post", "post"],
  ["bluesky-post", "post"],
  ["listing", "page"],
  ["search-result", "page"],
  ["link-card", "page"],
];

const main: GtmOffer = { id: "main", name: "Main", promise: "Ship it with a yes", offer: "Undo on every change", price: "$19 a month", audiences: [], own: [] };
const solo: GtmOffer = { id: "solo", name: "Solo", promise: "Ship alone, safely", offer: "Undo on every change", price: "$9 a month", audiences: [], own: ["price"] };
const facts: Claim[] = Array.from({ length: 12 }, (_, i) => ({ id: `fact-${i}`, text: `Every change undoes in ${i + 1} clicks`, anchor: { kind: "file", raw: "src/a.ts", path: "src/a.ts" }, status: "verified", confirmedExcerpt: "x", currentExcerpt: "undo()" }));
const offer: RippleInput["offer"] = { name: "Alpha", primaryPromise: main.promise, offer: main.offer, price: main.price, pillars: ["Undo", "Review"], audiences: [], gtms: [main, solo], claims: facts, rules: [], bet: null };

const BODY = [
  "Undo any change your agent makes. From {price}. {fact-1}.",
  "Founders who ship alone pay {price} and get {offer}. {fact-3}. Try it today: https://alpha.dev/?ref=x",
  "Ship it with a yes for {price}.\n- {fact-2}\n- {fact-4}\n- Cancel any time",
];
const KIND_OF = Object.fromEntries(FRAMES) as Record<FrameId, AssetKind>;

const boardOf30 = (): RippleInput => {
  const assets: RippleInput["assets"] = [];
  const nodes: ArchNode[] = [];
  for (let i = 0; i < 30; i++) {
    const [frame] = FRAMES[i % FRAMES.length] as [FrameId, AssetKind];
    const id = `copy-${i}`;
    assets.push({ id, kind: KIND_OF[frame], title: i % 3 ? `Alpha for {price}` : "Undo anything", body: BODY[i % BODY.length] ?? "", gtm: i % 7 === 0 ? "solo" : "main", approved: i % 2 ? { hash: "h", on: "2026-12-01" } : null });
    nodes.push({ id: `card-${i}`, kind: "copy", label: "", copy: id, frame, at: [i * 40, i * 30] });
  }
  // Copy that names no value rides along, as it does on a real board.
  for (let i = 0; i < 10; i++) assets.push({ id: `plain-${i}`, kind: "post", title: "", body: "Nothing to fill in here.", gtm: "main", approved: null });
  nodes.push({ id: "price-card", kind: "named", label: "", value: "price", at: [0, 0] });
  return { offer, assets, board: { nodes } };
};

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

describe("ripple at 30 copy cards", () => {
  it("reaches every piece of copy that names {price}, in its own frame", () => {
    const input = boardOf30();
    const r = ripple(input, { value: "price", to: "$24 a month" });
    // Copy on the solo GTM keeps its own price; everything else that names {price} moves.
    const reached = input.assets.filter((a) => a.gtm === "main" && /\{price\}/.test(`${a.title}${a.body}`));
    expect(r.copy.map((c) => c.asset).sort()).toEqual(reached.map((a) => a.id).sort());
    expect(new Set(r.copy.map((c) => c.frame)).size).toBe(FRAMES.length);
  });

  it("runs one keystroke under 16ms median over 50 runs", () => {
    const input = boardOf30();
    const typed = "$24 a month";
    // Warm the JIT the way the first few keystrokes do.
    for (let i = 0; i < 10; i++) ripple(input, { value: "price", to: typed.slice(0, (i % typed.length) + 1) });
    const times: number[] = [];
    for (let i = 0; i < 50; i++) {
      const to = typed.slice(0, (i % typed.length) + 1);
      const t0 = performance.now();
      ripple(input, { value: "price", to });
      times.push(performance.now() - t0);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] as number;
    console.log(`ripple, 30 copy cards: median ${median(times).toFixed(2)}ms, p95 ${p95.toFixed(2)}ms, max ${(sorted.at(-1) as number).toFixed(2)}ms over 50 runs`);
    expect(median(times)).toBeLessThan(16);
  });
});
