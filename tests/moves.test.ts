// A card's moves (src/core/moves.ts): Claude works them out with write_brief, the person does one
// (it leaves the card and becomes a request) or sets it aside (said in the feed, with why).

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { movesDue, MOVES_PER_PASS, MOVES_STALE_MS, WORK_OUT } from "../src/core/moves.ts";
import type { Brief } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const STRELVA = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
const tools = (g: Gtm) => (buildServer(g) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;

let gtm: Gtm;
let card = "";
beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  const dir = mkdtempSync(join(tmpdir(), "moves-"));
  cpSync(STRELVA, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", "product: alpha"));
  await gtm.truth.register(dir);
  card = (await gtm.truth.architecture("alpha")).nodes.find((n) => n.kind !== "note")?.id ?? "";
});
afterEach(async () => {
  await gtm.close();
});

const brief = async () => (await gtm.board.briefs("alpha"))[card];

describe("a card's moves", () => {
  it("write_brief keeps up to three, best first, and the first is the next step", async () => {
    await tools(gtm).write_brief?.handler({
      product: "alpha",
      node_id: card,
      text: "",
      moves: [{ text: "Fix the 4 biggest failing sources", why: "They feed about 2,100 of the jobs." }, { text: "Label listings with no pay" }],
      agent: "claude",
    });
    expect(await brief()).toMatchObject({ next: "Fix the 4 biggest failing sources", moves: [{ text: "Fix the 4 biggest failing sources", why: "They feed about 2,100 of the jobs." }, { text: "Label listings with no pay" }] });
    // A read alone leaves the moves where they are.
    await tools(gtm).write_brief?.handler({ product: "alpha", node_id: card, text: "It matters.", agent: "claude" });
    expect((await brief())?.moves).toHaveLength(2);
    // An empty list says Claude looked and found nothing: kept, so the daily pass doesn't ask again.
    await tools(gtm).write_brief?.handler({ product: "alpha", node_id: card, moves: [], agent: "claude" });
    expect(await brief()).toMatchObject({ moves: [] });
    expect((await brief())?.next).toBeUndefined();
  });

  it("doing one takes it off the card and files the request that does it", async () => {
    await gtm.board.brief("alpha", card, "", "claude", undefined, [{ text: "Fix the sources" }, { text: "Label no-pay rows" }]);
    const r = await gtm.doMove("alpha", card, 0);
    expect(r).toMatchObject({ asked: "Fix the sources", selection: [card], status: "open" });
    expect(r.instruction).toContain("write_brief");
    expect(await brief()).toMatchObject({ next: "Label no-pay rows", moves: [{ text: "Label no-pay rows" }] });
    await expect(gtm.doMove("alpha", card, 5)).rejects.toThrow("isn't on the card");
  });

  it("setting one aside says why in the feed, for the next time Claude looks", async () => {
    await gtm.board.brief("alpha", card, "", "claude", undefined, [{ text: "Post in r/jobs" }]);
    await gtm.dropMove("alpha", card, 0, "we don't post on Reddit");
    expect((await brief())?.moves).toEqual([]);
    expect((await gtm.activity.list("alpha")).some((a) => a.said === "Set aside “Post in r/jobs”: we don't post on Reddit" && a.cards.includes(card))).toBe(true);
  });

  it("a brief from before moves shows its next step as its one move", async () => {
    await gtm.board.brief("alpha", card, "", "claude", "Ask three owners who pays.");
    expect((await brief())?.moves).toEqual([{ text: "Ask three owners who pays." }]);
    expect((await gtm.doMove("alpha", card, 0)).asked).toBe("Ask three owners who pays.");
  });

  it("working out moves reuses a request already going for the same cards", async () => {
    const a = await gtm.movesRequest("alpha", [card]);
    expect(a.instruction.startsWith(WORK_OUT)).toBe(true);
    expect((await gtm.movesRequest("alpha", [card])).id).toBe(a.id);
  });
});

describe("which cards a daily pass works out", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const b = (at: string, moves?: Brief["moves"]): Brief => ({ nodeId: "", text: "", agent: "claude", at, ...(moves ? { moves } : {}) });
  const nodes = [
    { id: "a", label: "A", kind: "surface" as const },
    { id: "b", label: "B", kind: "surface" as const },
    { id: "c", label: "C", kind: "surface" as const },
    { id: "n", label: "N", kind: "note" as const },
  ];

  it("takes cards never worked out first, then week-old ones, never notes", () => {
    const due = movesDue(nodes, { a: b(new Date(now - MOVES_STALE_MS).toISOString(), [{ text: "x" }]), b: b(new Date(now - 1000).toISOString(), []) }, now);
    expect(due.map((c) => c.id)).toEqual(["c", "a"]);
  });

  it("takes a few at a time", () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, label: `X${i}`, kind: "surface" as const }));
    expect(movesDue(many, {}, now)).toHaveLength(MOVES_PER_PASS);
  });
});
