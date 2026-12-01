// The account ledger: one record per person or company that any product might
// contact. Every one-to-one frame must clear it and lock it before it exists,
// and nothing can touch an account in cooldown, in conversation with another
// product, a customer, or on the do-not-contact list.

import type { Account, AccountStatus, ChannelId, Clearance, Entity, Exclusion, Touch } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { num, numOrNull, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";

export interface Ledger {
  account(entityId: number): Account;
  accounts(): Account[];
  clearance(entityId: number, product: string, channel: ChannelId, frameId?: number): Clearance;
  lock(entityId: number, product: string, channel: ChannelId, frameId: number): void;
  release(frameId: number): void;
  touch(entityId: number, product: string, frameId: number, channel: ChannelId, cooldownDays: number): void;
  replied(entityId: number, product: string): void;
  setStatus(entityId: number, status: Extract<AccountStatus, "cold" | "customer" | "do_not_contact">): Account;
  exclude(pattern: string, reason: string): Exclusion;
  unexclude(id: number): void;
  exclusions(): Exclusion[];
  touches(entityId: number): Touch[];
  touchesToday(product: string, channel: ChannelId): number;
}

const toAccount = (r: Row): Account => ({
  entityId: num(r.entity_id),
  domain: strOrNull(r.domain),
  status: str(r.status) as AccountStatus,
  lastTouchedAt: strOrNull(r.last_touched_at),
  cooldownUntil: strOrNull(r.cooldown_until),
  lockedByFrame: numOrNull(r.locked_by_frame),
  repliedProduct: strOrNull(r.replied_product),
});

const domainOf = (email: string | null): string | null => (email?.includes("@") ? (email.split("@")[1] ?? null) : null);

export const createLedger = (db: Sql, entity: (id: number) => Entity | null): Ledger => {
  const account = (entityId: number): Account => {
    const e = entity(entityId);
    if (!e) throw new GtmError(`No entity ${entityId}.`, 404, "unknown_entity");
    db.run("insert into accounts (entity_id, domain) values (?, ?) on conflict(entity_id) do update set domain = coalesce(accounts.domain, excluded.domain)", entityId, domainOf(e.email));
    return toAccount(db.one("select * from accounts where entity_id = ?", entityId) as Row);
  };

  // An exclusion matches an exact email, an @domain, or an exact name.
  const excluded = (entityId: number): Exclusion | null => {
    const e = entity(entityId);
    if (!e) return null;
    const keys = [e.email?.toLowerCase(), e.email ? `@${domainOf(e.email)}` : null, e.name.toLowerCase(), e.url?.toLowerCase()].filter(Boolean) as string[];
    const r = keys.length ? db.one(`select * from exclusions where pattern in (${keys.map(() => "?").join(",")}) limit 1`, ...keys) : undefined;
    return r ? { id: num(r.id), pattern: str(r.pattern), reason: str(r.reason), createdAt: str(r.created_at) } : null;
  };

  const clearance: Ledger["clearance"] = (entityId, product, channel, frameId) => {
    if (channel !== "email") return { ok: true };
    const a = account(entityId);
    const ex = excluded(entityId);
    if (ex || a.status === "do_not_contact") return { ok: false, code: "excluded", reason: ex ? `On the do-not-contact list: ${ex.reason}.` : "Marked do not contact." };
    if (a.status === "customer") return { ok: false, code: "customer", reason: "Already a customer." };
    if (a.status === "replied" && a.repliedProduct !== product) return { ok: false, code: "in_conversation", reason: `In conversation with ${a.repliedProduct}.` };
    if (a.cooldownUntil && Date.parse(`${a.cooldownUntil.replace(" ", "T")}Z`) > Date.now()) return { ok: false, code: "cooldown", reason: `Contacted recently; cooldown until ${a.cooldownUntil.slice(0, 10)}.` };
    if (a.lockedByFrame !== null && a.lockedByFrame !== frameId) return { ok: false, code: "locked", reason: `Another draft (#${a.lockedByFrame}) already holds them.` };
    return { ok: true };
  };

  return {
    account,
    accounts: () => db.all("select * from accounts").map(toAccount),
    clearance,

    // Clear and lock in one step: two agents racing for one person can't both win.
    lock(entityId, product, channel, frameId) {
      db.tx(() => {
        const c = clearance(entityId, product, channel, frameId);
        if (!c.ok) throw new GtmError(c.reason, 409, c.code);
        if (channel !== "email") return;
        const r = db.run(
          "update accounts set locked_by_frame = ?, status = case status when 'cold' then 'active_sequence' else status end where entity_id = ? and (locked_by_frame is null or locked_by_frame = ?)",
          frameId,
          entityId,
          frameId,
        );
        if (r.changes !== 1) throw new GtmError("Someone else just took this account.", 409, "locked");
      });
    },
    release: (frameId) => void db.run("update accounts set locked_by_frame = null where locked_by_frame = ?", frameId),

    touch(entityId, product, frameId, channel, cooldownDays) {
      account(entityId);
      db.run("insert into touches (entity_id, product, frame_id, channel) values (?, ?, ?, ?)", entityId, product, frameId, channel);
      db.run(
        `update accounts set last_touched_at = datetime('now'), cooldown_until = datetime('now', ?), locked_by_frame = null,
         status = case status when 'cold' then 'active_sequence' else status end where entity_id = ?`,
        `+${cooldownDays} days`,
        entityId,
      );
    },

    replied(entityId, product) {
      account(entityId);
      db.run("update accounts set status = 'replied', replied_product = ?, locked_by_frame = null where entity_id = ? and status not in ('customer', 'do_not_contact')", product, entityId);
    },

    setStatus(entityId, status) {
      account(entityId);
      db.run("update accounts set status = ?, locked_by_frame = case when ? = 'cold' then locked_by_frame else null end where entity_id = ?", status, status, entityId);
      return account(entityId);
    },

    exclude(pattern, reason) {
      const p = pattern.trim().toLowerCase();
      if (!p) throw new GtmError("Give an email, @domain or name.", 400);
      db.run("insert into exclusions (pattern, reason) values (?, ?) on conflict(pattern) do update set reason = excluded.reason", p, reason.trim() || "excluded");
      const r = db.one("select * from exclusions where pattern = ?", p) as Row;
      return { id: num(r.id), pattern: str(r.pattern), reason: str(r.reason), createdAt: str(r.created_at) };
    },
    unexclude: (id) => void db.run("delete from exclusions where id = ?", id),
    exclusions: () => db.all("select * from exclusions order by id desc").map((r) => ({ id: num(r.id), pattern: str(r.pattern), reason: str(r.reason), createdAt: str(r.created_at) })),

    touches: (entityId) =>
      db.all("select * from touches where entity_id = ? order by sent_at desc", entityId).map((r) => ({
        id: num(r.id),
        entityId: num(r.entity_id),
        product: str(r.product),
        frameId: numOrNull(r.frame_id),
        channel: str(r.channel) as ChannelId,
        sentAt: str(r.sent_at),
      })),
    touchesToday: (product, channel) => num(db.one("select count(*) as c from touches where product = ? and channel = ? and sent_at > datetime('now', 'start of day')", product, channel)?.c),
  };
};
