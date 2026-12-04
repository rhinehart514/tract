// Live Signal: reality outside the repo. Signals (things observed) and the people and
// companies behind them come in here, and changes leave as domain events.

import type { Entity, Offer, Signal, SignalStatus } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { num, type Sql } from "../shared/sql.ts";
import { resolveEntity, toEntity, type EntityInput } from "./entities.ts";
import { clamp, cleanThemes, toSignal, type SignalInput } from "./signals.ts";

// What Live Signal needs from the other contexts, and nothing more.
export interface SignalPorts {
  offer(product: string): Offer;
}

export interface LiveSignal {
  addSignal(input: SignalInput): { signal: Signal; created: boolean };
  signal(id: number): Signal;
  signals(filter?: { product?: string; status?: SignalStatus }): Signal[];
  dismiss(ids: number[], reason: string): Signal[];
  reopen(id: number): Signal;
  setStatus(ids: number[], status: SignalStatus): void;

  entity(id: number): Entity | null;
  resolveEntity(e: EntityInput, product: string): number;
  entities(): Entity[];
}

export const createLiveSignal = (db: Sql, events: EventBus, ports: SignalPorts): LiveSignal => {
  const signal = (id: number): Signal => {
    const r = db.one("select * from signals where id = ?", id);
    if (!r) throw new GtmError(`No signal ${id}.`, 404, "unknown_signal");
    return toSignal(r);
  };

  const addSignal: LiveSignal["addSignal"] = (input) => {
    const offer = ports.offer(input.product);
    if (input.sourceUrl) {
      const dup = db.one("select * from signals where product = ? and source_url = ?", input.product, input.sourceUrl);
      if (dup) return { signal: toSignal(dup), created: false };
    }
    const entityId = input.entity ? resolveEntity(db, input.entity, input.product) : null;
    const id = db.run(
      `insert into signals (product, kind, title, evidence, why_now, source_name, source_url, play, strength, observed_at, themes, entity_id, truth_version)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, coalesce(?, datetime('now')), ?, ?, ?)`,
      input.product,
      input.kind ?? "person",
      input.title,
      input.evidence ?? "",
      input.whyNow ?? "",
      input.sourceName ?? "manual",
      input.sourceUrl ?? null,
      input.play ?? null,
      clamp(input.strength, 50),
      input.observedAt ?? null,
      JSON.stringify(cleanThemes(input.themes)),
      entityId,
      offer.version,
    ).id;
    return { signal: signal(id), created: true };
  };

  return {
    addSignal,
    signal,
    signals: (f = {}) => {
      const where: string[] = [];
      const args: string[] = [];
      if (f.product) {
        where.push("product = ?");
        args.push(f.product);
      }
      if (f.status) {
        where.push("status = ?");
        args.push(f.status);
      }
      return db.all(`select * from signals ${where.length ? `where ${where.join(" and ")}` : ""} order by strength desc, observed_at desc limit 2000`, ...args).map(toSignal);
    },
    dismiss(ids, reason) {
      const out = ids.map((id) => {
        const s = signal(id);
        db.run("update signals set status = 'dismissed' where id = ?", id);
        db.run("insert into clicks (product, target, action, reason) values (?, ?, 'dismiss', ?)", s.product, `signal:${id}`, reason);
        return signal(id);
      });
      const product = out[0]?.product;
      if (product) {
        const count = num(db.one("select count(*) as c from clicks where product = ? and action = 'dismiss' and reason = ?", product, reason)?.c);
        if (count >= 3 && count - ids.length < 3) events.emit({ type: "SignalsDismissed", product, reason, count });
      }
      return out;
    },
    reopen(id) {
      db.run("update signals set status = 'open' where id = ?", id);
      return signal(id);
    },
    setStatus(ids, status) {
      for (const id of ids) db.run("update signals set status = ? where id = ? and status = 'open'", status, id);
    },

    entity: (id) => {
      const r = db.one("select * from entities where id = ?", id);
      return r ? toEntity(r) : null;
    },
    resolveEntity: (e, product) => resolveEntity(db, e, product),
    entities: () => db.all("select * from entities").map(toEntity),
  };
};
