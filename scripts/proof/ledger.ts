// The hard spending cap. Every paid session and judge call is held here before it starts and settled
// after, in a file that's only appended to, so a killed run picks up with what it spent. A hold that was
// never settled counts in full.

import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

// A session can pass its own --max-budget-usd by the turn it was in, so more than that is held.
export const OVERSHOOT = 1.25;
export class Capped extends Error {}
interface Line {
  t: "hold" | "done";
  id: string;
  usd: number;
  at: string;
}

export const ledger = (file: string, cap: number) => {
  if (!(cap > 0)) throw new Error("Give --cap: the most dollars this run may cost, all resumes together.");
  const lines = (): Line[] => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Line) : []);
  const spent = (): number => {
    const open = new Map<string, number>();
    let done = 0;
    for (const l of lines())
      if (l.t === "hold") open.set(l.id, l.usd);
      else {
        open.delete(l.id);
        done += l.usd;
      }
    return done + [...open.values()].reduce((a, b) => a + b, 0);
  };
  const add = (l: Omit<Line, "at">) => appendFileSync(file, `${JSON.stringify({ ...l, at: new Date().toISOString() })}\n`);
  let n = 0;
  return {
    spent,
    // Run `f` with up to `budget` dollars, or not at all. `f` says what it cost, or null when it can't.
    async within<T>(name: string, budget: number, f: () => Promise<{ usd: number | null; value: T }>): Promise<T> {
      const hold = budget * OVERSHOOT;
      const now = spent();
      if (now + hold > cap) throw new Capped(`Stopped at the cap: $${now.toFixed(2)} spent or held of $${cap}, and ${name} could cost $${hold.toFixed(2)}`);
      const id = `${name}#${process.pid}.${++n}`;
      add({ t: "hold", id, usd: hold });
      const got = await f();
      add({ t: "done", id, usd: got.usd ?? hold });
      return got.value;
    },
  };
};

// One harness on a run at a time: two would each think the whole cap was theirs.
export const lock = (file: string): (() => void) => {
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, "utf8"));
    let alive = true;
    try {
      process.kill(pid, 0);
    } catch {
      alive = false;
    }
    if (alive) throw new Error(`Another harness (pid ${pid}) is running this`);
    rmSync(file);
  }
  writeFileSync(file, String(process.pid), { flag: "wx" });
  return () => rmSync(file, { force: true });
};
