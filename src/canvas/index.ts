// Strategy Canvas: alerts. Events raise and store the ones that come from a change
// (a fact's proof moved in the code); the ones worked out from the copy are computed
// when read, so reading never writes.

import type { AlertKind, Asset, CoherenceAlert, Offer } from "../core/types.ts";
import { json, num, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";
import { coherence } from "./coherence.ts";

export interface CanvasPorts {
  offer(product: string): Offer;
  assets(product: string): Asset[];
  products(): string[];
}

export interface StrategyCanvas {
  raise(product: string, kind: AlertKind, key: string, severity: CoherenceAlert["severity"], message: string, refs: string[]): void;
  resolve(key: string): void;
  // Open alerts: stored ones first, then what the copy says against the facts right now.
  alerts(product?: string): CoherenceAlert[];
}

const toAlert = (r: Row): CoherenceAlert => ({
  id: num(r.id),
  product: str(r.product),
  kind: str(r.kind) as AlertKind,
  severity: str(r.severity) as CoherenceAlert["severity"],
  message: str(r.message),
  refs: json<string[]>(r.refs, []),
  at: str(r.at),
  resolvedAt: strOrNull(r.resolved_at),
});

// A stable negative id for an alert that's computed, never stored.
const idOf = (key: string): number => -[...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export const createCanvas = (db: Sql, ports: CanvasPorts): StrategyCanvas => {
  const stored = (product?: string): CoherenceAlert[] =>
    (product ? db.all("select * from canvas_alerts where product = ? and resolved_at is null order by id desc", product) : db.all("select * from canvas_alerts where resolved_at is null order by id desc")).map(toAlert);
  const derived = (product: string): CoherenceAlert[] => {
    // A product whose file can't be read has nothing to compare; the product list says why.
    let offer: ReturnType<typeof ports.offer>;
    try {
      offer = ports.offer(product);
    } catch {
      return [];
    }
    // A fact whose proof matches again needs nothing; its stored alert is skipped until it's resolved.
    return coherence(offer, ports.assets(product)).map((f) => ({ id: idOf(f.key), product, kind: f.kind, severity: f.severity, message: f.message, refs: f.refs, at: "", resolvedAt: null }));
  };
  const verified = (a: CoherenceAlert): boolean => {
    if (a.kind !== "claim_changed") return false;
    const id = a.refs.find((r) => r.startsWith("claim:"))?.slice(6);
    try {
      return Boolean(id && ports.offer(a.product).claims.find((c) => c.id === id)?.status === "verified");
    } catch {
      return false;
    }
  };
  return {
    raise(product, kind, key, severity, message, refs) {
      db.run(
        `insert into canvas_alerts (product, kind, key, severity, message, refs) values (?, ?, ?, ?, ?, ?)
         on conflict(key) do update set severity = excluded.severity, message = excluded.message, refs = excluded.refs, resolved_at = null`,
        product,
        kind,
        key,
        severity,
        message,
        JSON.stringify(refs),
      );
    },
    resolve: (key) => void db.run("update canvas_alerts set resolved_at = datetime('now') where key = ? and resolved_at is null", key),
    alerts: (product) => [...stored(product).filter((a) => !verified(a)), ...(product ? [product] : ports.products()).flatMap(derived)],
  };
};
