// Results come back on their own while Tract runs: for each product with a granted tool, the local
// server pulls what came back by ref (src/canvas/results.ts): every five minutes for the first hour after
// any of its copy went live, every hour for the first 48 hours, then once a day (core/live.ts readDue). On
// startup it pulls any product that's due, a few products at a time, then checks every five minutes. Nothing runs when no tool is granted, once the portfolio's daily budget for agent work
// is spent (src/canvas/budget.ts). While Tract is closed, `tract digest` (a LaunchAgent, each
// morning) runs the same passes once (runJobsOnce).
//
// Two processes can run a pass at once (the app's server and the digest): a lease in the store
// (takeLease) holds each product's job for one of them, and every guard reads the store, so a job
// never runs twice or spends twice. A job that fails, or waits on the day's budget, says so once a
// day in the product's activity feed (noteJob), so the app shows it.
//
// Every pull, scheduled or asked for, goes through pullNow, which holds a product to its daily
// spend ceiling (PULL_CEILING_USD over the last 24 hours, read from the recorded pulls) and caps
// the run at what's left of it. A pull refused at the ceiling is recorded too, so it shows.

import { localDay } from "../core/dates.ts";
import type { Gtm } from "../app.ts";
import { cadenceOf, FIRST_HOUR_EVERY_MS, readDue } from "../core/live.ts";
import { PULL_CEILING_USD, spentInDay } from "../core/outcomes.ts";
import { SMALLEST_RUN_USD } from "./budget.ts";
import { pullResults, type PullResult } from "./results.ts";
import { BUDGETS_USD, type AgentRunner } from "./runner.ts";

export const DAY_MS = 86_400_000;

// ---- Two processes, one job ----

// Long enough for the slowest run (a list fill is capped at six minutes), short enough that a
// process that died holding it doesn't stall the job past the next pass.
export const LEASE_MS = 15 * 60_000;
const leaseKey = (job: string) => `lease:${job}`;

// Takes the product's lease on a job until now + ms, unless another process holds one that hasn't
// run out. One statement, so two processes asking at once can't both get it.
export const takeLease = async (gtm: Gtm, product: string, job: string, now = Date.now(), ms = LEASE_MS): Promise<boolean> =>
  Boolean(
    await gtm.store.one(
      "insert into product_settings (product, key, value) values (?, ?, ?) on conflict (product, key) do update set value = excluded.value where product_settings.value < ? returning value",
      product,
      leaseKey(job),
      new Date(now + ms).toISOString(),
      new Date(now).toISOString(),
    ),
  );
export const dropLease = async (gtm: Gtm, product: string, job: string): Promise<void> => {
  await gtm.store.run("delete from product_settings where product = ? and key = ?", product, leaseKey(job));
};
const leased = async <T>(gtm: Gtm, product: string, job: string, now: number, f: () => Promise<T>): Promise<T | null> => {
  if (!(await takeLease(gtm, product, job, now))) return null;
  try {
    return await f();
  } finally {
    await dropLease(gtm, product, job).catch(() => undefined);
  }
};

const said = (e: unknown): string => (e instanceof Error ? e.message : String(e)).split("\n")[0]?.slice(0, 200) ?? "";

// One plain line in the product's activity feed, at most once a day for the same thing: a job that
// failed, or waits until tomorrow's budget. The app's Activity tab shows it.
export const noteJob = async (gtm: Gtm, product: string, key: string, line: string, now = Date.now()): Promise<boolean> => {
  const k = `note:${key}`;
  const stamp = `${localDay(now)}|${line}`;
  if ((await gtm.activity.setting(product, k)) === stamp) return false;
  await gtm.activity.setSetting(product, k, stamp);
  await gtm.activity.record(product, { who: "Tract", kind: key.startsWith("results") ? "number" : "advice", said: line });
  return true;
};
// The schedule wakes every five minutes; most passes find nothing due and cost nothing.
export const TICK_MS = FIRST_HOUR_EVERY_MS;
// One read in the first hour spends at most this, so a dozen of them stay well inside the day's ceiling.
export const FIRST_HOUR_RUN_USD = 0.02;

// Due when nothing was ever tried, or the last try (worked or not) is a day old; an hour old in the
// first 48 hours after something went live (`lastLive`, ms); five minutes old in its first hour, until
// those reads have spent half the day's ceiling (`slow`).
export const pullDue = (lastAt: string | null, now: number, lastLive: number | null = null, slow = false): boolean => readDue(lastAt, now, lastLive, slow);

// What's left of the day's ceiling for one product, after the pulls of the last 24 hours.
export const budgetLeft = async (gtm: Gtm, product: string, now: number, ceiling = PULL_CEILING_USD): Promise<number> => Math.max(0, Math.round((ceiling - spentInDay(await gtm.outcomes.pulls(product), now)) * 10_000) / 10_000);

// One pull at a time per product: a click while the schedule is pulling waits for the same pull.
const inFlight = new Map<string, Promise<PullResult>>();

export const pullNow = (gtm: Gtm, runner: AgentRunner | null, product: string, now = Date.now(), ceiling = PULL_CEILING_USD, o: { fast?: boolean } = {}): Promise<PullResult> => {
  const running = inFlight.get(product);
  if (running) return running;
  const p = (async (): Promise<PullResult> => {
    const left = await budgetLeft(gtm, product, now, ceiling);
    const today = localDay(now);
    if (left < SMALLEST_RUN_USD) {
      const r = { ok: false, recorded: 0, note: `Today's $${ceiling.toFixed(2)} for pulling ${product}'s results is spent. It pulls again once a day has passed.`, missing: [], costUsd: null, calls: [] };
      return { ...r, since: today, pull: await gtm.outcomes.pulled(product, { recorded: 0, note: r.note, missing: [], costUsd: null, ok: false }) };
    }
    // In the first two days after something went live, today's counts so far are read too; in the first
    // hour each read is kept small, since a dozen of them run.
    const cadence = cadenceOf(await gtm.live.newest(product).catch(() => null), now);
    const fast = o.fast ?? cadence !== "day";
    return pullResults(gtm, runner, product, today, { budgetUsd: Math.min(left, BUDGETS_USD.results, cadence === "minutes" ? FIRST_HOUR_RUN_USD : Infinity), fast });
  })();
  inFlight.set(product, p);
  return p.finally(() => inFlight.delete(product));
};

export interface Tick {
  product: string;
  // pulled, or why it didn't: never pulled within a day, no tool granted, the portfolio's day spent.
  did: "pulled" | "not_due" | "nothing_granted" | "over_budget";
  result?: PullResult;
}

// How many products pull at once: enough that a hundred products take minutes, not an hour, and
// few enough that the machine and the tools' rate limits don't notice.
export const PULL_CONCURRENCY = 4;

// One pass over every product: pull the ones that are due and have a granted tool, a few at a time,
// until the portfolio's daily budget for agent work is spent.
export const tickOnce = async (gtm: Gtm, runner: AgentRunner, now = Date.now(), concurrency = PULL_CONCURRENCY): Promise<Tick[]> => {
  const products = await gtm.truth.list();
  const out: (Tick | null)[] = products.map(() => null);
  let next = 0;
  const one = async (id: string): Promise<Tick | null> => {
    try {
      const lastLive = await gtm.live.newest(id).catch(() => null);
      // The first hour's reads slow to hourly once they've spent half the product's day.
      const slow = cadenceOf(lastLive, now) === "minutes" && (await budgetLeft(gtm, id, now)) < PULL_CEILING_USD / 2;
      if (!pullDue((await gtm.outcomes.pulls(id, 1))[0]?.at ?? null, now, lastLive, slow)) return { product: id, did: "not_due" };
      // Asked only once due, so an hourly check never wakes the connector list for nothing.
      const open = await gtm.connectors.granted(id, await gtm.truth.repoOf(id));
      if (!open.length) return { product: id, did: "nothing_granted" };
      if ((await gtm.budget.today(now)).left < SMALLEST_RUN_USD) {
        await noteJob(gtm, id, "results", "Today's budget for agent work is spent, so pulling results waits until tomorrow.", now);
        return { product: id, did: "over_budget" };
      }
      // Another process (the server, or the morning digest) is pulling it now.
      const result = await leased(gtm, id, "results", now, () => pullNow(gtm, runner, id, now, PULL_CEILING_USD, { fast: cadenceOf(lastLive, now) !== "day" }));
      if (!result) return { product: id, did: "not_due" };
      if (!result.ok) await noteJob(gtm, id, "results", `Pulling results didn't work: ${result.note}`, now);
      return { product: id, did: "pulled", result };
    } catch (e) {
      // A product whose repo moved or whose tools won't list is skipped; the next hour tries again.
      await noteJob(gtm, id, "results", `Couldn't pull results: ${said(e)}`, now).catch(() => undefined);
      return null;
    }
  };
  const worker = async () => {
    while (next < products.length) {
      const i = next++;
      const p = products[i];
      if (p) out[i] = await one(p.id);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return out.filter((t): t is Tick => t !== null);
};

export interface ResultsSchedule {
  // The pass running now (the first one starts at once), for tests and shutdown.
  ready: Promise<Tick[]>;
  stop(): void;
}

// Starts the pulls: a pass now (catching up on anything a day old), then one every five minutes.
export const startResultsSchedule = (gtm: Gtm, runner: AgentRunner, o: { every?: number; now?: () => number; onTick?: (t: Tick[]) => void } = {}): ResultsSchedule => {
  const now = o.now ?? Date.now;
  let busy: Promise<Tick[]> = Promise.resolve([]);
  let stopped = false;
  const pass = () => {
    busy = busy
      .then(() => (stopped ? [] : tickOnce(gtm, runner, now())))
      // The store was out of reach for this pass: the next hour tries again.
      .catch((): Tick[] => [])
      .then((t) => {
        o.onTick?.(t);
        return t;
      });
    return busy;
  };
  const ready = pass();
  const timer = setInterval(() => {
    pass().catch(() => undefined);
  }, o.every ?? TICK_MS);
  timer.unref();
  return {
    ready,
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
};

// ---- The code, while Tract runs ----

// Every ten minutes (and once at startup): pull requests Claude prepared are read back from gh, so a
// merge marks its change done; whether the product can count is checked again when its code moved or a
// day passed; and facts only docs back are re-proved against the code when it moved
// (src/canvas/proving.ts decides whether a look is due, so most passes cost nothing).
export const CODE_TICK_MS = 10 * 60 * 1000;

export interface CodeTick {
  product: string;
  merged: string[];
  proved: import("./proving.ts").ProveResult | null;
}

export const codeTickOnce = async (gtm: Gtm, runner: AgentRunner | null, now = Date.now()): Promise<CodeTick[]> => {
  const out: CodeTick[] = [];
  for (const { id } of await gtm.truth.list()) {
    const tick: CodeTick = { product: id, merged: [], proved: null };
    try {
      const done = await leased(gtm, id, "code", now, async () => {
        tick.merged = (await gtm.changes.refresh(id)).filter((c) => c.status === "merged").map((c) => c.title);
        tick.proved = await gtm.proveFacts(id, runner, { now });
        // Can it count? Again when the code moved or a day passed (src/canvas/count.ts); never fails the pass.
        await gtm.count.run(id, { due: true, now }).catch(() => null);
        return true;
      });
      // Another process has this product's code in hand: its pass covers it.
      if (!done) continue;
      if (tick.proved?.error) await noteJob(gtm, id, "prove", `Looking for proof of the facts in the code didn't work: ${tick.proved.error}`, now);
    } catch (e) {
      // A product whose repo moved or whose file won't read is skipped; the next pass tries again.
      await noteJob(gtm, id, "code", `Couldn't check the code: ${said(e)}`, now).catch(() => undefined);
    }
    out.push(tick);
  }
  return out;
};

export const startCodeSchedule = (gtm: Gtm, runner: AgentRunner | null, o: { every?: number; onTick?: (t: CodeTick[]) => void } = {}): { ready: Promise<CodeTick[]>; stop(): void } => {
  let busy: Promise<CodeTick[]> = Promise.resolve([]);
  let stopped = false;
  const pass = () => {
    busy = busy
      .then(() => (stopped ? [] : codeTickOnce(gtm, runner)))
      .catch((): CodeTick[] => [])
      .then((t) => {
        o.onTick?.(t);
        return t;
      });
    return busy;
  };
  const ready = pass();
  const timer = setInterval(() => {
    pass().catch(() => undefined);
  }, o.every ?? CODE_TICK_MS);
  timer.unref();
  return {
    ready,
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
};

// ---- Once, while Tract is closed ----

// Every job the server runs on its ticks, one pass each, for `tract digest`: results pulled, the code
// read (merges noticed, facts re-proved). The same guards hold (once a day,
// the day's budget, the leases), so a digest and a running server never double up.
export interface JobsReport {
  results: Tick[];
  code: CodeTick[];
}
export const runJobsOnce = async (gtm: Gtm, runner: AgentRunner | null, now = Date.now()): Promise<JobsReport> => ({
  results: runner ? await tickOnce(gtm, runner, now) : [],
  code: await codeTickOnce(gtm, runner, now),
});
