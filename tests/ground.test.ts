// Which idea is called strongest, and where each lies: worked out from what's said, never kept.
import { describe, expect, it } from "vitest";
import type { Thing } from "../src/protocol/types.ts";
import { layOut, leadOf, plotsOf, targetIn, tried } from "../web/src/now/ground.ts";

const idea = (name: string, pages: [number, number], sums?: [number, number, number, number], away = false): Thing => ({
  at: `x/idea/${name}`, kind: "idea", name, says: name, version: "1",
  ...(away ? { state: { id: "away", label: "Put away", tone: "quiet" as const } } : {}),
  values: [{ id: "for", label: "", value: pages[0] }, { id: "against", label: "", value: pages[1] }, ...(sums ? (["people", "buy", "price", "cost"] as const).map((k, i) => ({ id: `sum-${k}`, label: "", value: sums[i] ?? 0 })) : [])],
});
const lead = (...ts: Thing[]) => ((l) => (l ? [l.plot.thing.name, l.label] : null))(leadOf(plotsOf(ts)));
const RICH: [number, number, number, number] = [100, 10, 100, 0];
const POOR: [number, number, number, number] = [100, 10, 10, 0];
const LOSS: [number, number, number, number] = [100, 10, 10, 500];

describe("the strongest idea", () => {
  it("is one pages back before a bigger guess, and the money settles the rest", () => {
    expect(lead(idea("guess", [0, 0], RICH), idea("backed", [1, 0], POOR))).toEqual(["backed", "Strongest so far"]);
    expect(lead(idea("a", [1, 0], POOR), idea("b", [2, 1], RICH))).toEqual(["b", "Strongest so far"]);
    expect(lead(idea("a", [0, 0], POOR), idea("b", [0, 0], RICH))).toEqual(["b", "Strongest on paper"]);
  });
  it("is never one that loses money or has more against it, unless there's nothing else, and then it says so", () => {
    expect(lead(idea("loses", [3, 0], LOSS), idea("guess", [0, 0], POOR))).toEqual(["guess", "Strongest on paper"]);
    expect(lead(idea("against", [1, 2], RICH), idea("guess", [0, 0], POOR))).toEqual(["guess", "Strongest on paper"]);
    expect(lead(idea("against", [1, 2], RICH), idea("loses", [0, 0], LOSS))).toEqual(["against", "Closest so far"]);
  });
  it("is nobody when nothing tells them apart, or there's nothing", () => {
    expect(lead(idea("a", [0, 0]), idea("b", [0, 0]))).toBeNull();
    expect(lead(idea("a", [0, 0], RICH), idea("b", [0, 0], RICH))).toBeNull();
    expect(lead()).toBeNull();
    expect(lead(idea("gone", [5, 0], RICH, true), idea("b", [0, 0]))).toEqual(["b", "The only idea so far"]);
  });
});

describe("the sheet", () => {
  it("puts more money higher, a loss below the shore, and pages left and right", () => {
    const s = layOut(plotsOf([idea("rich", [1, 0], RICH), idea("poor", [0, 0], POOR), idea("loss", [0, 1], LOSS), idea("none", [0, 0])]), 700, 600, 500, { big: 40, gap: 9 });
    const at = (n: string) => s.placed.find((p) => p.thing.name === n) ?? { x: NaN, y: NaN };
    expect(at("rich").y).toBeLessThan(at("poor").y);
    expect(at("poor").y).toBeLessThan(s.shore ?? 0);
    expect(at("loss").y).toBeGreaterThan(s.shore ?? Infinity);
    expect(at("none").y).toBeGreaterThan(s.shelf ?? Infinity);
    expect([at("loss").x < at("poor").x, at("poor").x < at("rich").x]).toEqual([true, true]);
    for (const p of s.placed) expect(p.x > 0 && p.x < 700 && p.y > 0 && p.y < 600).toBe(true);
  });
  it("moves only the plot whose guess is being tried", () => {
    const ps = plotsOf([idea("a", [0, 0], RICH), idea("b", [0, 0], POOR)]);
    const go = (qs: typeof ps) => layOut(qs, 700, 600, null, { big: 40, gap: 9 }).placed;
    const [was, now] = [go(ps), go(ps.map((p) => tried(p, p.n === 1 ? { buy: "5" } : undefined)))];
    expect(now[0]?.y).toBeGreaterThan(was[0]?.y ?? 0);
    expect([now[0]?.x, now[1]?.x, now[1]?.y]).toEqual([was[0]?.x, was[1]?.x, was[1]?.y]);
  });
  it("reads what's wanted a month only when the words say so", () => {
    expect([targetIn("Earn $500 a month"), targetIn("$2.5k/month"), targetIn("Earn $1,200 per month"), targetIn("Earn $2,000 this winter")]).toEqual([500, 2500, 1200, null]);
  });
});
