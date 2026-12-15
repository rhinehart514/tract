// The evidence store. Records are only ever added: put() returns the existing record when the same
// content came from the same place before, and nothing here (or in the database's triggers)
// changes or deletes a row. A source's versions over time are sightings, also only added.

import { createHash } from "node:crypto";
import { normalizeEvidence, type Evidence, type EvidenceKind } from "../core/evidence.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, str, type Row, type Sql } from "../shared/sql.ts";

export interface EvidenceInput {
  kind: EvidenceKind;
  source: string;
  content: string;
  summary?: string;
  meta?: Record<string, string | null>;
  // Defaults to true: anything from outside Tract is untrusted.
  untrusted?: boolean;
  product?: string;
}

export interface Sighting {
  evidence: Evidence;
  seenAt: string;
}

export interface EvidenceStore {
  put(input: EvidenceInput): Promise<{ evidence: Evidence; created: boolean }>;
  // put(), then note that the source shows this version now (if it didn't already).
  capture(input: EvidenceInput): Promise<{ evidence: Evidence; created: boolean; changed: boolean }>;
  get(id: number): Promise<Evidence>;
  find(id: number): Promise<Evidence | null>;
  // What the source shows now, and every version it showed, newest first.
  latest(source: string, o?: { product?: string; kind?: EvidenceKind }): Promise<Sighting | null>;
  history(source: string, o?: { product?: string; kind?: EvidenceKind; limit?: number }): Promise<Sighting[]>;
  sources(o?: { product?: string; kind?: EvidenceKind }): Promise<string[]>;
}

export const hashEvidence = (content: string): string => createHash("sha256").update(normalizeEvidence(content)).digest("hex");

const now = (): string => new Date().toISOString();

const toEvidence = (r: Row): Evidence => ({
  id: num(r.id),
  hash: str(r.hash),
  kind: str(r.kind) as EvidenceKind,
  source: str(r.source),
  capturedAt: str(r.captured_at),
  content: str(r.content),
  summary: str(r.summary),
  meta: json<Record<string, string | null>>(r.meta, {}),
  untrusted: num(r.untrusted) === 1,
  product: str(r.product),
});

export const createEvidence = (db: Sql): EvidenceStore => {
  const find = async (id: number): Promise<Evidence | null> => {
    const r = await db.one("select * from evidence where id = ?", id);
    return r ? toEvidence(r) : null;
  };
  const get = async (id: number): Promise<Evidence> => {
    const e = await find(id);
    if (!e) throw new GtmError("That quote is gone. Reload to see the current list.", 404, "unknown_evidence");
    return e;
  };

  // Looking for the same record and adding it is one transaction: the same content twice at once is kept once.
  const put: EvidenceStore["put"] = (input) =>
    db.tx(async () => {
      const content = normalizeEvidence(input.content);
      const hash = hashEvidence(content);
      const product = input.product ?? "";
      const key = [product, input.kind, input.source, hash] as const;
      const same = await db.one("select * from evidence where product = ? and kind = ? and source = ? and hash = ?", ...key);
      if (same) return { evidence: toEvidence(same), created: false };
      const made = await db.one(
        "insert into evidence (hash, kind, source, captured_at, content, summary, meta, untrusted, product) values (?, ?, ?, ?, ?, ?, ?, ?, ?) returning id",
        hash,
        input.kind,
        input.source,
        now(),
        content,
        normalizeEvidence(input.summary ?? "").slice(0, 500),
        JSON.stringify(input.meta ?? {}),
        input.untrusted === false ? 0 : 1,
        product,
      );
      return { evidence: await get(num(made?.id)), created: true };
    });

  const sightings = async (source: string, o: { product?: string; kind?: EvidenceKind; limit?: number } = {}): Promise<Sighting[]> =>
    (
      await db.all(
        `select e.*, s.at as seen_at from evidence_seen s join evidence e on e.id = s.evidence_id
         where e.source = ? and e.product = ? ${o.kind ? "and e.kind = ?" : ""} order by s.id desc limit ?`,
        source,
        o.product ?? "",
        ...(o.kind ? [o.kind] : []),
        o.limit ?? 50,
      )
    ).map((r) => ({ evidence: toEvidence(r), seenAt: str(r.seen_at) }));

  return {
    put,
    capture: (input) =>
      db.tx(async () => {
        const r = await put(input);
        const last = (await sightings(input.source, { product: input.product, kind: input.kind, limit: 1 }))[0];
        const changed = last?.evidence.id !== r.evidence.id;
        if (changed) await db.run("insert into evidence_seen (evidence_id, at) values (?, ?)", r.evidence.id, now());
        return { ...r, changed };
      }),
    get,
    find,
    latest: async (source, o = {}) => (await sightings(source, { ...o, limit: 1 }))[0] ?? null,
    history: sightings,
    sources: async (o = {}) =>
      (await db.all(`select e.source from evidence_seen s join evidence e on e.id = s.evidence_id where e.product = ? ${o.kind ? "and e.kind = ?" : ""} group by e.source order by min(s.id)`, o.product ?? "", ...(o.kind ? [o.kind] : []))).map((r) => str(r.source)),
  };
};
