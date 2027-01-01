// Live Signal: reality outside the repo. Signals (things observed) and the people and
// companies behind them come in here, and changes leave as domain events.

import { localDay } from "../core/dates.ts";
import type { Entity, Offer, Signal, SignalStatus } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { num, type Sql } from "../shared/sql.ts";
import { resolveEntity, toEntity, type EntityInput } from "./entities.ts";
import { createEvidence, type EvidenceStore } from "./evidence.ts";
import { clamp, cleanThemes, evidenceKindOf, toSignal, type SignalInput } from "./signals.ts";

// What Live Signal needs from the other contexts, and nothing more.
export interface SignalPorts {
  offer(product: string): Promise<Offer>;
}

export interface LiveSignal {
  // What was said, kept as it was: each signal points at its record.
  evidence: EvidenceStore;
  addSignal(input: SignalInput): Promise<{ signal: Signal; created: boolean }>;
  signal(id: number): Promise<Signal>;
  // `since`: only the ones kept at or after this time (UTC, "2026-12-28 14:03:00").
  // `newest`: that many, latest kept first, so a late one is never cut off by stronger old ones.
  signals(filter?: { product?: string; status?: SignalStatus; since?: string; newest?: number }): Promise<Signal[]>;
  dismiss(ids: number[], reason: string): Promise<Signal[]>;
  reopen(id: number): Promise<Signal>;
  setStatus(ids: number[], status: SignalStatus): Promise<void>;

  entity(id: number): Promise<Entity | null>;
  resolveEntity(e: EntityInput, product: string): Promise<number>;
  entities(): Promise<Entity[]>;
}

// A signal's words as evidence: the quote, or the title when nothing was quoted.
const recordOf = async (evidence: EvidenceStore, i: Pick<SignalInput, "product" | "kind" | "title" | "evidence" | "sourceName" | "sourceUrl">) =>
  (
    await evidence.put({
      kind: evidenceKindOf(i.kind, i.sourceUrl),
      source: i.sourceUrl ?? i.sourceName ?? "manual",
      content: i.evidence?.trim() ? i.evidence : i.title,
      summary: i.title,
      untrusted: true,
      product: i.product,
    })
  ).evidence;

// Signals from before evidence get their record once (run when the app starts).
export const backfillSignalEvidence = (db: Sql, evidence: EvidenceStore): Promise<void> =>
  db.tx(async () => {
    for (const r of await db.all("select * from signals where evidence_id is null order by id")) {
      const s = toSignal(r);
      const e = await recordOf(evidence, { product: s.product, kind: s.kind, title: s.title, evidence: s.evidence, sourceName: s.sourceName, sourceUrl: s.sourceUrl ?? undefined });
      await db.run("update signals set evidence_id = ? where id = ?", e.id, s.id);
    }
  });

export const createLiveSignal = (db: Sql, events: EventBus, ports: SignalPorts, evidence: EvidenceStore = createEvidence(db)): LiveSignal => {
  const signal = async (id: number): Promise<Signal> => {
    const r = await db.one("select * from signals where id = ?", id);
    if (!r) throw new GtmError(`No signal ${id}.`, 404, "unknown_signal");
    return toSignal(r);
  };

  const addSignal: LiveSignal["addSignal"] = async (input) => {
    const offer = await ports.offer(input.product);
    // Looking for the same signal and adding it are one transaction: the same find twice at once is one signal.
    return db.tx(async () => {
      if (input.sourceUrl) {
        const dup = await db.one("select * from signals where product = ? and source_url = ?", input.product, input.sourceUrl);
        if (dup) return { signal: toSignal(dup), created: false };
      }
      // The same words from the same place are one record, and one signal.
      const record = await recordOf(evidence, input);
      const same = await db.one("select * from signals where product = ? and evidence_id = ?", input.product, record.id);
      if (same) return { signal: toSignal(same), created: false };
      const entityId = input.entity ? await resolveEntity(db, input.entity, input.product, input.sourceUrl) : null;
      const made = await db.one(
        `insert into signals (product, kind, title, evidence, why_now, source_name, source_url, play, strength, observed_at, themes, entity_id, truth_version, evidence_id)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning id`,
        input.product,
        input.kind ?? "person",
        input.title,
        input.evidence ?? "",
        input.whyNow ?? "",
        input.sourceName ?? "manual",
        input.sourceUrl ?? null,
        input.play ?? null,
        clamp(input.strength, 50),
        input.observedAt ?? localDay(),
        JSON.stringify(cleanThemes(input.themes)),
        entityId,
        offer.version,
        record.id,
      );
      return { signal: await signal(num(made?.id)), created: true };
    });
  };

  return {
    evidence,
    addSignal,
    signal,
    signals: async (f = {}) => {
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
      if (f.since) {
        where.push("created_at >= ?");
        args.push(f.since);
      }
      return (await db.all(`select * from signals ${where.length ? `where ${where.join(" and ")}` : ""} order by ${f.newest ? `created_at desc, id desc limit ${Math.floor(f.newest)}` : "strength desc, observed_at desc, id limit 2000"}`, ...args)).map(toSignal);
    },
    // One transaction: every signal is found first, so an unknown id writes nothing. A signal counts
    // once toward its reason however often it's dismissed, so "Dismissed 3 times" means 3 signals.
    async dismiss(ids, reason) {
      const unique = [...new Set(ids)];
      const distinct = async (product: string) => num((await db.one("select count(distinct target) as c from clicks where product = ? and action = 'dismiss' and reason = ?", product, reason))?.c);
      const { out, before, after } = await db.tx(async () => {
        const found = [];
        for (const id of unique) found.push(await signal(id));
        const product = found[0]?.product;
        const was = product ? await distinct(product) : 0;
        for (const s of found) {
          await db.run("update signals set status = 'dismissed' where id = ?", s.id);
          const seen = await db.one("select 1 as x from clicks where product = ? and target = ? and action = 'dismiss' and reason = ?", s.product, `signal:${s.id}`, reason);
          if (!seen) await db.run("insert into clicks (product, target, action, reason) values (?, ?, 'dismiss', ?)", s.product, `signal:${s.id}`, reason);
        }
        const out: Signal[] = [];
        for (const s of found) out.push(await signal(s.id));
        return { out, before: was, after: product ? await distinct(product) : 0 };
      });
      const product = out[0]?.product;
      if (product && after >= 3 && before < 3) await events.emit({ type: "SignalsDismissed", product, reason, count: after });
      return out;
    },
    async reopen(id) {
      await db.run("update signals set status = 'open' where id = ?", id);
      return signal(id);
    },
    async setStatus(ids, status) {
      for (const id of ids) await db.run("update signals set status = ? where id = ? and status = 'open'", status, id);
    },

    entity: async (id) => {
      const r = await db.one("select * from entities where id = ?", id);
      return r ? toEntity(r) : null;
    },
    resolveEntity: (e, product) => resolveEntity(db, e, product),
    entities: async () => (await db.all("select * from entities order by id")).map(toEntity),
  };
};
