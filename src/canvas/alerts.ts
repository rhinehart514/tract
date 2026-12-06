// Alerts: copy that no longer agrees with the product. Two kinds are stored, raised when
// something changes: a fact whose proof moved in the code, and copy that's out and still says
// a fact's old words. Copy stating a fact the code no longer backs is worked out when read,
// so reading never writes.

import { assetName, claimsUsed, quoted } from "../core/claimtext.ts";
import type { AlertKind, Asset, CoherenceAlert, Offer } from "../core/types.ts";
import { json, num, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";
import type { Truth } from "../truth/index.ts";

// What an alert names, as its refs spell them: "asset:hero", "claim:price.pro", "out:<hash>".
export const alertRef = (a: Pick<CoherenceAlert, "refs">, kind: "asset" | "claim" | "out"): string | undefined => a.refs.find((r) => r.startsWith(`${kind}:`))?.slice(kind.length + 1);

export const claimAlertKey = (product: string, claimId: string): string => `claim:${product}:${claimId}`;

type Raised = Pick<CoherenceAlert, "product" | "kind" | "severity" | "message" | "refs"> & { key: string };

export const raiseAlert = (db: Sql, a: Raised): void =>
  void db.run(
    `insert into canvas_alerts (product, kind, key, severity, message, refs) values (?, ?, ?, ?, ?, ?)
     on conflict(key) do update set severity = excluded.severity, message = excluded.message, refs = excluded.refs, resolved_at = null`,
    a.product,
    a.kind,
    a.key,
    a.severity,
    a.message,
    JSON.stringify(a.refs),
  );

export const resolveAlert = (db: Sql, key: string): void => void db.run("update canvas_alerts set resolved_at = datetime('now') where key = ? and resolved_at is null", key);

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
const idOf = (key: string): number => {
  let h = 7;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return -h;
};

// Promise vs product: copy states a fact the code no longer backs. Copy already out is worse.
const coherence = (offer: Offer, assets: Asset[]): CoherenceAlert[] =>
  assets.flatMap((a) =>
    claimsUsed(`${a.title}\n${a.body}`, offer.claims).flatMap((use) => {
      const c = offer.claims.find((x) => x.id === use.claimId && (x.status === "stale" || x.status === "removed"));
      if (!c) return [];
      const out = Boolean(a.published || a.delivered);
      const key = `pvp:${offer.product}:${a.id}:${c.id}`;
      const message = `${assetName(a, "The")} says ${quoted(c.text)}, but its proof ${c.status === "removed" ? "is gone" : "changed"}${out ? ", and it's already out" : ""}.`;
      return [{ id: idOf(key), product: offer.product, kind: "promise_vs_product" as const, severity: out ? ("block" as const) : ("warn" as const), message, refs: [`asset:${a.id}`, `claim:${c.id}`], at: "", resolvedAt: null }];
    }),
  );

// Open alerts: stored ones first, then what the copy says against the facts right now. A stored
// alert about a fact whose proof matches again needs nothing, so it's skipped until resolved.
export const openAlerts = (db: Sql, truth: Truth, product?: string): CoherenceAlert[] => {
  const offers = new Map<string, Offer | null>();
  // A product whose file can't be read has nothing to compare; the product list says why.
  const offerOf = (p: string): Offer | null => {
    if (!offers.has(p)) {
      try {
        offers.set(p, truth.offer(p));
      } catch {
        offers.set(p, null);
      }
    }
    return offers.get(p) ?? null;
  };
  const verified = (a: CoherenceAlert) => a.kind === "claim_changed" && offerOf(a.product)?.claims.find((c) => c.id === alertRef(a, "claim"))?.status === "verified";
  const rows = product ? db.all("select * from canvas_alerts where product = ? and resolved_at is null order by id desc", product) : db.all("select * from canvas_alerts where resolved_at is null order by id desc");
  const derived = (product ? [product] : truth.list().map((p) => p.id)).flatMap((p) => {
    const offer = offerOf(p);
    return offer ? coherence(offer, truth.assets(p)) : [];
  });
  return [...rows.map(toAlert).filter((a) => !verified(a)), ...derived];
};
