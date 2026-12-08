// Tidy with a race on the board (docs/adr/0023, core/layout.ts and core/race.ts): the race frame and its
// arms come through Tidy intact. Arms stay side by side, the race frame still wraps every arm, no card
// that wasn't in the race lands inside it, and pinned cards don't move.
import { describe, expect, it } from "vitest";
import { sizeOf, type Arm, type Point } from "../src/core/cards.ts";
import { tidy } from "../src/core/layout.ts";
import { forkPlan, hullOf } from "../src/core/race.ts";
import type { ArchNode, Architecture, BoardFrame } from "../src/core/types.ts";

type Box = { x: number; y: number; w: number; h: number };
const boxOf = (n: ArchNode, at: Point): Box => ({ x: at[0], y: at[1], w: sizeOf(n)[0], h: sizeOf(n)[1] });
const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const frameBox = (f: BoardFrame): Box => ({ x: f.at[0], y: f.at[1], w: f.size[0], h: f.size[1] });
const wraps = (f: BoardFrame, b: Box): boolean => b.x >= f.at[0] && b.y >= f.at[1] && b.x + b.w <= f.at[0] + f.size[0] && b.y + b.h <= f.at[1] + f.size[1];

const copy = (id: string, at: Point, frame: ArchNode["frame"] = "x-post"): ArchNode => ({ id, kind: "copy", label: "", copy: id, frame, at });
const fact = (id: string, at: Point): ArchNode => ({ id, kind: "fact", label: "", claim: id, at });
const named = (id: string, at: Point): ArchNode => ({ id, kind: "named", label: "", value: "price", at });
const note = (id: string, on: string, at: Point): ArchNode => ({ id, kind: "note", label: "Why this?", on, at });

// A section with a hero and a post raced A / B / C, plus the section's own cards, a pinned card, a
// comment on an arm's card and a loose card outside every frame.
const raced = (): { board: Architecture; race: string } => {
  const section: BoardFrame = { id: "launch", label: "Launch", at: [0, 0], size: [2600, 1400] };
  const start: Architecture = {
    nodes: [copy("hero", [40, 60], "hero-desktop"), copy("post", [40, 460]), fact("setup", [1800, 80]), named("price", [1800, 400]), fact("pinned-fact", [900, 1000]), fact("roam", [4000, 300])],
    frames: [section],
  };
  const plan = forkPlan(start, { cards: ["hero", "post"] }, { arms: 2, name: "Hero", assets: ["hero", "post"] });
  const nodes = [...plan.board.nodes, note("why-b", "hero-b", [700, 40])];
  // Messy, the way a board gets between Tidies: the section's cards dropped over the race.
  const messy = nodes.map((n) => (n.id === "setup" ? { ...n, at: [700, 200] as Point } : n.id === "price" ? { ...n, at: [1300, 520] as Point } : n.id === "pinned-fact" ? { ...n, pinned: true as const } : n));
  return { board: { ...plan.board, nodes: messy }, race: plan.race };
};

const afterTidy = (board: Architecture, pinned: Set<string>) => {
  const t = tidy(board, pinned);
  const at = (n: ArchNode): Point => t.at[n.id] ?? (n.at as Point);
  return { t, nodes: board.nodes.map((n) => ({ ...n, at: at(n) })) };
};

describe("Tidy with an active race", () => {
  const { board, race } = raced();
  const pinned = new Set(board.nodes.filter((n) => n.pinned).map((n) => n.id));

  it("starts from a real race: three arms side by side in one frame", () => {
    const arms = new Set(board.nodes.flatMap((n) => (n.race ? [n.race.arm] : [])));
    expect([...arms].sort()).toEqual(["A", "B", "C"]);
    expect(board.frames?.some((f) => f.id === race)).toBe(true);
  });

  it("keeps the arms side by side, each arm's cards in the same shape", () => {
    const { nodes } = afterTidy(board, pinned);
    const armCards = (arm: Arm) => nodes.filter((n) => n.race?.race === race && n.race.arm === arm);
    const hulls = (["A", "B", "C"] as const).map((a) => hullOf(armCards(a)));
    for (let i = 1; i < hulls.length; i++) {
      const [px, py, pw, ph] = hulls[i - 1] as [number, number, number, number];
      const [x, y, , h] = hulls[i] as [number, number, number, number];
      // Left to right, A / B / C, and level: their rows overlap.
      expect(x).toBeGreaterThanOrEqual(px + pw);
      expect(y < py + ph && py < y + h).toBe(true);
    }
    // Inside each arm, the cards keep where they sit relative to each other (hero above post).
    for (const a of ["A", "B", "C"] as const) {
      const [hero, post] = armCards(a).filter((n) => n.kind === "copy").sort((p, q) => p.at[1] - q.at[1]);
      expect(hero?.copy?.startsWith("hero")).toBe(true);
      expect(post?.copy?.startsWith("post")).toBe(true);
      expect((post?.at[1] ?? 0) - (hero?.at[1] ?? 0)).toBe(400);
      expect(post?.at[0]).toBe(hero?.at[0]);
    }
  });

  it("leaves the race frame wrapping every arm's card", () => {
    const { t, nodes } = afterTidy(board, pinned);
    const f = t.frames.find((x) => x.id === race) as BoardFrame;
    for (const n of nodes.filter((x) => x.race?.race === race)) expect(wraps(f, boxOf(n, n.at))).toBe(true);
  });

  it("lands no card inside the race that wasn't in it, and no two cards on each other", () => {
    const { t, nodes } = afterTidy(board, pinned);
    const f = frameBox(t.frames.find((x) => x.id === race) as BoardFrame);
    const inRace = (n: ArchNode) => Boolean(n.race) || (n.kind === "note" && nodes.find((x) => x.id === n.on)?.race !== undefined);
    for (const n of nodes.filter((x) => !inRace(x))) expect(overlap(boxOf(n, n.at), f), `${n.id} landed in the race`).toBe(false);
    for (const a of nodes) for (const b of nodes) if (a.id < b.id) expect(overlap(boxOf(a, a.at), boxOf(b, b.at)), `${a.id} on ${b.id}`).toBe(false);
  });

  it("moves no pinned card", () => {
    const { t } = afterTidy(board, pinned);
    for (const id of pinned) expect(t.at[id]).toBeUndefined();
  });

  it("keeps the section's own cards inside the section", () => {
    const { t, nodes } = afterTidy(board, pinned);
    const section = t.frames.find((x) => x.id === "launch") as BoardFrame;
    for (const id of ["setup", "price"]) {
      const n = nodes.find((x) => x.id === id) as ArchNode & { at: Point };
      expect(wraps(section, boxOf(n, n.at)), id).toBe(true);
    }
  });

  it("is stable: a second Tidy moves nothing", () => {
    const once = afterTidy(board, pinned);
    const again = tidy({ ...board, nodes: once.nodes, frames: once.t.frames }, pinned);
    for (const n of once.nodes) if (again.at[n.id]) expect(again.at[n.id], n.id).toEqual(n.at);
  });
});
