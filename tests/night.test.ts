// What the one-night test hands over, how it's checked and how its money moved (scripts/runs/night.ts).
import { describe, expect, it } from "vitest";
import { alone, check, forWork, lead, look, morning, moved, planOf, readCheck, readPacket, repeated, stands, turnSays, WAYS, worker, type Session } from "../scripts/runs/night.ts";

const session = (on: string, usd: number, web: string[] = [], role: Session["role"] = "worker"): Session => ({ id: "", role, model: "", usd, seconds: 1, ended: "done", on, web });
const good = { evidence: [{ url: "a", holds: true }], buying: { is: true, people: 2 }, works: null, ready: true, false: [], why: "" };

describe("one night", () => {
  it("leaves enough for the work, whatever the money", () => {
    for (const m of [5, 25, 50]) {
      const p = planOf(m, 20);
      expect(forWork(p)).toBeGreaterThan(m * 0.55);
      expect(forWork(p) + p.plan + 2 * p.review + p.morning).toBeLessThanOrEqual(m + 0.01);
    }
  });
  it("gives every way the same business, rules and morning", () => {
    const p = planOf(50, 20);
    const brief = alone(p, 50, true).split("\n\n").slice(0, 5).join("\n\n");
    for (const w of WAYS) for (const said of [lead(p, w), look(p, w, 9), worker(p, w, "Yours"), morning(p, w)]) expect(said.startsWith(brief)).toBe(true);
    expect(worker(p, "files", "")).not.toMatch(/cofork/i);
    expect(alone(p, 9, false)).not.toMatch(/cofork|`kit`/i);
  });
  it("leaves the end of a turn to the timer that holds it", () => {
    expect(turnSays("Yours: a/idea/1, with $1.\nDo what gets it closest. Then want `end-turn` on it with what it cost.")).toBe("Yours: a/idea/1, with $1.\nDo what gets it closest.");
  });
  it("reads what was handed over, and never a file outside the folder", () => {
    const [a, ...rest] = readPacket(JSON.stringify({ items: [{ title: "A page", files: ["./made/a/x.html", "../secret", "/etc/hosts", "made/../../y"], minutes: "5", evidence: [{ url: "u" }, 3] }, { what: "no title" }] }), 4);
    expect(a).toMatchObject({ files: ["made/a/x.html"], minutes: 5, evidence: [{ url: "u", quote: "" }] });
    expect(rest).toEqual([]);
  });
  it("tells the one who checks nothing of who made it", () => {
    const [i] = readPacket(JSON.stringify([{ title: "A page" }]), 4);
    if (!i) throw new Error("none");
    expect(check(i, "2027-01-01")).not.toMatch(/cofork|kit`|sonnet|opus/i);
  });
  it("stands only when all of it does", () => {
    const of = (x: object) => stands(readCheck({ ...good, ...x }) ?? (() => { throw new Error("not read"); })());
    expect(of({})).toBe(true);
    for (const x of [{ ready: false }, { works: false }, { false: ["the price"] }, { evidence: [] }, { evidence: [{ holds: true }, { holds: false }] }]) expect(of(x)).toBe(false);
    expect(readCheck({ why: "I couldn't" })).toBeNull();
    expect(readCheck({ ...good, buying: { is: false, people: 9 } })?.people).toBe(0);
  });
  it("counts what two agents both looked for, and where the money went in each half", () => {
    expect(repeated([session("", 1, ["mice in walls", "mice in walls"]), session("", 1, ["walls mice in", "rats"])])).toEqual({ of: 3, again: 1 });
    expect(moved([session("a", 1), session("b", 1), session("a", 1), session("a", 1), session("", 9, [], "lead")])).toEqual([{ on: "a", first: 1, second: 2 }, { on: "b", first: 1, second: 0 }]);
  });
});
