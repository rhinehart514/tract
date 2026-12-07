// Results come back on their own while Tract runs: once a day, for each product with a granted
// tool, the local server pulls what came back by ref (src/canvas/results.ts). On startup it
// pulls any product whose last pull is more than a day old, a few products at a time, then checks
// every hour. Nothing runs when no tool is granted, once the portfolio's daily budget for agent work
// is spent (src/canvas/budget.ts), or while Tract is closed: there is no launchd job yet.
//
// Every pull, scheduled or asked for, goes through pullNow, which holds a product to its daily
// spend ceiling (PULL_CEILING_USD over the last 24 hours, read from the recorded pulls) and caps
// the run at what's left of it. A pull refused at the ceiling is recorded too, so it shows.

import { localDay } from "../core/dates.ts";
import { jobDue } from "../core/lists.ts";
import type { Gtm } from "../app.ts";
import { atMs, PULL_CEILING_USD, spentInDay } from "../core/outcomes.ts";
import { SMALLEST_RUN_USD } from "./budget.ts";
import { pullResults, type PullResult } from "./results.ts";
import { BUDGETS_USD, type AgentRunner } from "./runner.ts";

export const DAY_MS = 86_400_000;
export const TICK_MS = 60 * 60 * 1000;

// Due when nothing was ever tried, or the last try (worked or not) is a day old.
export const pullDue = (lastAt: string | null, now: number): boolean => !lastAt || now - atMs(lastAt) >= DAY_MS;

// What's left of the day's ceiling for one product, after the pulls of the last 24 hours.
export const budgetLeft = async (gtm: Gtm, product: string, now: number, ceiling = PULL_CEILING_USD): Promise<number> => Math.max(0, Math.round((ceiling - spentInDay(await gtm.outcomes.pulls(product), now)) * 10_000) / 10_000);

// One pull at a time per product: a click while the schedule is pulling waits for the same pull.
const inFlight = new Map<string, Promise<PullResult>>();

export const pullNow = (gtm: Gtm, runner: AgentRunner | null, product: string, now = Date.now(), ceiling = PULL_CEILING_USD): Promise<PullResult> => {
  const running = inFlight.get(product);
  if (running) return running;
  const p = (async (): Promise<PullResult> => {
    const left = await budgetLeft(gtm, product, now, ceiling);
    const today = localDay(now);
    if (left < SMALLEST_RUN_USD) {
      const r = { ok: false, recorded: 0, note: `Today's $${ceiling.toFixed(2)} for pulling ${product}'s results is spent. It pulls again once a day has passed.`, missing: [], costUsd: null, calls: [] };
      return { ...r, since: today, pull: await gtm.outcomes.pulled(product, { recorded: 0, note: r.note, missing: [], costUsd: null, ok: false }) };
    }
    return pullResults(gtm, runner, product, today, { budgetUsd: Math.min(left, BUDGETS_USD.results) });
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
      if (!pullDue((await gtm.outcomes.pulls(id, 1))[0]?.at ?? null, now)) return { product: id, did: "not_due" };
      // Asked only once due, so an hourly check never wakes the connector list for nothing.
      const open = await gtm.connectors.granted(id, await gtm.truth.repoOf(id));
      if (!open.length) return { product: id, did: "nothing_granted" };
      if ((await gtm.budget.today(now)).left < SMALLEST_RUN_USD) return { product: id, did: "over_budget" };
      return { product: id, did: "pulled", result: await pullNow(gtm, runner, id, now) };
    } catch {
      // A product whose repo moved or whose tools won't list is skipped; the next hour tries again.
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

// Starts the daily pulls: a pass now (catching up on anything a day old), then one every hour.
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
// merge marks its change done; and facts only docs back are re-proved against the code when it moved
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
      tick.merged = (await gtm.changes.refresh(id)).filter((c) => c.status === "merged").map((c) => c.title);
      tick.proved = await gtm.proveFacts(id, runner, { now });
    } catch {
      // A product whose repo moved or whose file won't read is skipped; the next pass tries again.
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

// ---- Cards' lists, while Tract runs ----

// Every half hour (and once at startup): each card whose job the person turned on, and whose last run
// is a day or a week old, files the request that fills its list and starts Claude on it, one at a
// time, until the portfolio's day of agent work is spent. Claude only finds and saves; nothing sends.
export const LIST_TICK_MS = 30 * 60 * 1000;

export interface ListTick {
  product: string;
  card: string;
  did: "filled" | "over_budget";
}

export const listTickOnce = async (gtm: Gtm, runner: AgentRunner, now = Date.now()): Promise<ListTick[]> => {
  const out: ListTick[] = [];
  for (const { id } of await gtm.truth.list()) {
    try {
      const lists = await gtm.lists(id, now);
      for (const [card, l] of Object.entries(lists)) {
        if (!jobDue(l.job, l.last, now)) continue;
        if ((await gtm.budget.today(now)).left < SMALLEST_RUN_USD) {
          out.push({ product: id, card, did: "over_budget" });
          return out;
        }
        const r = await gtm.fillRequest(id, card);
        if (r.status === "open") await runner.run(r, await gtm.truth.repoOf(id));
        out.push({ product: id, card, did: "filled" });
      }
    } catch {
      // A product whose repo moved or whose file won't read is skipped; the next pass tries again.
    }
  }
  return out;
};

export const startListSchedule = (gtm: Gtm, runner: AgentRunner, o: { every?: number; onTick?: (t: ListTick[]) => void } = {}): { ready: Promise<ListTick[]>; stop(): void } => {
  let busy: Promise<ListTick[]> = Promise.resolve([]);
  let stopped = false;
  const pass = () => {
    busy = busy
      .then(() => (stopped ? [] : listTickOnce(gtm, runner)))
      .catch((): ListTick[] => [])
      .then((t) => {
        o.onTick?.(t);
        return t;
      });
    return busy;
  };
  const ready = pass();
  const timer = setInterval(() => {
    pass().catch(() => undefined);
  }, o.every ?? LIST_TICK_MS);
  timer.unref();
  return {
    ready,
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
};
