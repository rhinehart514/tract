// Traces: one row per tool call an agent makes over cofork mcp, read back as the path each run walked
// (src/core/traces.ts). The Strategy Canvas owns them beside agent_runs, the runs they belong to.
//
// Writing a step never slows or fails the tool call it describes: it starts after the call returns,
// nobody waits on it, and a store that refuses it is counted, not thrown. Only argument names are
// kept, never values. Steps older than 90 days go.

import type { TraceRun, TraceStep } from "../core/traces.ts";
import { json, num, str, type Value, type Sql } from "../shared/sql.ts";

export const KEEP_DAYS = 90;
// How often (in rows) old steps are cleared out.
const PRUNE_EVERY = 200;

export interface NewStep {
  run: string;
  // Which cofork mcp connection made the call: groups calls made outside any run.
  connection: string;
  thread: string;
  product: string;
  harness: string;
  tool: string;
  startedAt: string;
  ms: number;
  error: string | null;
  args: string[];
}

export interface Traces {
  // Starts writing the step and returns at once. Never throws.
  record(step: NewStep): void;
  // Waits for every write started so far (tests, and a process about to exit).
  flush(): Promise<void>;
  // Steps this process couldn't write.
  unsaved(): number;
  // Runs newest first, each with its steps in order. Calls outside any run are one group per connection.
  runs(o?: { product?: string; run?: string; limit?: number }): Promise<TraceRun[]>;
}

const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(", ");

export const createTraces = (db: Sql): Traces => {
  const pending = new Set<Promise<unknown>>();
  let failed = 0;

  const write = async (s: NewStep): Promise<void> => {
    // The branch is the run's, as begin_run named it.
    const made = await db.one(
      "insert into trace_steps (run, connection, thread, product, branch, harness, tool, started_at, ms, error, args) values (?, ?, ?, ?, coalesce((select branch from agent_runs where id = ?), ''), ?, ?, ?, ?, ?, ?) returning id",
      s.run,
      s.connection,
      s.thread,
      s.product,
      s.run,
      s.harness,
      s.tool,
      s.startedAt,
      Math.max(0, Math.round(s.ms)),
      s.error,
      JSON.stringify(s.args),
    );
    if (num(made?.id) % PRUNE_EVERY === 0) await db.run("delete from trace_steps where started_at < ?", new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
  };

  return {
    record(s) {
      let p: Promise<unknown>;
      try {
        p = write(s).catch(() => {
          failed += 1;
        });
      } catch {
        failed += 1;
        return;
      }
      pending.add(p);
      p.finally(() => pending.delete(p)).catch(() => undefined);
    },
    async flush() {
      await Promise.all([...pending]);
    },
    unsaved: () => failed,
    async runs(o = {}) {
      const key = "case when run = '' then '~' || connection else run end";
      const where: string[] = [];
      const params: Value[] = [];
      if (o.product) {
        where.push("product = ?");
        params.push(o.product);
      }
      if (o.run) {
        where.push("run = ?");
        params.push(o.run);
      }
      const keys = (await db.all(`select ${key} k, max(id) m from trace_steps ${where.length ? `where ${where.join(" and ")}` : ""} group by k order by m desc limit ?`, ...params, o.limit ?? 20)).map((r) => str(r.k));
      if (!keys.length) return [];
      const rows = await db.all(`select *, ${key} k from trace_steps where ${key} in (${placeholders(keys.length)}) order by id`, ...keys);
      const ids = keys.filter((k) => !k.startsWith("~"));
      const meta = new Map((ids.length ? await db.all(`select id, product, agent, prompt, thread, branch from agent_runs where id in (${placeholders(ids.length)})`, ...ids) : []).map((r) => [str(r.id), r]));
      const out = new Map<string, TraceRun>(keys.map((k) => [k, { run: "", product: "", job: "", harness: "", thread: "", branch: "", startedAt: "", lastAt: "", ms: 0, steps: [] }]));
      for (const r of rows) {
        const t = out.get(str(r.k));
        if (!t) continue;
        const step: TraceStep = { tool: str(r.tool), at: str(r.started_at), ms: num(r.ms), error: r.error == null ? null : str(r.error), args: json<string[]>(r.args, []) };
        if (!t.steps.length) {
          const m = meta.get(str(r.run));
          Object.assign(t, {
            run: str(r.run),
            product: str(m?.product) || str(r.product),
            job: str(m?.prompt),
            harness: str(m?.agent) || str(r.harness),
            thread: str(m?.thread) || str(r.thread),
            branch: str(m?.branch) || str(r.branch),
            startedAt: step.at,
          });
        }
        if (!t.product && r.product) t.product = str(r.product);
        t.steps.push(step);
        t.ms += step.ms;
        t.lastAt = new Date(Date.parse(step.at) + step.ms).toISOString();
      }
      return keys.map((k) => out.get(k)).filter((t): t is TraceRun => Boolean(t?.steps.length));
    },
  };
};
