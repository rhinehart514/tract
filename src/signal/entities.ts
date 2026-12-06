// Entities: who or what a signal is about, shared by every product so history
// follows the person, not the product.

import type { Entity, EntityKind } from "../core/types.ts";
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

// The same email, or the same profile URL, is the same entity. Looking and adding are one
// transaction, so the same person arriving twice at once is one entity.
export const resolveEntity = (db: Sql, e: EntityInput, product: string): Promise<number> =>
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
    const made = await db.one("insert into entities (kind, name, email, org, url, owner_product) values (?, ?, ?, ?, ?, ?) returning id", e.kind ?? "person", e.name, email, e.org ?? null, e.url ?? null, product);
    return num(made?.id);
  });
