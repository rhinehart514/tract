// Execution & Safety: nothing leaves gtm except an item in an approved batch,
// through a gated adapter, inside the product's rate caps and hours, to an
// account the ledger clears. Agents can stage batches; only a person approves.

import { CHANNEL_DEFS, type Delivery } from "../core/channels.ts";
import type { ActionBatch, BatchItem, BatchState, ChannelId, Entity, Frame, Offer } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { num, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";
import { handoff, writeToRepo } from "./adapters.ts";
import { createLedger, type Ledger } from "./ledger.ts";

export interface ExecutionPorts {
  offer(product: string): Offer;
  entity(id: number): Entity | null;
  frame(id: number): Frame;
  stage(id: number, override?: string): Frame;
  approve(id: number): Frame;
  markLive(id: number): Frame;
  archive(id: number, why: string): Frame;
  sourceUrlOf(frame: Frame): string | null;
  openFramesFor(entityId: number): Frame[];
}

export interface Execution {
  ledger: Ledger;
  // Dry run: check every frame and every account. Submitted batches wait for a person.
  stageBatch(frameIds: number[], by: string, opts?: { submit?: boolean; overrides?: Record<number, string> }): ActionBatch;
  submit(batchId: number): ActionBatch;
  // Human-only.
  approveBatch(batchId: number): ActionBatch;
  execute(batchId: number, frameId: number): { batch: ActionBatch; deliveries: Delivery[]; file: string | null };
  abort(batchId: number, reason: string): ActionBatch;
  deliveries(batchId: number, frameId: number): Delivery[];
  batch(id: number): ActionBatch;
  batches(product?: string): ActionBatch[];
  // Cancel everything queued for an account (it replied, or became a customer).
  hardStop(entityId: number, reason: string): void;
}

const OPEN: BatchState[] = ["dry_run", "pending_human", "approved"];

export const createExecution = (db: Sql, events: EventBus, ports: ExecutionPorts): Execution => {
  const ledger = createLedger(db, ports.entity);

  const items = (batchId: number): BatchItem[] =>
    db.all("select * from batch_items where batch_id = ? order by frame_id", batchId).map((r) => ({ frameId: num(r.frame_id), state: str(r.state) as BatchItem["state"], reason: strOrNull(r.reason) }));

  const batch = (id: number): ActionBatch => {
    const r = db.one("select * from batches where id = ?", id);
    if (!r) throw new GtmError(`No batch ${id}.`, 404, "unknown_batch");
    return toBatch(r);
  };
  const toBatch = (r: Row): ActionBatch => ({
    id: num(r.id),
    product: str(r.product),
    channel: str(r.channel) as ChannelId,
    state: str(r.state) as BatchState,
    risk: str(r.risk) as ActionBatch["risk"],
    createdBy: str(r.created_by),
    createdAt: str(r.created_at),
    approvedAt: strOrNull(r.approved_at),
    executedAt: strOrNull(r.executed_at),
    abortedReason: strOrNull(r.aborted_reason),
    items: items(num(r.id)),
  });

  const setItem = (batchId: number, frameId: number, state: BatchItem["state"], reason: string | null = null) =>
    db.run("update batch_items set state = ?, reason = ? where batch_id = ? and frame_id = ?", state, reason, batchId, frameId);

  // When nothing is left pending, the batch is done.
  const settle = (batchId: number) => {
    const b = batch(batchId);
    if (b.state === "approved" && !b.items.some((i) => i.state === "pending")) db.run("update batches set state = 'executed', executed_at = datetime('now') where id = ?", batchId);
  };

  const inHours = (o: Offer): boolean => {
    const [from, to] = o.safety.hours;
    const h = new Date().getHours();
    return from <= to ? h >= from && h < to : h >= from || h < to;
  };

  const abort: Execution["abort"] = (batchId, reason) => {
    const b = batch(batchId);
    if (!OPEN.includes(b.state)) throw new GtmError("This batch is closed.", 409, "batch_closed");
    db.tx(() => {
      for (const i of b.items.filter((x) => x.state === "pending")) setItem(batchId, i.frameId, "aborted", reason);
      db.run("update batches set state = 'aborted', aborted_reason = ? where id = ?", reason, batchId);
    });
    events.emit({ type: "BatchAborted", product: b.product, batchId, reason });
    return batch(batchId);
  };

  return {
    ledger,

    stageBatch(frameIds, by, opts = {}) {
      if (!frameIds.length) throw new GtmError("Nothing to stage.", 400, "empty_batch");
      const frames = frameIds.map((id) => ports.frame(id));
      const products = new Set(frames.map((f) => f.product));
      const channels = new Set(frames.map((f) => f.channel));
      if (products.size > 1 || channels.size > 1) throw new GtmError("A batch is one product and one channel.", 400, "mixed_batch");
      const product = frames[0]?.product ?? "";
      const channel = frames[0]?.channel ?? "email";
      return db.tx(() => {
        const id = db.run("insert into batches (product, channel, created_by) values (?, ?, ?)", product, channel, by).id;
        let pending = 0;
        let overridden = 0;
        for (const f of frames) {
          let reason: string | null = null;
          try {
            const staged = ports.stage(f.id, opts.overrides?.[f.id]);
            if (staged.overrideReason) overridden += 1;
            if (staged.entityId !== null) {
              const c = ledger.clearance(staged.entityId, product, channel, staged.id);
              if (!c.ok) reason = c.reason;
            }
          } catch (e) {
            reason = e instanceof Error ? e.message : String(e);
          }
          db.run("insert into batch_items (batch_id, frame_id, state, reason) values (?, ?, ?, ?)", id, f.id, reason ? "blocked" : "pending", reason);
          if (!reason) pending += 1;
        }
        const risk = pending > 20 || overridden > 0 ? "high" : pending > 5 || CHANNEL_DEFS[channel].oneToOne ? "medium" : "low";
        const state: BatchState = pending === 0 ? "aborted" : opts.submit === false ? "dry_run" : "pending_human";
        db.run("update batches set risk = ?, state = ?, aborted_reason = ? where id = ?", risk, state, pending === 0 ? "Every item was blocked." : null, id);
        return batch(id);
      });
    },

    submit(batchId) {
      const b = batch(batchId);
      if (b.state !== "dry_run") throw new GtmError("Only a dry run can be submitted.", 409, "not_dry_run");
      db.run("update batches set state = 'pending_human' where id = ?", batchId);
      return batch(batchId);
    },

    approveBatch(batchId) {
      const b = batch(batchId);
      if (b.state !== "pending_human") throw new GtmError(b.state === "dry_run" ? "Submit the dry run first." : "This batch isn't waiting for approval.", 409, "not_pending");
      const offer = ports.offer(b.product);
      const pending = b.items.filter((i) => i.state === "pending");
      if (b.channel === "email" && ledger.touchesToday(b.product, "email") + pending.length > offer.safety.emailPerDay) {
        throw new GtmError(`That would pass today's cap of ${offer.safety.emailPerDay} emails. Remove some or wait until tomorrow.`, 409, "daily_cap");
      }
      db.tx(() => {
        for (const i of pending) {
          try {
            ports.approve(i.frameId);
          } catch (e) {
            setItem(batchId, i.frameId, "blocked", e instanceof Error ? e.message : String(e));
          }
        }
        db.run("update batches set state = 'approved', approved_at = datetime('now') where id = ?", batchId);
      });
      settle(batchId);
      return batch(batchId);
    },

    deliveries(batchId, frameId) {
      const b = batch(batchId);
      if (b.state !== "approved") return [];
      const f = ports.frame(frameId);
      return handoff(f, ports.offer(f.product).claims, ports.sourceUrlOf(f));
    },

    // Carry one approved item out. For handoff channels the person has already sent
    // it from the compose window; this records that. Repo channels write the file.
    execute(batchId, frameId) {
      const b = batch(batchId);
      if (b.state !== "approved") throw new GtmError("Approve the batch first.", 409, "not_approved");
      const item = b.items.find((i) => i.frameId === frameId);
      if (!item || item.state !== "pending") throw new GtmError("That item isn't waiting to go out.", 409, "item_closed");
      const f = ports.frame(frameId);
      const offer = ports.offer(f.product);
      if (!inHours(offer)) throw new GtmError(`Outside sending hours (${offer.safety.hours[0]}:00 to ${offer.safety.hours[1]}:00).`, 409, "outside_hours");
      if (f.entityId !== null) {
        const c = ledger.clearance(f.entityId, f.product, f.channel, f.id);
        if (!c.ok) {
          setItem(batchId, frameId, "blocked", c.reason);
          settle(batchId);
          throw new GtmError(c.reason, 409, c.code);
        }
      }
      let file: string | null = null;
      const deliveries = handoff(f, offer.claims, ports.sourceUrlOf(f));
      db.tx(() => {
        ports.markLive(frameId);
        if (CHANNEL_DEFS[f.channel].adapter === "repo") file = writeToRepo(offer.dir, f, offer.claims);
        if (f.entityId !== null && CHANNEL_DEFS[f.channel].oneToOne) ledger.touch(f.entityId, f.product, f.id, f.channel, offer.safety.cooldownDays);
        setItem(batchId, frameId, "sent");
      });
      events.emit({ type: "FrameLive", product: f.product, frameId, entityId: f.entityId, channel: f.channel });
      settle(batchId);
      return { batch: batch(batchId), deliveries, file };
    },

    abort,
    batch,
    batches: (product) => (product ? db.all("select * from batches where product = ? order by id desc limit 200", product) : db.all("select * from batches order by id desc limit 200")).map(toBatch),

    hardStop(entityId, reason) {
      const rows = db.all(
        `select bi.batch_id, bi.frame_id from batch_items bi join batches b on b.id = bi.batch_id
         where bi.state = 'pending' and b.state in ('dry_run', 'pending_human', 'approved')`,
      );
      for (const r of rows) {
        const f = ports.frame(num(r.frame_id));
        if (f.entityId !== entityId) continue;
        setItem(num(r.batch_id), f.id, "aborted", reason);
        ports.archive(f.id, `Stopped: ${reason}`);
        settle(num(r.batch_id));
      }
      // Drafts not yet in a batch are stopped too.
      for (const f of ports.openFramesFor(entityId)) ports.archive(f.id, `Stopped: ${reason}`);
    },
  };
};
