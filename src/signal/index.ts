// Live Signal: reality outside the repo. Signals (things observed), entities,
// buyer objections, market snapshots and results all come in here through
// narrow inbound adapters, and changes leave as domain events.

import { frameIdOf, refOf } from "../core/ref.ts";
import { territoryOf, TERRITORIES } from "../core/territories.ts";
import type { BuyerSignal, Entity, FunnelStep, MarketSnapshot, Objection, Offer, Result, ResultKind, Signal, SignalStatus, TerritoryResult } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { num, numOrNull, str, type Row, type Sql } from "../shared/sql.ts";
import { resolveEntity, toEntity, type EntityInput } from "./entities.ts";
import { diff, extract, fetchPage, hashOf, toSnapshot, type Extract } from "./market.ts";
import { clamp, cleanThemes, toSignal, type SignalInput } from "./signals.ts";
import { runFind, type FindResult } from "./sources/find.ts";

export interface FrameRef {
  id: number;
  product: string;
  truthVersion: string;
  entityId: number | null;
  signalIds: number[];
}

// What Live Signal needs from the other contexts, and nothing more.
export interface SignalPorts {
  offer(product: string): Offer;
  // The frame a ref points at, if any.
  frameForRef(ref: string): FrameRef | null;
  liveFrames(product?: string): FrameRef[];
  logRun(product: string, agent: string, inputs: string[], outputs: string[]): void;
}

export interface LiveSignal {
  addSignal(input: SignalInput): { signal: Signal; created: boolean };
  signal(id: number): Signal;
  signals(filter?: { product?: string; status?: SignalStatus }): Signal[];
  tag(ids: number[], themes: string[]): Signal[];
  dismiss(ids: number[], reason: string): Signal[];
  reopen(id: number): Signal;
  setStatus(ids: number[], status: SignalStatus): void;

  entity(id: number): Entity | null;
  resolveEntity(e: EntityInput, product: string): number;
  entities(): Entity[];

  recordBuyerSignal(b: Omit<BuyerSignal, "id" | "at" | "offerVersion">): BuyerSignal;
  buyerSignals(product?: string): BuyerSignal[];

  captureMarket(product: string, url: string): Promise<MarketSnapshot>;
  snapshots(product?: string): MarketSnapshot[];

  recordResult(r: { ref: string; kind: ResultKind; value?: number; source: string; at?: string; quote?: string }): Result;
  funnel(frameId: number): FunnelStep;
  territoryResults(product?: string): TerritoryResult[];
  checkConversions(product: string): void;

  find(product: string): Promise<FindResult>;
}

const toResult = (r: Row): Result => ({
  id: num(r.id),
  ref: str(r.ref),
  frameId: numOrNull(r.frame_id),
  product: str(r.product),
  kind: str(r.kind) as ResultKind,
  value: num(r.value),
  source: str(r.source),
  at: str(r.at),
});

const toBuyer = (r: Row): BuyerSignal => ({
  id: num(r.id),
  product: str(r.product),
  entityId: numOrNull(r.entity_id),
  frameId: numOrNull(r.frame_id),
  source: str(r.source) as BuyerSignal["source"],
  quote: str(r.quote),
  category: str(r.category) as Objection,
  offerVersion: str(r.offer_version),
  at: str(r.at),
});

// A rough first read of what an objection is about. People and agents can recategorise.
export const categorize = (quote: string): Objection => {
  const q = quote.toLowerCase();
  if (/(price|pricing|cost|expensive|budget|afford|cheaper)/.test(q)) return "price";
  if (/(trust|secure|security|risk|safe|privacy|who are you|never heard)/.test(q)) return "trust";
  if (/(does it|can it|support|integrat|missing|wish it|feature)/.test(q)) return "missing_feature";
  if (/(not now|later|next quarter|busy|timing)/.test(q)) return "timing";
  if (/(confus|not sure what|unclear|what does|don't get)/.test(q)) return "unclear";
  return "other";
};

const SPIKE = 3;
const SPIKE_DAYS = 14;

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

  const recordBuyerSignal: LiveSignal["recordBuyerSignal"] = (b) => {
    const version = ports.offer(b.product).version;
    const id = db.run(
      "insert into buyer_signals (product, entity_id, frame_id, source, quote, category, offer_version) values (?, ?, ?, ?, ?, ?, ?)",
      b.product,
      b.entityId,
      b.frameId,
      b.source,
      b.quote,
      b.category,
      version,
    ).id;
    const recent = num(db.one(`select count(*) as c from buyer_signals where product = ? and category = ? and at > datetime('now', '-${SPIKE_DAYS} days')`, b.product, b.category)?.c);
    if (recent === SPIKE) events.emit({ type: "ObjectionSpiked", product: b.product, category: b.category, count: recent });
    return toBuyer(db.one("select * from buyer_signals where id = ?", id) as Row);
  };

  // Results for one frame, optionally inside a window of days ending `endDaysAgo` ago.
  const counts = (frameId: number, fromDaysAgo?: number, toDaysAgo = 0) => {
    const where = fromDaysAgo === undefined ? "" : `and at > datetime('now', '-${fromDaysAgo} days') and at <= datetime('now', '-${toDaysAgo} days')`;
    const c = (k: ResultKind) => num(db.one(`select count(*) as c from results where frame_id = ? and kind = ? ${where}`, frameId, k)?.c);
    return {
      visits: c("visit"),
      replies: c("reply"),
      calls: c("call"),
      signups: c("signup"),
      paid: c("paid"),
      revenue: num(db.one(`select coalesce(sum(value), 0) as v from results where frame_id = ? and kind = 'paid' ${where}`, frameId)?.v),
    };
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
    tag: (ids, themes) =>
      ids.map((id) => {
        const s = signal(id);
        db.run("update signals set themes = ? where id = ?", JSON.stringify(cleanThemes([...s.themes, ...themes])), id);
        return signal(id);
      }),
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

    recordBuyerSignal,
    buyerSignals: (product) => (product ? db.all("select * from buyer_signals where product = ? order by id desc", product) : db.all("select * from buyer_signals order by id desc")).map(toBuyer),

    async captureMarket(product, url) {
      ports.offer(product);
      const now = extract(await fetchPage(url));
      const lastRow = db.one("select * from market_snapshots where product = ? and url = ? order by id desc limit 1", product, url);
      const last = lastRow ? toSnapshot(lastRow) : null;
      const before: Extract | null = last ? { title: last.title, headline: last.headline, description: last.description, prices: last.prices, claims: last.claims } : null;
      const hash = hashOf(now);
      if (lastRow && str(lastRow.text_hash) === hash) return toSnapshot(lastRow);
      const changes = diff(before, now);
      const id = db.run(
        "insert into market_snapshots (product, url, title, headline, description, prices, claims, text_hash, diff) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        product,
        url,
        now.title,
        now.headline,
        now.description,
        JSON.stringify(now.prices),
        JSON.stringify(now.claims),
        hash,
        JSON.stringify(changes),
      ).id;
      if (changes.length) events.emit({ type: "CompetitorShifted", product, url, snapshotId: id, changes: changes.length });
      return toSnapshot(db.one("select * from market_snapshots where id = ?", id) as Row);
    },
    // The latest snapshot per URL.
    snapshots: (product) =>
      db
        .all(
          `select s.* from market_snapshots s join (select url, product, max(id) as id from market_snapshots group by url, product) l on l.id = s.id ${product ? "where s.product = ?" : ""} order by s.id desc`,
          ...(product ? [product] : []),
        )
        .map(toSnapshot),

    recordResult(r) {
      const frame = ports.frameForRef(r.ref);
      if (!frame) throw new GtmError(`No frame for ref "${r.ref}".`, 404, "unknown_ref");
      if (frameIdOf(r.ref) === null) throw new GtmError("Bad ref.", 400, "bad_ref");
      const id = db.run(
        "insert into results (ref, frame_id, product, kind, value, source, at) values (?, ?, ?, ?, ?, ?, coalesce(?, datetime('now')))",
        r.ref,
        frame.id,
        frame.product,
        r.kind,
        r.value ?? 0,
        r.source,
        r.at ?? null,
      ).id;
      if (r.kind === "reply" && frame.entityId !== null) events.emit({ type: "ProspectReplied", product: frame.product, entityId: frame.entityId, frameId: frame.id, quote: r.quote ?? null });
      return toResult(db.one("select * from results where id = ?", id) as Row);
    },

    funnel(frameId) {
      const frame = ports.frameForRef(refOf(frameId));
      const c = counts(frameId);
      return {
        frameId,
        product: frame?.product ?? "",
        offerVersion: frame?.truthVersion ?? "",
        visits: c.visits,
        replies: c.replies,
        calls: c.calls,
        conversions: c.signups + c.paid,
        revenue: c.revenue,
        dropOffRate: c.visits ? 1 - (c.signups + c.paid) / c.visits : null,
      };
    },

    // Results rolled up by the territory of the signals each delivered frame answered.
    territoryResults(product) {
      const by = new Map<string, TerritoryResult>(TERRITORIES.map((t) => [t.id, { territory: t.id, sent: 0, replies: 0, calls: 0, signups: 0, revenue: 0 }]));
      for (const f of ports.liveFrames(product)) {
        const first = f.signalIds[0];
        const kind = first === undefined ? null : db.one("select kind from signals where id = ?", first)?.kind;
        const t = by.get(kind ? territoryOf(str(kind) as Signal["kind"]).id : "out");
        if (!t) continue;
        const c = counts(f.id);
        t.sent += 1;
        t.replies += c.replies;
        t.calls += c.calls;
        t.signups += c.signups;
        t.revenue += c.revenue;
      }
      return [...by.values()];
    },

    // Compares the last 7 days with the 7 before for each live frame with traffic.
    // If visitors still sign up but stop paying, the offer is the problem; if they
    // stop signing up, the copy is.
    checkConversions(product) {
      for (const f of ports.liveFrames(product)) {
        const id = f.id;
        const prev = counts(id, 14, 7);
        const cur = counts(id, 7, 0);
        if (prev.visits < 20 || cur.visits < 20) continue;
        const rate = (x: typeof prev) => (x.signups + x.paid) / x.visits;
        if (rate(prev) === 0 || rate(cur) >= rate(prev) * 0.6) continue;
        const signupHeld = cur.signups / cur.visits >= (prev.signups / prev.visits) * 0.8;
        events.emit({ type: "ConversionDropped", product, frameId: id, before: rate(prev), after: rate(cur), diagnosis: signupHeld ? "offer" : "copy" });
      }
    },

    find: async (product) => runFind(ports.offer(product), (s) => {
      const r = addSignal(s);
      return { id: r.signal.id, created: r.created };
    }, (inputs, outputs) => ports.logRun(product, "find", inputs, outputs)),
  };
};
