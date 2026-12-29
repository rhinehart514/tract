// What was brought in from outside, taken apart. Owns env_sources.

import type { Brought, Item } from "../core/brought.ts";
import type { Day, Who } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { publicReaders, readLink, type Readers } from "../signal/bring.ts";
import { num, str, type Row, type Sql } from "../shared/sql.ts";

export interface SourceHead {
  id: string;
  name: string;
  url: string;
  shape: Brought["shape"];
  by: Who;
  day: Day;
  // Goes up each time it's read again.
  n: number;
}
export type KeptItem = Item & { fresh?: true };
export interface Source extends SourceHead, Pick<Brought, "fields" | "of" | "part"> {
  items: KeptItem[];
  // The highest number any of its items ever had, so none is given twice.
  last: number;
}
type Body = Pick<Source, "fields" | "of" | "part" | "items" | "last">;
const headOf = (r: Row): SourceHead => ({ id: str(r.id), name: str(r.name), url: str(r.url), shape: str(r.shape) as Brought["shape"], by: { name: str(r.by_name), is: str(r.speaks) as Who["is"] }, day: str(r.day), n: num(r.n) });
const MOST_HELD = 12;

const same = (i: Item): string => `${i.url ?? ""}\0${i.by ?? ""}\0${i.name}\0${i.text}`;
// Read again: what was there keeps its number, so whatever points at it still does, and what's new says so.
export const again = (was: Pick<Source, "items" | "last">, now: Brought): { items: KeptItem[]; last: number; fresh: number; gone: number } => {
  const had = new Map<string, number[]>();
  for (const i of was.items) had.set(same(i), [...(had.get(same(i)) ?? []), i.n]);
  let last = was.last;
  let fresh = 0;
  const items = now.items.map((i): KeptItem => {
    const n = had.get(same(i))?.shift();
    if (n !== undefined) return { ...i, n };
    fresh++;
    return { ...i, n: ++last, fresh: true };
  });
  return { items, last, fresh, gone: was.items.length - (items.length - fresh) };
};

export const createBroughtStore = (db: Sql, readers: Readers = publicReaders) => {
  // Taken apart once: a big sheet isn't read out of the database for every look.
  const held = new Map<string, Source>();
  const read = async (space: string, id: string): Promise<Source | null> => {
    const r = await db.one("select space, id, name, url, shape, by_name, speaks, day, n from env_sources where space = ? and id = ? and away = 0", space, id);
    if (!r) return null;
    const head = headOf(r);
    const key = `${space}\0${id}`;
    const had = held.get(key);
    if (had?.n === head.n) return had;
    const b = await db.one("select body from env_sources where space = ? and id = ?", space, id);
    const s: Source = { ...head, ...(JSON.parse(str(b?.body)) as Body) };
    held.delete(key);
    held.set(key, s);
    for (const k of [...held.keys()].slice(0, Math.max(0, held.size - MOST_HELD))) held.delete(k);
    return s;
  };
  const list = async (space: string): Promise<SourceHead[]> => (await db.all("select space, id, name, url, shape, by_name, speaks, day, n from env_sources where space = ? and away = 0 order by at desc, id", space)).map(headOf);
  return {
    read,
    list,
    fetch: (url: string): Promise<Brought> => readLink(url, readers),
    // The same link brought in twice is read again, not kept twice.
    keep: (space: string, b: Brought, o: { url: string; by: Who; day: Day }): Promise<{ source: Source; fresh: number | null; gone: number }> =>
      db.tx(async () => {
        const was = o.url ? (await list(space)).find((s) => s.url === o.url) : undefined;
        const old = was ? await read(space, was.id) : null;
        let id = old?.id;
        if (!id) {
          const base = b.name.toLowerCase().replace(/\.[a-z]{2,8}$/, "").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40).replace(/-+$/, "") || "brought";
          const taken = new Set((await db.all("select id from env_sources where space = ?", space)).map((r) => str(r.id)));
          for (let i = 1; !id; i++) if (!taken.has(i === 1 ? base : `${base}-${i}`)) id = i === 1 ? base : `${base}-${i}`;
        }
        const next = old ? again(old, b) : { items: b.items, last: b.items.length, fresh: null, gone: 0 };
        // A login page, or a site having a bad day, isn't a new version: what points at the rows would be lost.
        if (old && old.items.length >= 5 && next.gone > old.items.length * 0.8 && b.items.length < old.items.length / 5)
          throw new GtmError(`It came back with ${b.items.length} of the ${old.items.length} it had, so what you have is kept as it was. If it really is that short now, take this one out and open the link again.`, 409, "stale");
        const body: Body = { fields: b.fields, of: b.of, ...(b.part ? { part: true as const } : {}), items: next.items, last: next.last };
        const source: Source = { id, name: old?.name ?? b.name, url: o.url, shape: b.shape, by: o.by, day: o.day, n: (old?.n ?? 0) + 1, ...body };
        await db.run("insert into env_sources (space, id, name, url, shape, body, n, by_name, speaks, day) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (space, id) do update set shape = excluded.shape, body = excluded.body, n = excluded.n, day = excluded.day, by_name = excluded.by_name, speaks = excluded.speaks, at = tract_now()", space, id, source.name, o.url, b.shape, JSON.stringify(body), source.n, o.by.name, o.by.is, o.day);
        return { source, fresh: next.fresh, gone: next.gone };
      }),
    // Out of sight. What was brought is kept, so putting it back loses nothing.
    async away(space: string, id: string, yes: boolean): Promise<boolean> {
      return (await db.run("update env_sources set away = ? where space = ? and id = ?", yes ? 1 : 0, space, id)).changes > 0;
    },
  };
};
export type BroughtStore = ReturnType<typeof createBroughtStore>;
