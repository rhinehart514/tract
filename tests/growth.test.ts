import { expect, test } from "vitest";
import { readFlow } from "../src/core/flow.ts";
import { between, chanceBetter, feeds, leakOf, raceOf } from "../src/core/growth.ts";

const way = (to: string, n: number, won: number) => ({ to, n, won });

test("the chance one way is better agrees with drawing it out by hand", () => {
  expect(chanceBetter(way("a", 0, 0), way("b", 0, 0))).toBeCloseTo(0.5, 6);
  // One try each, and only b's worked: P(b > a) for Beta(2,1) against Beta(1,2) is 5/6.
  expect(chanceBetter(way("a", 1, 0), way("b", 1, 1))).toBeCloseTo(5 / 6, 6);
  for (const [x, y] of [[way("a", 40, 3), way("b", 35, 9)], [way("a", 900, 80), way("b", 1000, 120)]] as const) expect(chanceBetter(x, y) + chanceBetter(y, x)).toBeCloseTo(1, 6);
});

test("nobody wins on luck: early, then close, then won", () => {
  expect(raceOf(way("a", 5, 0), way("b", 5, 5))).toEqual({ is: "early", more: 15 });
  expect(raceOf(way("a", 30, 1), way("b", 30, 2)).is).toBe("early");
  expect(raceOf(way("a", 40, 4), way("b", 40, 7))).toMatchObject({ is: "close", ahead: "b" });
  expect(raceOf(way("a", 100, 25), way("b", 100, 5))).toMatchObject({ is: "won", winner: "a" });
});

const F = readFlow('flowchart LR\n  s(["signal: Asked / asked"])\n  w[["agent: Writer / Reply / as they come / asks first"]]\n  g["goal: Talks, 10"]\n  q(["signal: Quote given / quote-given"])\n  s --> w\n  w --> g\n  g --> q');
const c = (been: number, on: number, ended: number) => ({ been, on, ended, here: been - on - ended });

test("a leak is said once enough people have been through, and never about who's still there", () => {
  expect(leakOf(F, { s: c(5, 5, 0), w: c(5, 1, 4) })).toEqual({ early: 5 });
  expect(leakOf(F, { s: c(60, 60, 0), w: c(60, 10, 30), g: c(10, 0, 10) })).toMatchObject({ leak: { box: "w", lost: 30, of: 40 } });
  expect(leakOf(F, { s: c(40, 40, 0), w: c(40, 30, 0) })).toBeNull();
  expect(leakOf(F, {})).toBeNull();
  expect(between(0, 20)[1]).toBeLessThan(0.17);
});

test("a loop that says something happened starts the ones waiting for it, in its own product", () => {
  const next = readFlow('flowchart LR\n  s(["signal: Quote / quote-given"])\n  n["note: Post it"]\n  s --> n');
  const at = (at: string, space: string, flow: typeof F) => ({ at, space, flow });
  expect(feeds([at("a/flow/1", "a", F), at("a/flow/2", "a", next), at("b/flow/3", "b", next)])).toEqual([{ from: "a/flow/1", to: "a/flow/2", sort: "quote-given" }]);
});
