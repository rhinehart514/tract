// When copy went live, kept in Postgres (canvas_live): a person's "It's live", or a frame shipped as a pull
// request, which goes live by itself when the pull request merges. The rest of what "live" means (a merged
// pull request Tract opened for one piece of copy, a post marked as sent) is read from the copy itself
// (core/live.ts liveSince). Also here: the one-time "where do results show up?" ask, and "Not yet" on a
// race's call. Nothing here sends anything.

import { LATER_DAYS, DAY_MS, type LiveStamp } from "../core/live.ts";
import { str, strOrNull, type Row, type Sql } from "../shared/sql.ts";

export type PrState = { state: "open" | "merged" | "closed"; at: string | null } | null;

export interface LiveStore {
  stamps(product: string): Promise<LiveStamp[]>;
  // A person's "It's live": now, or the time they give. Pressing it again keeps the first time.
  mark(product: string, asset: string, at?: string): Promise<LiveStamp>;
  // Take "It's live" back (its Undo).
  unmark(product: string, asset: string): Promise<void>;
  // A frame shipped as a pull request: its copy goes live when that merges.
  onMerge(product: string, assets: string[], pr: string): Promise<void>;
  // Reads each waiting pull request's state; a merge stamps its copy live at the merge time, a close
  // drops the wait. Returns the copy that went live.
  settle(product: string, look: (url: string) => Promise<PrState>): Promise<string[]>;
  // Whether the person was asked, once, where results show up.
  asked(product: string): Promise<boolean>;
  setAsked(product: string): Promise<void>;
  // "Not yet" on a race's call: until when it's put away.
  later(product: string, race: string, now?: number): Promise<boolean>;
  putOff(product: string, race: string, now?: number): Promise<string>;
}

const toStamp = (r: Row): LiveStamp => ({ asset: str(r.asset), since: strOrNull(r.since), by: str(r.by) === "merged" ? "merged" : "you", pr: strOrNull(r.pr) });

export const createLive = (db: Sql): LiveStore => {
  const setting = async (product: string, key: string) => {
    const r = await db.one("select value from product_settings where product = ? and key = ?", product, key);
    return r ? str(r.value) : null;
  };
  const set = (product: string, key: string, value: string) => db.run("insert into product_settings (product, key, value) values (?, ?, ?) on conflict (product, key) do update set value = excluded.value", product, key, value);
  return {
    async stamps(product) {
      return (await db.all("select * from canvas_live where product = ? order by asset", product)).map(toStamp);
    },
    async mark(product, asset, at) {
      const since = at ?? new Date().toISOString();
      const r = await db.one(
        "insert into canvas_live (product, asset, since, by) values (?, ?, ?, 'you') on conflict (product, asset) do update set since = coalesce(canvas_live.since, excluded.since), by = case when canvas_live.since is null then 'you' else canvas_live.by end returning *",
        product,
        asset,
        since,
      );
      return toStamp(r as Row);
    },
    async unmark(product, asset) {
      await db.run("delete from canvas_live where product = ? and asset = ?", product, asset);
    },
    async onMerge(product, assets, pr) {
      for (const a of assets) await db.run("insert into canvas_live (product, asset, since, by, pr) values (?, ?, null, 'merged', ?) on conflict (product, asset) do update set pr = excluded.pr where canvas_live.since is null", product, a, pr);
    },
    async settle(product, look) {
      const waiting = await db.all("select * from canvas_live where product = ? and since is null and pr is not null", product);
      const went: string[] = [];
      for (const url of [...new Set(waiting.map((r) => str(r.pr)))]) {
        const s = await look(url).catch(() => null);
        if (!s || s.state === "open") continue;
        if (s.state === "closed") {
          await db.run("delete from canvas_live where product = ? and pr = ? and since is null", product, url);
          continue;
        }
        const at = s.at ?? new Date().toISOString();
        for (const r of waiting.filter((w) => str(w.pr) === url)) {
          await db.run("update canvas_live set since = ?, by = 'merged' where product = ? and asset = ? and since is null", at, product, str(r.asset));
          went.push(str(r.asset));
        }
      }
      return went;
    },
    asked: async (product) => (await setting(product, "results:asked")) !== null,
    async setAsked(product) {
      await set(product, "results:asked", new Date().toISOString());
    },
    async later(product, race, now = Date.now()) {
      const until = await setting(product, `keep-later:${race}`);
      return until !== null && Date.parse(until) > now;
    },
    async putOff(product, race, now = Date.now()) {
      const until = new Date(now + LATER_DAYS * DAY_MS).toISOString();
      await set(product, `keep-later:${race}`, until);
      return until;
    },
  };
};
