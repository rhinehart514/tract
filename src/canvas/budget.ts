// One daily budget for agent work across the whole portfolio. Every run, whatever its kind (a board
// request, starting a product, a Gmail draft, a results pull) and whatever product it's for, asks
// here first: it gets a spend cap no bigger than what's left of today's budget, or none when it's
// spent, and what it cost is kept (agent_spend). Runs going at once each hold their cap until they
// end, so two of them can't both spend the last dollar. The per-run caps (BUDGETS_USD) and each
// product's daily ceiling for pulls still hold underneath.
//
// "Today" is the person's own day, from local midnight. The budget is one number, kept in the
// store's portfolio settings, $5 unless the person changes it.

import type { WorkspaceStore } from "../core/store.ts";
import { num } from "../shared/sql.ts";

export const DAILY_BUDGET_USD = 5;
// Below this a run can't do anything useful.
export const SMALLEST_RUN_USD = 0.01;
const KEY = "daily-budget";

// Local midnight, as the store writes times (UTC, "YYYY-MM-DD HH:MM:SS").
const sinceMidnight = (now: number): string => {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 19).replace("T", " ");
};

export interface Spend {
  daily: number;
  spent: number;
  // What runs going now may still spend.
  held: number;
  left: number;
}

export interface Grant {
  // The cap this run gets: 0 when the day's budget is spent.
  cap: number;
  // Keep what it cost and give back the rest of its cap.
  done(costUsd: number | null): Promise<void>;
}

export interface Budget {
  daily(): Promise<number>;
  setDaily(usd: number): Promise<number>;
  today(now?: number): Promise<Spend>;
  // A run for `product` of `kind` asks for up to `want`.
  take(product: string, kind: string, want: number, now?: number): Promise<Grant>;
  // What Cofork's own runs for a product cost since a day (UTC).
  spentOn(product: string, since: string): Promise<number>;
  // Words for a run refused because the day's budget is spent.
  spentWords(daily: number): string;
}

export const createBudget = (db: WorkspaceStore): Budget => {
  // Caps held by runs going now, in this process (only the app's server runs agents).
  let held = 0;
  // Takes waiting their turn (see take).
  let taking: Promise<unknown> = Promise.resolve();
  const daily = async (): Promise<number> => {
    const r = await db.one("select value from product_settings where product = '' and key = ?", KEY);
    const v = r ? Number(r.value) : NaN;
    return Number.isFinite(v) && v >= 0 ? v : DAILY_BUDGET_USD;
  };
  const spent = async (now: number): Promise<number> => num((await db.one("select coalesce(sum(cost_usd), 0) s from agent_spend where at >= ?", sinceMidnight(now)))?.s ?? 0);
  const today = async (now = Date.now()): Promise<Spend> => {
    const d = await daily();
    const s = await spent(now);
    const round = (x: number) => Math.round(x * 10_000) / 10_000;
    return { daily: d, spent: round(s), held: round(held), left: round(Math.max(0, d - s - held)) };
  };
  return {
    daily,
    async setDaily(usd) {
      const v = Math.round(Math.max(0, usd) * 100) / 100;
      await db.run("insert into product_settings (product, key, value) values ('', ?, ?) on conflict (product, key) do update set value = excluded.value", KEY, String(v));
      return v;
    },
    today,
    async take(product, kind, want, now = Date.now()) {
      // One take at a time: reading what's left awaits the store, so without the queue three fills
      // started together all read the same balance before any of them held its cap.
      const turn = taking.then(async () => {
        const { left } = await today(now);
        const c = left < SMALLEST_RUN_USD ? 0 : Math.round(Math.min(want, left) * 10_000) / 10_000;
        held += c;
        return c;
      });
      taking = turn.catch(() => undefined);
      const cap = await turn;
      let given = false;
      return {
        cap,
        async done(costUsd) {
          if (given) return;
          given = true;
          // Kept as spent before the hold is let go, so a take in between never sees neither.
          try {
            if (costUsd !== null && costUsd > 0) await db.run("insert into agent_spend (product, kind, cost_usd) values (?, ?, ?)", product, kind, costUsd);
          } finally {
            held = Math.max(0, held - cap);
          }
        },
      };
    },
    spentOn: async (product, since) => num((await db.one("select coalesce(sum(cost_usd), 0) as s from agent_spend where product = ? and at >= ?", product, since))?.s),
    spentWords: (d) => `Today's $${d.toFixed(2)} for agent work across every product is spent. It starts again at midnight, or raise it on the home.`,
  };
};
