// Outcomes: results that came back from the world by ref (docs/adr/0005, 0014). Agents with a
// person's read-only tools, or the person by hand, record them; the same result from the same
// tool is kept once. Storing what happened isn't sending. No people: never a name or an email.

import { OUTCOME_KINDS, type Outcome, type OutcomeKind } from "../core/outcomes.ts";
import { isRef } from "../core/channels.ts";
import { GtmError } from "../shared/sql.ts";
import { num, str, type Row, type Sql } from "../shared/sql.ts";

export interface OutcomeInput {
  product: string;
  ref: string;
  asset: string | null;
  kind: OutcomeKind;
  value?: number;
  currency?: string | null;
  observedAt: string;
  source: string;
  sourceRef?: string | null;
  createdBy: string;
}

export interface Pull {
  id: number;
  product: string;
  at: string;
  recorded: number;
  note: string;
  missing: string[];
  costUsd: number | null;
  ok: boolean;
}

export interface Outcomes {
  record(o: OutcomeInput): { outcome: Outcome; duplicate: boolean };
  list(product: string, o?: { ref?: string; since?: string }): Outcome[];
  // When results were last pulled for a product, and how it went.
  pulled(product: string, p: Omit<Pull, "id" | "at" | "product">): Pull;
  lastPull(product: string): Pull | null;
  // The latest pulls, worked or not, newest first: what the schedule and the daily ceiling read.
  pulls(product: string, limit?: number): Pull[];
}

const EMAILISH = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const DAY = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

const toOutcome = (r: Row): Outcome => ({
  id: num(r.id),
  product: str(r.product),
  ref: str(r.ref),
  asset: r.asset === null ? null : str(r.asset),
  kind: str(r.kind) as OutcomeKind,
  value: num(r.value),
  currency: r.currency === null ? null : str(r.currency),
  observedAt: str(r.observed_at),
  source: str(r.source),
  sourceRef: r.source_ref === null ? null : str(r.source_ref),
  createdBy: str(r.created_by),
  createdAt: str(r.created_at),
});

const toPull = (r: Row): Pull => ({ id: num(r.id), product: str(r.product), at: str(r.at), recorded: num(r.recorded), note: str(r.note), missing: JSON.parse(str(r.missing) || "[]") as string[], costUsd: r.cost_usd === null ? null : num(r.cost_usd), ok: num(r.ok) === 1 });

// Checked at the door, so nothing about a person gets in and a bad row never lands.
const refuse = (ok: boolean, why: string, code: string): void => {
  if (!ok) throw new GtmError(why, 400, code);
};

// A count is a whole number above zero; money is an amount of a currency, on a payment only.
const checkValue = (o: OutcomeInput): { value: number; currency: string | null } => {
  const value = o.value ?? 1;
  const currency = o.currency?.trim().toUpperCase() || null;
  refuse(Number.isFinite(value) && value > 0, "A result's value is a count or an amount above zero.", "bad_value");
  refuse(!currency || /^[A-Z]{3}$/.test(currency), "A currency is its three-letter code, like USD.", "bad_currency");
  refuse(!currency || o.kind === "payment", "Only a payment has an amount of money.", "bad_currency");
  refuse(Boolean(currency) || Number.isInteger(value), "A count is a whole number. For money, give the currency.", "bad_value");
  return { value, currency };
};

export const checkOutcome = (o: OutcomeInput): Required<Omit<OutcomeInput, "asset">> & { asset: string | null } => {
  const [ref, observedAt, source] = [o.ref.trim(), o.observedAt.trim(), o.source.trim()];
  const sourceRef = o.sourceRef?.trim() || null;
  refuse(isRef(ref), "A ref is the copy's id: letters, numbers, dashes or underscores.", "bad_ref");
  refuse((OUTCOME_KINDS as readonly string[]).includes(o.kind), `A result is one of: ${OUTCOME_KINDS.join(", ")}.`, "bad_kind");
  const { value, currency } = checkValue(o);
  refuse(DAY.test(observedAt) && !Number.isNaN(Date.parse(observedAt.slice(0, 10))), "Say when it happened, like 2026-12-06.", "bad_date");
  refuse(Boolean(source) && source.length <= 60, "Say which tool or person saw it, in a few letters.", "no_source");
  refuse((sourceRef?.length ?? 0) <= 200, "The tool's id for it is too long.", "bad_source_ref");
  refuse(![ref, source, sourceRef ?? "", o.createdBy].some((v) => EMAILISH.test(v)), "Results never carry an email address. Use the tool's id for it instead.", "people_data");
  return { product: o.product, ref, asset: o.asset, kind: o.kind, value, currency, observedAt, source, sourceRef, createdBy: o.createdBy.trim() || "agent" };
};

export const createOutcomes = (db: Sql): Outcomes => ({
  record(input) {
    const o = checkOutcome(input);
    if (o.sourceRef) {
      const dup = db.one("select * from signal_outcomes where product = ? and source = ? and source_ref = ?", o.product, o.source, o.sourceRef);
      if (dup) return { outcome: toOutcome(dup), duplicate: true };
    }
    const { id } = db.run(
      "insert into signal_outcomes (product, ref, asset, kind, value, currency, observed_at, source, source_ref, created_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      o.product,
      o.ref,
      o.asset,
      o.kind,
      o.value,
      o.currency,
      o.observedAt,
      o.source,
      o.sourceRef,
      o.createdBy,
    );
    return { outcome: toOutcome(db.one("select * from signal_outcomes where id = ?", id) as Row), duplicate: false };
  },
  list(product, f = {}) {
    const where = ["product = ?"];
    const args: string[] = [product];
    if (f.ref) {
      where.push("ref = ?");
      args.push(f.ref);
    }
    if (f.since) {
      where.push("observed_at >= ?");
      args.push(f.since);
    }
    return db.all(`select * from signal_outcomes where ${where.join(" and ")} order by observed_at, id limit 20000`, ...args).map(toOutcome);
  },
  pulled(product, p) {
    const { id } = db.run("insert into signal_pulls (product, recorded, note, missing, cost_usd, ok) values (?, ?, ?, ?, ?, ?)", product, p.recorded, p.note.slice(0, 1000), JSON.stringify(p.missing), p.costUsd, p.ok ? 1 : 0);
    return toPull(db.one("select * from signal_pulls where id = ?", id) as Row);
  },
  lastPull(product) {
    const r = db.one("select * from signal_pulls where product = ? and ok = 1 order by id desc limit 1", product);
    return r ? toPull(r) : null;
  },
  pulls(product, limit = 50) {
    return db.all("select * from signal_pulls where product = ? order by id desc limit ?", product, limit).map(toPull);
  },
});
