// Signals: things observed in the world, with evidence, each in one product, and the
// people and companies behind them (shared by every product, so history follows the
// person, not the product).

import type { EvidenceKind } from "../core/evidence.ts";
import type { Entity, EntityKind, Signal, SignalKind, SignalStatus } from "../core/types.ts";
import { GtmError, json, num, numOrNull, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";
import { createEvidence, type EvidenceStore } from "./evidence.ts";

export interface EntityInput {
  kind?: EntityKind;
  name: string;
  email?: string;
  org?: string;
  url?: string;
}

export interface SignalInput {
  product: string;
  kind?: SignalKind;
  title: string;
  evidence?: string;
  whyNow?: string;
  sourceName?: string;
  sourceUrl?: string;
  play?: string;
  strength?: number;
  observedAt?: string;
  themes?: string[];
  entity?: EntityInput;
}

const toSignal = (r: Row): Signal => ({
  id: num(r.id),
  product: str(r.product),
  kind: str(r.kind) as SignalKind,
  title: str(r.title),
  evidence: str(r.evidence),
  whyNow: str(r.why_now),
  sourceName: str(r.source_name),
  sourceUrl: strOrNull(r.source_url),
  play: strOrNull(r.play),
  strength: num(r.strength),
  observedAt: str(r.observed_at),
  themes: json<string[]>(r.themes, []),
  entityId: numOrNull(r.entity_id),
  status: str(r.status) as SignalStatus,
  truthVersion: str(r.truth_version),
  createdAt: str(r.created_at),
  evidenceId: numOrNull(r.evidence_id),
  untrusted: true,
});

// What kind of evidence a signal's words are.
const POSTS = /\/\/(?:www\.)?(?:x\.com|twitter\.com|bsky\.app|news\.ycombinator\.com|reddit\.com|linkedin\.com|threads\.net|mastodon\.)/i;
export const evidenceKindOf = (kind: SignalKind | undefined, sourceUrl?: string): EvidenceKind => {
  if (kind === "surface") return "page";
  if (kind === "person" || kind === "inbound" || kind === "community") return sourceUrl && POSTS.test(sourceUrl) ? "post" : "quote";
  return "other";
};

// A signal's words as evidence, kept as they were: the quote, or the title when nothing was quoted.
const recordOf = (evidence: EvidenceStore, i: Pick<SignalInput, "product" | "kind" | "title" | "evidence" | "sourceName" | "sourceUrl">) =>
  evidence.put({ kind: evidenceKindOf(i.kind, i.sourceUrl), source: i.sourceUrl ?? i.sourceName ?? "manual", content: i.evidence?.trim() ? i.evidence : i.title, summary: i.title, untrusted: true, product: i.product }).evidence;

const toEntity = (r: Row): Entity => ({ id: num(r.id), kind: str(r.kind) as EntityKind, name: str(r.name), email: strOrNull(r.email), org: strOrNull(r.org), url: strOrNull(r.url), ownerProduct: str(r.owner_product) });

// The same email, or the same profile URL, is the same entity.
const resolveEntity = (db: Sql, e: EntityInput, product: string): number => {
  const email = e.email?.trim().toLowerCase() || null;
  const byEmail = email ? db.one("select id from entities where email = ?", email) : undefined;
  if (byEmail) return num(byEmail.id);
  const byUrl = e.url ? db.one("select id from entities where url = ?", e.url) : undefined;
  if (byUrl) {
    if (email) db.run("update entities set email = ? where id = ? and email is null", email, num(byUrl.id));
    return num(byUrl.id);
  }
  return db.run("insert into entities (kind, name, email, org, url, owner_product) values (?, ?, ?, ?, ?, ?)", e.kind ?? "person", e.name, email, e.org ?? null, e.url ?? null, product).id;
};

export const createSignals = (db: Sql, evidence: EvidenceStore = createEvidence(db)) => {
  // Signals from before evidence get their record once.
  db.tx(() => {
    for (const s of db.all("select * from signals where evidence_id is null").map(toSignal)) {
      const e = recordOf(evidence, { product: s.product, kind: s.kind, title: s.title, evidence: s.evidence, sourceName: s.sourceName, sourceUrl: s.sourceUrl ?? undefined });
      db.run("update signals set evidence_id = ? where id = ?", e.id, s.id);
    }
  });
  const signal = (id: number): Signal => {
    const r = db.one("select * from signals where id = ?", id);
    if (!r) throw new GtmError(`No signal ${id}.`, 404, "unknown_signal");
    return toSignal(r);
  };
  return {
    // What was said, kept as it was: each signal points at its record.
    evidence,
    signal,
    // `version`: the truth version it was seen against. Duplicates by source URL are ignored.
    add(input: SignalInput, version: string): { signal: Signal; created: boolean } {
      const dup = input.sourceUrl ? db.one("select * from signals where product = ? and source_url = ?", input.product, input.sourceUrl) : undefined;
      if (dup) return { signal: toSignal(dup), created: false };
      // The same words from the same place are one record, and one signal.
      const record = recordOf(evidence, input);
      const same = db.one("select * from signals where product = ? and evidence_id = ?", input.product, record.id);
      if (same) return { signal: toSignal(same), created: false };
      const themes = [...new Set((input.themes ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 6);
      const id = db.run(
        `insert into signals (product, kind, title, evidence, why_now, source_name, source_url, play, strength, observed_at, themes, entity_id, truth_version, evidence_id)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, coalesce(?, datetime('now')), ?, ?, ?, ?)`,
        input.product,
        input.kind ?? "person",
        input.title,
        input.evidence ?? "",
        input.whyNow ?? "",
        input.sourceName ?? "manual",
        input.sourceUrl ?? null,
        input.play ?? null,
        Math.max(0, Math.min(100, Math.round(input.strength ?? 50))),
        input.observedAt ?? null,
        JSON.stringify(themes),
        input.entity ? resolveEntity(db, input.entity, input.product) : null,
        version,
        record.id,
      ).id;
      return { signal: signal(id), created: true };
    },
    signals(f: { product?: string; status?: SignalStatus } = {}): Signal[] {
      const where = [f.product && "product = ?", f.status && "status = ?"].filter(Boolean).join(" and ");
      const args = [f.product, f.status].filter((a): a is string => Boolean(a));
      return db.all(`select * from signals ${where ? `where ${where}` : ""} order by strength desc, observed_at desc limit 2000`, ...args).map(toSignal);
    },
    // Each dismissal is a click with its reason; returns how many times this product has dismissed for it.
    dismiss(ids: number[], reason: string): { signals: Signal[]; times: number } {
      const signals = ids.map((id) => {
        const s = signal(id);
        db.run("update signals set status = 'dismissed' where id = ?", id);
        db.run("insert into clicks (product, target, action, reason) values (?, ?, 'dismiss', ?)", s.product, `signal:${id}`, reason);
        return signal(id);
      });
      const product = signals[0]?.product ?? "";
      return { signals, times: num(db.one("select count(*) as c from clicks where product = ? and action = 'dismiss' and reason = ?", product, reason)?.c) };
    },
    reopen(id: number): Signal {
      db.run("update signals set status = 'open' where id = ?", id);
      return signal(id);
    },
    // Only open signals move: one already answered or dismissed stays as it is.
    setStatus: (ids: number[], status: SignalStatus) => {
      for (const id of ids) db.run("update signals set status = ? where id = ? and status = 'open'", status, id);
    },
    entities: () => db.all("select * from entities").map(toEntity),
  };
};

export type Signals = ReturnType<typeof createSignals>;
