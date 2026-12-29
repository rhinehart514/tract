import { expect, test } from "vitest";
import { setOff } from "../src/core/flow.ts";
import { createFlowStore, TRACTS } from "../src/env/flowstore.ts";
import { memoryStore } from "../src/shared/store.ts";

const one = { space: "a", flow: "f", signal: "event-1", sort: "asked", name: "Asked", turn: 7, walker: setOff("s", { says: "hi" }, 0, 5) };

test("a signal goes through a flow once, and each step is taken once", async () => {
  const s = createFlowStore(await memoryStore());
  const i = await s.start(one);
  if (!i) throw new Error("not started");
  expect(await s.start(one)).toBeNull();
  const next = { state: "agent" as const, why: "", walker: { ...i.walker, at: "w" }, due: "2027-01-01T00:00:00.000Z" };
  const moved = await s.save(i, next, { to: "w", why: "Next", by: "Cofork" });
  expect(moved?.due).toBe("2027-01-01T00:00:00.000Z");
  // Whoever read it before that step is too late.
  expect(await s.save(i, next, { to: "w", why: "Next", by: "Cofork" })).toBeNull();
  expect((await s.moves([i.id])).map((m) => [m.from, m.to])).toEqual([["s", "w"]]);
  expect(await s.startedToday("a", "f")).toBe(1);
  expect((await s.items("a", { live: true })).length).toBe(1);
});

test("one agent has a wake at a time, and an hour that's up frees it", async () => {
  const s = createFlowStore(await memoryStore());
  const w = await s.wake({ item: 1, step: 1, space: "a", flow: "f", turn: 7, box: "w", ask: { job: "Write" } });
  if (!w) throw new Error("no wake");
  expect(await s.wake({ ...w })).toBeNull();
  expect(await s.take(w.id, { key: "1", by: "One", ms: -1 })).toBe(true);
  expect(await s.take(w.id, { key: TRACTS, by: "Cofork", ms: 60_000, held: 1 })).toBe(true);
  expect(await s.take(w.id, { key: "1", by: "One", ms: 60_000 })).toBe(false);
  expect(await s.money("a", 7)).toEqual({ spent: 0, held: 1 });
  expect(await s.handBack(w.id, "1", { says: "Mine" })).toBe(false);
  expect(await s.handBack(w.id, TRACTS, { says: "Done", words: "Hello" })).toBe(true);
  expect(await s.money("a", 7)).toEqual({ spent: 1, held: 0 });
  expect((await s.oneWake(w.id))?.back?.words).toBe("Hello");
  expect((await s.wakes("a", { state: ["back"], items: [1] })).length).toBe(1);
});
