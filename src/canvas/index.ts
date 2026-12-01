// Strategy Canvas: frames (units of channel content), the invariants that keep
// them honest, and coherence alerts. A frame cannot be staged while a claim it
// uses is unverified, or while it breaks a hard channel limit, unless a person
// overrides with a reason.

import { approvalHashOf } from "./approval.ts";
import { CHANNEL_DEFS, type FrameText } from "../core/channels.ts";
import { checkFrame, type Verdict } from "../core/checks.ts";
import { refOf } from "../core/ref.ts";
import type { AlertKind, ChannelId, CoherenceAlert, Frame, FrameStatus, MarketSnapshot, Note, Offer, Outcome, Signal } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, numOrNull, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";
import { coherence } from "./coherence.ts";

export interface CanvasPorts {
  offer(product: string): Offer;
  signal(id: number): Signal;
  snapshots(product: string): MarketSnapshot[];
  // Execution's reservation for one-to-one frames: throws with the reason if refused.
  reserve(entityId: number, product: string, channel: ChannelId, frameId: number): void;
  release(frameId: number): void;
  firstTouch(entityId: number | null): boolean;
}

export interface StrategyCanvas {
  draft(signalIds: number[], channel: ChannelId, by: "you" | "agent", audience?: string): Frame;
  edit(id: number, patch: Partial<FrameText> & { audience?: string }): Frame;
  frame(id: number): Frame;
  frames(filter?: { product?: string; status?: FrameStatus }): Frame[];
  verdict(id: number): Verdict;
  // Invariant gate: draft -> staged.
  stage(id: number, override?: string): Frame;
  // Called by Execution once a person approved the batch the frame is in.
  approve(id: number): Frame;
  markLive(id: number): Frame;
  archive(id: number, why: string): Frame;
  setOutcome(id: number, outcome: Outcome): Frame;
  discard(id: number): void;
  addNote(id: number, author: Note["author"], kind: Note["kind"], body: string): Note;
  notes(id: number): Note[];
  textOf(id: number): FrameText;

  checkCoherence(product: string): CoherenceAlert[];
  raise(product: string, kind: AlertKind, key: string, severity: CoherenceAlert["severity"], message: string, refs: string[]): void;
  alerts(product?: string): CoherenceAlert[];
}

const toFrame = (r: Row, signalIds: number[]): Frame => ({
  id: num(r.id),
  ref: refOf(num(r.id)),
  product: str(r.product),
  channel: str(r.channel) as ChannelId,
  audience: str(r.audience) || "default",
  status: str(r.status) as FrameStatus,
  title: str(r.title),
  to: str(r.recipient),
  subject: str(r.subject),
  body: str(r.body),
  signalIds,
  entityId: numOrNull(r.entity_id),
  approvedHash: strOrNull(r.approved_hash),
  approvedAt: strOrNull(r.approved_at),
  sentAt: strOrNull(r.sent_at),
  outcome: strOrNull(r.outcome) as Outcome | null,
  overrideReason: strOrNull(r.override_reason),
  truthVersion: str(r.truth_version),
  createdAt: str(r.created_at),
  updatedAt: str(r.updated_at),
});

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

// Kinds the coherence check recomputes from scratch; the others come from events.
const DERIVED: AlertKind[] = ["promise_vs_product", "cross_channel_drift", "category_overlap"];

export const createCanvas = (db: Sql, ports: CanvasPorts): StrategyCanvas => {
  const signalIdsOf = (id: number) => db.all("select signal_id from frame_signals where frame_id = ? order by signal_id", id).map((r) => num(r.signal_id));
  const frame = (id: number): Frame => {
    const r = db.one("select * from frames where id = ?", id);
    if (!r) throw new GtmError(`No frame ${id}.`, 404, "unknown_frame");
    return toFrame(r, signalIdsOf(id));
  };
  const textOf = (f: Frame): FrameText => ({ to: f.to, subject: f.subject, title: f.title, body: f.body });
  const setStatus = (id: number, status: FrameStatus, extra = "") => db.run(`update frames set status = ?, updated_at = datetime('now') ${extra} where id = ?`, status, id);

  const verdict = (id: number): Verdict => {
    const f = frame(id);
    const offer = ports.offer(f.product);
    const evidence = f.signalIds.flatMap((s) => {
      const sig = ports.signal(s);
      return [sig.evidence, sig.whyNow, sig.title];
    });
    return checkFrame(textOf(f), { channel: f.channel, audience: f.audience, claims: offer.claims, rules: offer.rules, evidence, firstTouch: ports.firstTouch(f.entityId) });
  };

  const raise: StrategyCanvas["raise"] = (product, kind, key, severity, message, refs) => {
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
  };

  return {
    draft(signalIds, channel, by, audience = "default") {
      if (!CHANNEL_DEFS[channel]) throw new GtmError(`Unknown channel "${channel}".`, 400, "unknown_channel");
      if (signalIds.length === 0) throw new GtmError("Pick at least one find.", 400, "no_signals");
      const signals = signalIds.map((id) => ports.signal(id));
      const products = new Set(signals.map((s) => s.product));
      if (products.size > 1) throw new GtmError("A frame speaks for one product.", 400, "mixed_products");
      const product = signals[0]?.product ?? "";
      const offer = ports.offer(product);
      if (!offer.audiences.some((a) => a.id === audience)) throw new GtmError(`No audience "${audience}" in gtm.md.`, 400, "unknown_audience");
      const ch = CHANNEL_DEFS[channel];
      const entities = [...new Set(signals.map((s) => s.entityId).filter((x): x is number => x !== null))];
      const entityId = ch.oneToOne && entities.length === 1 ? (entities[0] ?? null) : null;
      return db.tx(() => {
        const id = db.run(
          "insert into frames (product, channel, audience, title, entity_id, truth_version) values (?, ?, ?, ?, ?, ?)",
          product,
          channel,
          audience,
          channel === "listing" || channel === "hero" ? offer.name : "",
          entityId,
          offer.version,
        ).id;
        for (const s of signalIds) db.run("insert or ignore into frame_signals (frame_id, signal_id) values (?, ?)", id, s);
        // One-to-one frames hold their entity: no other frame, product or agent can start one.
        if (entityId !== null) ports.reserve(entityId, product, channel, id);
        db.run("insert into clicks (product, target, action, reason) values (?, ?, 'draft', ?)", product, `frame:${id}`, by);
        return frame(id);
      });
    },

    edit(id, patch) {
      const f = frame(id);
      if (f.status === "live" || f.status === "archived") throw new GtmError("This frame is out. Start a new one.", 409, "frame_closed");
      const next = { ...textOf(f), ...patch };
      if (patch.audience !== undefined && !ports.offer(f.product).audiences.some((a) => a.id === patch.audience)) throw new GtmError(`No audience "${patch.audience}".`, 400, "unknown_audience");
      // Any change to the text voids approval and sends the frame back to draft.
      const unchanged = f.approvedHash !== null && f.approvedHash === approvalHashOf(f.channel, next);
      db.run(
        `update frames set recipient = ?, subject = ?, title = ?, body = ?, audience = ?, approved_hash = ?, approved_at = ?, status = ?, updated_at = datetime('now') where id = ?`,
        next.to.trim(),
        next.subject,
        next.title,
        next.body,
        patch.audience ?? f.audience,
        unchanged ? f.approvedHash : null,
        unchanged ? f.approvedAt : null,
        unchanged ? f.status : "draft",
        id,
      );
      return frame(id);
    },

    frame,
    frames: (filter = {}) => {
      const where: string[] = [];
      const args: string[] = [];
      if (filter.product) {
        where.push("product = ?");
        args.push(filter.product);
      }
      if (filter.status) {
        where.push("status = ?");
        args.push(filter.status);
      }
      return db.all(`select * from frames ${where.length ? `where ${where.join(" and ")}` : ""} order by updated_at desc`, ...args).map((r) => toFrame(r, signalIdsOf(num(r.id))));
    },
    verdict,

    stage(id, override) {
      const f = frame(id);
      if (f.status !== "draft" && f.status !== "staged") throw new GtmError("Only drafts can be staged.", 409, "not_draft");
      const ch = CHANNEL_DEFS[f.channel];
      if (f.channel !== "note" && !f.body.trim()) throw new GtmError("Write it first.", 422, "empty");
      if (ch.fields.to && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.to)) throw new GtmError("Add the recipient's email.", 422, "no_recipient");
      const v = verdict(id);
      // Claims can never be overridden: a frame can't stage on a claim the code no longer backs.
      const claimBlock = v.blocking.filter((c) => c.id.startsWith("claims_"));
      if (claimBlock.length) throw new GtmError(`${claimBlock.map((c) => `${c.label}: ${c.value}`).join("; ")}.`, 422, "claims_blocked");
      const limitBlock = v.blocking.filter((c) => !c.id.startsWith("claims_"));
      if (limitBlock.length && !override?.trim()) throw new GtmError(`${limitBlock.map((c) => `${c.label} ${c.value}`).join("; ")}. Fix it or override with a reason.`, 422, "limits_blocked");
      setStatus(id, "staged");
      db.run("update frames set override_reason = ? where id = ?", limitBlock.length ? (override?.trim() ?? null) : null, id);
      return frame(id);
    },

    approve(id) {
      const f = frame(id);
      if (f.status !== "staged") throw new GtmError("Stage it first.", 409, "not_staged");
      db.run("update frames set approved_hash = ?, approved_at = datetime('now'), updated_at = datetime('now') where id = ?", approvalHashOf(f.channel, textOf(f)), id);
      return frame(id);
    },

    markLive(id) {
      const f = frame(id);
      if (!f.approvedHash || f.approvedHash !== approvalHashOf(f.channel, textOf(f))) throw new GtmError("The text changed after approval. Approve again.", 409, "approval_void");
      setStatus(id, "live", ", sent_at = datetime('now')");
      ports.release(id);
      return frame(id);
    },

    archive(id, why) {
      setStatus(id, "archived");
      ports.release(id);
      db.run("insert into frame_notes (frame_id, author, kind, body) values (?, 'you', 'note', ?)", id, why);
      return frame(id);
    },

    setOutcome(id, outcome) {
      db.run("update frames set outcome = ?, updated_at = datetime('now') where id = ?", outcome, id);
      return frame(id);
    },

    discard(id) {
      const f = frame(id);
      if (f.status === "live") throw new GtmError("Live frames stay in the record.", 409, "frame_live");
      db.tx(() => {
        ports.release(id);
        db.run("delete from frame_notes where frame_id = ?", id);
        db.run("delete from frame_signals where frame_id = ?", id);
        db.run("delete from frames where id = ?", id);
      });
    },

    addNote(id, author, kind, body) {
      frame(id);
      const nid = db.run("insert into frame_notes (frame_id, author, kind, body) values (?, ?, ?, ?)", id, author, kind, body).id;
      const r = db.one("select * from frame_notes where id = ?", nid) as Row;
      return { id: nid, frameId: id, author, kind, body, createdAt: str(r.created_at) };
    },
    notes: (id) =>
      db.all("select * from frame_notes where frame_id = ? order by id", id).map((r) => ({
        id: num(r.id),
        frameId: num(r.frame_id),
        author: str(r.author) as Note["author"],
        kind: str(r.kind) as Note["kind"],
        body: str(r.body),
        createdAt: str(r.created_at),
      })),
    textOf: (id) => textOf(frame(id)),

    checkCoherence(product) {
      const offer = ports.offer(product);
      const findings = coherence(
        offer,
        db.all("select * from frames where product = ?", product).map((r) => toFrame(r, signalIdsOf(num(r.id)))),
        ports.snapshots(product),
      );
      db.tx(() => {
        const keys = new Set(findings.map((f) => f.key));
        for (const f of findings) raise(product, f.kind, f.key, f.severity, f.message, f.refs);
        // Derived alerts that no longer hold are resolved.
        for (const r of db.all(`select key from canvas_alerts where product = ? and resolved_at is null and kind in (${DERIVED.map(() => "?").join(",")})`, product, ...DERIVED)) {
          if (!keys.has(str(r.key))) db.run("update canvas_alerts set resolved_at = datetime('now') where key = ?", str(r.key));
        }
      });
      return db.all("select * from canvas_alerts where product = ? and resolved_at is null order by id desc", product).map(toAlert);
    },
    raise,
    alerts: (product) => (product ? db.all("select * from canvas_alerts where product = ? and resolved_at is null order by id desc", product) : db.all("select * from canvas_alerts where resolved_at is null order by id desc")).map(toAlert),
  };
};
