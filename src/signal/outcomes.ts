// Outcomes: results that came back from the world by ref (docs/adr/0005, 0014). Agents with a
// person's read-only tools, or the person by hand, record them; the same result from the same
// tool is kept once. Storing what happened isn't sending. No people: never a name or an email.

import { MONEY_KINDS, OUTCOME_KINDS, type Outcome, type OutcomeKind } from "../core/outcomes.ts";
import { isRef } from "../core/ref.ts";
import { GtmError } from "../shared/errors.ts";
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
  // The tool's own anonymous id for who or what it's about (a visitor id, a subscription id).
  key?: string | null;
  // A tool's own event by name, when the bet counts one.
  event?: string | null;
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
  // Throws what `record` would refuse it for.
  check(o: OutcomeInput): void;
  record(o: OutcomeInput): Promise<{ outcome: Outcome; duplicate: boolean }>;
  list(product: string, o?: { ref?: string; since?: string }): Promise<Outcome[]>;
  // When results were last pulled for a product, and how it went.
  pulled(product: string, p: Omit<Pull, "id" | "at" | "product">): Promise<Pull>;
  lastPull(product: string): Promise<Pull | null>;
  // The latest pulls, worked or not, newest first: what the schedule and the daily ceiling read.
  pulls(product: string, limit?: number): Promise<Pull[]>;
  // Which person or company a result was, when the tool said who. Kept apart from the result,
  // which stays free of people; tying it again to the same one is a no-op.
  tie(outcome: number, entity: number): Promise<void>;
  // Every tied result for a product: outcome id to entity id.
  whose(product: string): Promise<Map<number, number>>;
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
  key: r.key === null || r.key === undefined ? null : str(r.key),
  event: r.event === null || r.event === undefined ? null : str(r.event),
  createdBy: str(r.created_by),
  createdAt: str(r.created_at),
});

const toPull = (r: Row): Pull => ({ id: num(r.id), product: str(r.product), at: str(r.at), recorded: num(r.recorded), note: str(r.note), missing: JSON.parse(str(r.missing) || "[]") as string[], costUsd: r.cost_usd === null ? null : num(r.cost_usd), ok: num(r.ok) === 1 });

// Checked at the door, so nothing about a person gets in and a bad row never lands.
export const checkOutcome = (o: OutcomeInput): Required<Omit<OutcomeInput, "asset">> & { asset: string | null } => {
  const ref = o.ref.trim();
  if (!isRef(ref)) throw new GtmError("A ref is the copy's id: letters, numbers, dashes or underscores.", 400, "bad_ref");
  if (!(OUTCOME_KINDS as readonly string[]).includes(o.kind)) throw new GtmError(`A result is one of: ${OUTCOME_KINDS.join(", ")}.`, 400, "bad_kind");
  const value = o.value ?? 1;
  if (!Number.isFinite(value) || value <= 0) throw new GtmError("A result's value is a count or an amount above zero.", 400, "bad_value");
  const currency = o.currency?.trim() ? o.currency.trim().toUpperCase() : null;
  if (currency && !/^[A-Z]{3}$/.test(currency)) throw new GtmError("A currency is its three-letter code, like USD.", 400, "bad_currency");
  if (currency && !MONEY_KINDS.includes(o.kind)) throw new GtmError("Only a payment or a donation has an amount of money.", 400, "bad_currency");
  if (!currency && !Number.isInteger(value)) throw new GtmError("A count is a whole number. For money, give the currency.", 400, "bad_value");
  const observedAt = o.observedAt.trim();
  if (!DAY.test(observedAt) || Number.isNaN(Date.parse(observedAt.slice(0, 10)))) throw new GtmError("Say when it happened, like 2026-12-06.", 400, "bad_date");
  // A day ahead is allowed for time zones; later than that hasn't happened yet.
  if (Date.parse(observedAt.slice(0, 10)) > Date.now() + 86_400_000) throw new GtmError(`${observedAt.slice(0, 10)} hasn't happened yet. Record a result once it came back, on the day it did.`, 400, "future_date");
  const source = o.source.trim();
  if (!source || source.length > 60) throw new GtmError("Say which tool or person saw it, in a few letters.", 400, "no_source");
  const sourceRef = o.sourceRef?.trim() || null;
  if (sourceRef && sourceRef.length > 200) throw new GtmError("The tool's id for it is too long.", 400, "bad_source_ref");
  const key = o.key?.trim() || null;
  if (key && key.length > 200) throw new GtmError("The tool's id for who it was is too long.", 400, "bad_key");
  const event = o.event?.trim() || null;
  if (event && !/^[A-Za-z0-9_.:$ -]{1,80}$/.test(event)) throw new GtmError("An event is its name in the tool, like saved_search.", 400, "bad_event");
  for (const v of [ref, source, sourceRef ?? "", key ?? "", o.createdBy]) if (EMAILISH.test(v)) throw new GtmError("Results never carry an email address. Use the tool's id for it instead.", 400, "people_data");
  return { product: o.product, ref, asset: o.asset, kind: o.kind, value, currency, observedAt, source, sourceRef, key, event, createdBy: o.createdBy.trim() || "agent" };
};

// What a person pressed ("They paid") rather than a tool showed. Its own id starts with this.
export const BY_HAND = "heard ";
// The same payment, told by the person and by the tool that took it, is this many days apart at most.
const SAME_DAYS = 7;
const apart = (a: string, b: string): number => Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86_400_000;

export const createOutcomes = (db: Sql): Outcomes => ({
  check: (o) => void checkOutcome(o),
  record(input) {
    const o = checkOutcome(input);
    // The same result twice at once is kept once: looking and adding are one transaction.
    return db.tx(async () => {
      if (o.sourceRef) {
        const dup = await db.one("select * from signal_outcomes where product = ? and source = ? and source_ref = ?", o.product, o.source, o.sourceRef);
        if (dup) return { outcome: toOutcome(dup), duplicate: true };
      }
      // One payment is one result, whichever of the two told of it first. The tool's own details win.
      if (MONEY_KINDS.includes(o.kind) && o.sourceRef) {
        const hand = o.source === "you" && o.sourceRef.startsWith(BY_HAND);
        const same = (await db.all("select * from signal_outcomes where product = ? and ref = ? and kind = ? order by id", o.product, o.ref, o.kind))
          .map(toOutcome)
          .filter((x) => (x.source === "you" && (x.sourceRef ?? "").startsWith(BY_HAND)) !== hand && (hand ? x.sourceRef !== null : true) && apart(x.observedAt, o.observedAt) <= SAME_DAYS)
          // "They paid" with no amount is whatever the tool says it was.
          .filter((x) => ((byHand) => byHand.currency === null || (x.currency === o.currency && x.value === o.value))(hand ? o : x))
          .sort((a, b) => apart(a.observedAt, o.observedAt) - apart(b.observedAt, o.observedAt) || a.id - b.id)[0];
        if (same && hand) return { outcome: same, duplicate: true };
        if (same) {
          const now = await db.one("update signal_outcomes set value = ?, currency = ?, observed_at = ?, source = ?, source_ref = ?, key = ?, event = ? where id = ? returning *", o.value, o.currency, o.observedAt, o.source, o.sourceRef, o.key, o.event, same.id);
          return { outcome: toOutcome(now as Row), duplicate: true };
        }
      }
      const made = await db.one(
        "insert into signal_outcomes (product, ref, asset, kind, value, currency, observed_at, source, source_ref, key, event, created_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning *",
        o.product,
        o.ref,
        o.asset,
        o.kind,
        o.value,
        o.currency,
        o.observedAt,
        o.source,
        o.sourceRef,
        o.key,
        o.event,
        o.createdBy,
      );
      return { outcome: toOutcome(made as Row), duplicate: false };
    });
  },
  async list(product, f = {}) {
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
    return (await db.all(`select * from signal_outcomes where ${where.join(" and ")} order by observed_at, id limit 20000`, ...args)).map(toOutcome);
  },
  async pulled(product, p) {
    const made = await db.one("insert into signal_pulls (product, recorded, note, missing, cost_usd, ok) values (?, ?, ?, ?, ?, ?) returning *", product, p.recorded, p.note.slice(0, 1000), JSON.stringify(p.missing), p.costUsd, p.ok ? 1 : 0);
    return toPull(made as Row);
  },
  async lastPull(product) {
    const r = await db.one("select * from signal_pulls where product = ? and ok = 1 order by id desc limit 1", product);
    return r ? toPull(r) : null;
  },
  async pulls(product, limit = 50) {
    return (await db.all("select * from signal_pulls where product = ? order by id desc limit ?", product, limit)).map(toPull);
  },
  async tie(outcome, entity) {
    await db.run("insert into signal_outcome_people (outcome, entity) values (?, ?) on conflict (outcome) do update set entity = excluded.entity", outcome, entity);
  },
  async whose(product) {
    const rows = await db.all("select p.outcome, p.entity from signal_outcome_people p join signal_outcomes o on o.id = p.outcome where o.product = ?", product);
    return new Map(rows.map((r) => [num(r.outcome), num(r.entity)]));
  },
});
