// Contexts change each other only through domain events. Every event is
// persisted (an audit trail agents and people can read) and then handed to the
// handlers the composition root wired up, one after another, before emit returns.

import type { DomainEvent } from "../core/types.ts";
import type { Sql } from "./sql.ts";

type Handler<T extends DomainEvent["type"]> = (e: Extract<DomainEvent, { type: T }>) => Promise<void>;

export interface EventBus {
  emit(e: DomainEvent): Promise<void>;
  on<T extends DomainEvent["type"]>(type: T, handler: Handler<T>): void;
  recent(product?: string, limit?: number): Promise<(DomainEvent & { id: number; at: string })[]>;
}

export const eventBus = (db: Sql): EventBus => {
  const handlers = new Map<string, ((e: DomainEvent) => Promise<void>)[]>();
  return {
    async emit(e) {
      await db.run("insert into domain_events (type, product, payload) values (?, ?, ?)", e.type, e.product, JSON.stringify(e));
      for (const h of handlers.get(e.type) ?? []) await h(e);
    },
    on(type, handler) {
      handlers.set(type, [...(handlers.get(type) ?? []), handler as (e: DomainEvent) => Promise<void>]);
    },
    async recent(product, limit = 100) {
      const rows = product
        ? await db.all("select * from domain_events where product = ? order by id desc limit ?", product, limit)
        : await db.all("select * from domain_events order by id desc limit ?", limit);
      return rows.map((r) => ({ ...(JSON.parse(String(r.payload)) as DomainEvent), id: Number(r.id), at: String(r.at) }));
    },
  };
};
