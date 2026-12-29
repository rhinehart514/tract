// Entities: who or what a signal is about, shared by every product so history
// follows the person, not the product.

import type { Entity, EntityKind } from "../core/types.ts";
import { isHandle, nameOf, siteOf } from "../core/whose.ts";
import { num, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";

export interface EntityInput {
  kind?: EntityKind;
  name: string;
  email?: string;
  org?: string;
  url?: string;
}

export const toEntity = (r: Row): Entity => ({
  id: num(r.id),
  kind: str(r.kind) as EntityKind,
  name: str(r.name),
  email: strOrNull(r.email),
  org: strOrNull(r.org),
  url: strOrNull(r.url),
  ownerProduct: str(r.owner_product),
});

// The same email, the same profile URL, or the same handle on the same site is the same entity. A name
// with a space in it is no handle: two people can share it. Looking and adding are one
// transaction, so the same person arriving twice at once is one entity.
// `seen`: the page they were seen on.
export const resolveEntity = (db: Sql, e: EntityInput, product: string, seen?: string): Promise<number> =>
  db.tx(async () => {
    const email = e.email?.trim().toLowerCase() || null;
    if (email) {
      const found = await db.one("select id from entities where email = ?", email);
      if (found) return num(found.id);
    }
    if (e.url) {
      const found = await db.one("select id from entities where url = ?", e.url);
      if (found) {
        if (email) await db.run("update entities set email = ? where id = ? and email is null", email, num(found.id));
        return num(found.id);
      }
    }
    const name = nameOf(e.name);
    const sites = new Set([siteOf(seen ?? null), siteOf(e.url ?? null)].filter(Boolean));
    if (isHandle(name) && sites.size) {
      const alike = await db.all("select e.id, e.email, e.url, s.source_url from entities e left join signals s on s.entity_id = e.id where lower(e.name) = ? and e.kind = ? order by e.id", name.toLowerCase(), e.kind ?? "person");
      const same = alike.find((r) => !(email && strOrNull(r.email) && str(r.email) !== email) && !(e.url && strOrNull(r.url) && siteOf(str(r.url)) === siteOf(e.url)) && [strOrNull(r.url), strOrNull(r.source_url)].some((u) => sites.has(siteOf(u))));
      if (same) {
        await db.run("update entities set email = coalesce(email, ?), url = coalesce(url, ?) where id = ?", email, e.url ?? null, num(same.id));
        return num(same.id);
      }
    }
    const made = await db.one("insert into entities (kind, name, email, org, url, owner_product) values (?, ?, ?, ?, ?, ?) returning id", e.kind ?? "person", e.name, email, e.org ?? null, e.url ?? null, product);
    return num(made?.id);
  });
