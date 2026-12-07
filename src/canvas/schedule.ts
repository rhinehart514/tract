// Results come back on their own while Tract runs: once a day, for each product with a granted
// tool, the local server pulls what came back by ref (src/canvas/results.ts). On startup it
// pulls any product whose last pull is more than a day old, a few products at a time, then checks
// every hour. Nothing runs when no tool is granted, once the portfolio's daily budget for agent work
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
import { jobDue } from "../core/lists.ts";
import { movesDue } from "../core/moves.ts";
import type { Gtm } from "../app.ts";
import { atMs, PULL_CEILING_USD, spentInDay } from "../core/outcomes.ts";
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
      if ((await gtm.budget.today(now)).left < SMALLEST_RUN_USD) {
        await noteJob(gtm, id, "results", "Today's budget for agent work is spent, so pulling results waits until tomorrow.", now);
        return { product: id, did: "over_budget" };
      }
      // Another process (the server, or the morning digest) is pulling it now.
      const result = await leased(gtm, id, "results", now, () => pullNow(gtm, runner, id, now));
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
      const done = await leased(gtm, id, "code", now, async () => {
        tick.merged = (await gtm.changes.refresh(id)).filter((c) => c.status === "merged").map((c) => c.title);
        tick.proved = await gtm.proveFacts(id, runner, { now });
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

// `wait`: resolve only once every run it started has ended (the digest exits after; the server doesn't wait).
export const listTickOnce = async (gtm: Gtm, runner: AgentRunner, now = Date.now(), o: { wait?: boolean; pollMs?: number } = {}): Promise<ListTick[]> => {
  const out: ListTick[] = [];
  const started: number[] = [];
  const settle = async () => {
    for (const id of started) {
      for (;;) {
        const r = await gtm.requests.get(id).catch(() => null);
        if (!r || (r.status !== "open" && r.status !== "running")) break;
        await new Promise((res) => setTimeout(res, o.pollMs ?? 2000));
      }
    }
  };
  for (const { id } of await gtm.truth.list()) {
    let at = "";
    try {
      const lists = await gtm.lists(id, now);
      for (const [card, l] of Object.entries(lists)) {
        at = card;
        if (!jobDue(l.job, l.last, now)) continue;
        if ((await gtm.budget.today(now)).left < SMALLEST_RUN_USD) {
          out.push({ product: id, card, did: "over_budget" });
          await noteJob(gtm, id, `list:${card}`, `Today's budget for agent work is spent, so filling ${card} waits until tomorrow.`, now);
          if (o.wait) await settle();
          return out;
        }
        // A request already open or running (the other process filed it) is left to whoever has it.
        const r = await gtm.fillRequest(id, card);
        if (r.status === "open") {
          await runner.run(r, await gtm.truth.repoOf(id));
          started.push(r.id);
        }
        out.push({ product: id, card, did: "filled" });
      }
    } catch (e) {
      // A product whose repo moved or whose file won't read is skipped; the next pass tries again.
      await noteJob(gtm, id, `list:${at}`, `Couldn't fill ${at || "a list"}: ${said(e)}`, now).catch(() => undefined);
    }
  }
  if (o.wait) await settle();
  return out;
};

export const startListSchedule = (gtm: Gtm, runner: AgentRunner, o: { every?: number; onTick?: (t: ListTick[]) => void } = {}): { ready: Promise<ListTick[]>; stop(): void } => {
  let busy: Promise<ListTick[]> = Promise.resolve([]);
  let stopped = false;
  const pass = () => {
    busy = busy
      .then(async () => {
        if (stopped) return [];
        const lists = await listTickOnce(gtm, runner);
        await movesTickOnce(gtm, runner).catch(() => []);
        return lists;
      })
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

// ---- Cards' moves, while Tract runs ----

// Once a day per product (checked with the lists' half hour): the cards with no moves, or moves a
// week old, a few at a time, get one request that works out their moves, so a card opens on what to
// do. Claude only writes briefs here; the person does each move. Held to the day's budget.
export const MOVES_KEY = "moves:last";

export interface MovesTick {
  product: string;
  cards: string[];
  did: "worked_out" | "over_budget";
}

export const movesTickOnce = async (gtm: Gtm, runner: AgentRunner, now = Date.now()): Promise<MovesTick[]> => {
  const out: MovesTick[] = [];
  for (const { id } of await gtm.truth.list()) {
    try {
      const last = await gtm.activity.setting(id, MOVES_KEY);
      if (last && now - Date.parse(last) < DAY_MS) continue;
      const cards = movesDue((await gtm.truth.architecture(id)).nodes, await gtm.board.briefs(id), now);
      if (!cards.length) continue;
      if ((await gtm.budget.today(now)).left < SMALLEST_RUN_USD) {
        out.push({ product: id, cards: cards.map((c) => c.id), did: "over_budget" });
        await noteJob(gtm, id, "moves", "Today's budget for agent work is spent, so working out moves waits until tomorrow.", now);
        return out;
      }
      const done = await leased(gtm, id, "moves", now, async () => {
        await gtm.activity.setSetting(id, MOVES_KEY, new Date(now).toISOString());
        const r = await gtm.movesRequest(id, cards.map((c) => c.id));
        if (r.status === "open") await runner.run(r, await gtm.truth.repoOf(id));
        return true;
      });
      if (done) out.push({ product: id, cards: cards.map((c) => c.id), did: "worked_out" });
    } catch (e) {
      await noteJob(gtm, id, "moves", `Couldn't work out moves: ${said(e)}`, now).catch(() => undefined);
    }
  }
  return out;
};

// ---- Once, while Tract is closed ----

// Every job the server runs on its ticks, one pass each, for `tract digest`: results pulled, the code
// read (merges noticed, facts re-proved), and due lists filled. The same guards hold (once a day,
// the day's budget, the leases), so a digest and a running server never double up.
export interface JobsReport {
  results: Tick[];
  code: CodeTick[];
  lists: ListTick[];
  moves: MovesTick[];
}
export const runJobsOnce = async (gtm: Gtm, runner: AgentRunner | null, now = Date.now(), o: { pollMs?: number } = {}): Promise<JobsReport> => ({
  results: runner ? await tickOnce(gtm, runner, now) : [],
  code: await codeTickOnce(gtm, runner, now),
  lists: runner ? await listTickOnce(gtm, runner, now, { wait: true, ...o }) : [],
  moves: runner ? await movesTickOnce(gtm, runner, now) : [],
});
