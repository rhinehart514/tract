// The composition root. It builds the four contexts, gives each only the ports
// it needs, wires domain events between them, and exposes the use cases that
// span contexts plus the read models the canvas and agents look at.
//
//   Product Truth ──CodeClaimChanged──────────▶ Strategy Canvas (alert, frames blocked)
//   Live Signal ───ProspectReplied────────────▶ Execution (lock account, cancel queue) + Live Signal (buyer signal)
//   Live Signal ───ObjectionSpiked, ConversionDropped, CompetitorShifted ▶ Strategy Canvas (alerts)
//   Live Signal ───SignalsDismissed───────────▶ Product Truth (rule proposal)
//   Execution ─────FrameLive──────────────────▶ Live Signal (signals answered)

import type { DatabaseSync } from "node:sqlite";
import { createCanvas, type StrategyCanvas } from "./canvas/index.ts";
import { createAgentRequests, type AgentRequests } from "./canvas/requests.ts";
import { channelInfo } from "./core/channels.ts";
import { removedPhrases } from "./core/edits.ts";
import { frameIdOf } from "./core/ref.ts";
import type { CLAIM_STATUSES, FrameDetail, Workspace, Outcome, ProductSummary, Run, SignalDetail, SourceInfo, State, TimelineItem } from "./core/types.ts";
import { createExecution, type Execution } from "./execution/index.ts";
import { GtmError } from "./shared/errors.ts";
import { eventBus, type EventBus } from "./shared/events.ts";
import { json, num, sql, str } from "./shared/sql.ts";
import { categorize, createLiveSignal, type LiveSignal } from "./signal/index.ts";
import { createConnectors, discoverWithClaude, type Connectors, type Discover } from "./signal/connectors.ts";
import { createPreviews, type Previews } from "./signal/previews.ts";
import { createReadings, type Readings } from "./signal/readings.ts";
import { createProductTruth, type ProductTruth } from "./truth/index.ts";

export interface Gtm {
  truth: ProductTruth;
  signal: LiveSignal;
  canvas: StrategyCanvas;
  execution: Execution;
  events: EventBus;
  previews: Previews;
  requests: AgentRequests;
  readings: Readings;
  connectors: Connectors;

  logRun(product: string, agent: string, inputs: string[], outputs: string[]): void;
  runs(): Run[];

  // Human use cases that cross contexts.
  approveFrame(frameId: number, override?: string): FrameDetail & { batchId: number };
  sendFrame(batchId: number, frameId: number): FrameDetail & { file: string | null };
  recordOutcome(frameId: number, outcome: Outcome, quote?: string): FrameDetail;
  confirmClaim(product: string, claimId: string): void;
  removedPhrases(before: string, after: string): string[];

  signalDetail(id: number): SignalDetail;
  frameDetail(id: number): FrameDetail;
  timeline(entityId: number): TimelineItem[];
  state(): State;
  // Everything the IDE needs for one product on one branch.
  workspace(product: string, branch: string): Workspace;
}

const week = () => Math.floor(Date.now() / (7 * 24 * 3600 * 1000));

export const createGtm = (raw: DatabaseSync, sources: SourceInfo[] = [], discover: Discover = discoverWithClaude()): Gtm => {
  const db = sql(raw);
  const events = eventBus(db);
  const truth = createProductTruth(db, events);
  const previews = createPreviews(db);
  const requests = createAgentRequests(db);
  const readings = createReadings(db);
  const connectors = createConnectors(db, discover);

  const logRun: Gtm["logRun"] = (product, agent, inputs, outputs) =>
    void db.run("insert into runs (product, agent, inputs, outputs, truth_version) values (?, ?, ?, ?, ?)", product, agent, JSON.stringify(inputs), JSON.stringify(outputs), truth.offer(product).version);

  // Contexts are built in dependency order; later ones reach earlier ones only through ports.
  // Ports are closures resolved at call time, so the contexts can be built in order.
  const ref: { canvas?: StrategyCanvas; execution?: Execution } = {};
  const canvasOf = () => ref.canvas as StrategyCanvas;
  const executionOf = () => ref.execution as Execution;

  const signal = createLiveSignal(db, events, {
    offer: (p) => truth.offer(p),
    frameForRef: (r) => {
      const id = frameIdOf(r);
      if (id === null) return null;
      try {
        const f = canvasOf().frame(id);
        return { id: f.id, product: f.product, truthVersion: f.truthVersion, entityId: f.entityId, signalIds: f.signalIds };
      } catch {
        // An unknown ref is reported by the caller; it isn't an error here.
        return null;
      }
    },
    liveFrames: (p) => canvasOf().frames({ product: p, status: "live" }).map((f) => ({ id: f.id, product: f.product, truthVersion: f.truthVersion, entityId: f.entityId, signalIds: f.signalIds })),
    logRun,
  });

  ref.canvas = createCanvas(db, {
    offer: (p) => truth.offer(p),
    signal: (id) => signal.signal(id),
    snapshots: (p) => signal.snapshots(p),
    reserve: (entityId, product, channel, frameId) => executionOf().ledger.lock(entityId, product, channel, frameId),
    release: (frameId) => executionOf().ledger.release(frameId),
    firstTouch: (entityId) => entityId === null || executionOf().ledger.touches(entityId).filter((t) => t.channel === "email").length === 0,
  });
  const canvas = ref.canvas;

  ref.execution = createExecution(db, events, {
    offer: (p) => truth.offer(p),
    entity: (id) => signal.entity(id),
    frame: (id) => canvas.frame(id),
    stage: (id, override) => canvas.stage(id, override),
    approve: (id) => canvas.approve(id),
    markLive: (id) => canvas.markLive(id),
    archive: (id, why) => canvas.archive(id, why),
    sourceUrlOf: (f) => (f.signalIds[0] === undefined ? null : signal.signal(f.signalIds[0]).sourceUrl),
    openFramesFor: (entityId) => canvas.frames().filter((f) => f.entityId === entityId && (f.status === "draft" || f.status === "staged")),
  });
  const execution = ref.execution;

  // ------------------------------------------------------------- event wiring

  events.on("FrameLive", (e) => {
    signal.setStatus(canvas.frame(e.frameId).signalIds, "answered");
  });

  events.on("ProspectReplied", (e) => {
    execution.ledger.replied(e.entityId, e.product);
    execution.hardStop(e.entityId, "they replied");
    if (e.frameId !== null) canvas.setOutcome(e.frameId, "replied");
    if (e.quote) signal.recordBuyerSignal({ product: e.product, entityId: e.entityId, frameId: e.frameId, source: "email_reply", quote: e.quote, category: categorize(e.quote) });
  });

  events.on("CodeClaimChanged", (e) => {
    canvas.raise(e.product, "claim_changed", `claim:${e.product}:${e.claimId}`, "block", `"${e.claimId}" ${e.status === "removed" ? "lost its source" : "changed in the code"}. Confirm it or fix claims.md.`, [`claim:${e.claimId}`]);
  });

  events.on("ObjectionSpiked", (e) => {
    canvas.raise(e.product, "objection_spike", `obj:${e.product}:${e.category}:${week()}`, "warn", `${e.count} buyers raised ${e.category.replace("_", " ")} in two weeks.`, [`objection:${e.category}`]);
  });

  events.on("ConversionDropped", (e) => {
    const f = canvas.frame(e.frameId);
    const where = e.diagnosis === "offer" ? "People still sign up but stop paying: look at the offer and pricing, not the words." : "Fewer people sign up: the words are the problem.";
    canvas.raise(e.product, "conversion_drop", `conv:${e.frameId}:${week()}`, "warn", `${f.title || f.subject || f.ref} converts ${Math.round(e.after * 100)}%, down from ${Math.round(e.before * 100)}%. ${where}`, [`frame:${e.frameId}`]);
  });

  events.on("CompetitorShifted", (e) => {
    const host = new URL(e.url).host;
    const snap = signal.snapshots(e.product).find((s) => s.id === e.snapshotId);
    const fields = snap?.diff.map((d) => d.field).join(", ") ?? "page";
    signal.addSignal({
      product: e.product,
      kind: "market",
      title: `${host} changed its ${fields}`,
      evidence: snap?.diff.map((d) => `${d.field}: "${d.before}" → "${d.after}"`).join("\n") ?? "",
      whyNow: "Captured just now.",
      sourceName: "Market snapshot",
      sourceUrl: `${e.url}#snapshot-${e.snapshotId}`,
      strength: 60,
      entity: { kind: "company", name: host, url: e.url },
    });
    canvas.raise(e.product, "competitor_shift", `comp:${e.url}:${e.snapshotId}`, "info", `${host} changed its ${fields}.`, [`snapshot:${e.snapshotId}`]);
  });

  events.on("SignalsDismissed", (e) => {
    truth.propose(e.product, "rule", { scope: "global", kind: "note", value: `Score down signals like these: "${e.reason}".` }, `Dismissed ${e.count} times as "${e.reason}".`, "gtm");
  });

  // ------------------------------------------------------------- read models

  const timeline = (entityId: number): TimelineItem[] => {
    const items: TimelineItem[] = [];
    for (const s of signal.signals().filter((x) => x.entityId === entityId)) items.push({ at: s.observedAt, kind: "signal", product: s.product, text: s.title });
    for (const f of canvas.frames().filter((x) => x.entityId === entityId)) items.push({ at: f.createdAt, kind: "frame", product: f.product, text: `${f.channel} ${f.status}${f.outcome ? `, ${f.outcome}` : ""}` });
    for (const t of execution.ledger.touches(entityId)) items.push({ at: t.sentAt, kind: "touch", product: t.product, text: `${t.channel} sent` });
    for (const b of signal.buyerSignals().filter((x) => x.entityId === entityId)) items.push({ at: b.at, kind: "buyer_signal", product: b.product, text: `${b.category}: "${b.quote}"` });
    for (const r of db.all("select r.* from results r join frames f on f.id = r.frame_id where f.entity_id = ?", entityId)) items.push({ at: str(r.at), kind: "result", product: str(r.product), text: str(r.kind) });
    return items.sort((a, b) => b.at.localeCompare(a.at));
  };

  const frameDetail = (id: number): FrameDetail => {
    const frame = canvas.frame(id);
    const v = canvas.verdict(id);
    const entity = frame.entityId === null ? null : signal.entity(frame.entityId);
    const offer = truth.offer(frame.product);
    return {
      frame,
      signals: frame.signalIds.map((s) => signal.signal(s)),
      entity,
      account: entity ? execution.ledger.account(entity.id) : null,
      timeline: entity ? timeline(entity.id) : [],
      notes: canvas.notes(id),
      checks: v.checks,
      claims: v.claims,
      clearance: entity && frame.status !== "live" ? execution.ledger.clearance(entity.id, frame.product, frame.channel, frame.id) : { ok: true },
      funnel: signal.funnel(id),
      stale: (frame.status === "draft" || frame.status === "staged") && frame.truthVersion !== offer.version,
    };
  };

  const batchOf = (frameId: number) => execution.batches().find((b) => b.state === "approved" && b.items.some((i) => i.frameId === frameId && i.state === "pending"));

  return {
    truth,
    previews,
    requests,
    readings,
    connectors,
    signal,
    canvas,
    execution,
    events,
    logRun,
    runs: () =>
      db.all("select * from runs order by id desc limit 300").map((r) => ({
        id: num(r.id),
        product: str(r.product),
        agent: str(r.agent),
        inputs: json<string[]>(r.inputs, []),
        outputs: json<string[]>(r.outputs, []),
        truthVersion: str(r.truth_version),
        createdAt: str(r.created_at),
      })),

    // A person approving one frame: a batch of one, staged, approved, ready to go.
    approveFrame(frameId, override) {
      const existing = batchOf(frameId);
      if (existing) return { ...frameDetail(frameId), batchId: existing.id };
      const b = execution.stageBatch([frameId], "you", { overrides: override ? { [frameId]: override } : {} });
      const item = b.items[0];
      if (!item || item.state === "blocked") throw new GtmError(item?.reason ?? "Blocked.", 422, "blocked");
      execution.approveBatch(b.id);
      return { ...frameDetail(frameId), batchId: b.id };
    },

    sendFrame(batchId, frameId) {
      const r = execution.execute(batchId, frameId);
      return { ...frameDetail(frameId), file: r.file };
    },

    // What a person reports after a frame went out. Replies, calls and payments are
    // results (so they count everywhere); the rest just close the frame.
    recordOutcome(frameId, outcome, quote) {
      const f = canvas.frame(frameId);
      const kind = outcome === "replied" ? "reply" : outcome === "meeting" ? "call" : outcome === "won" ? "paid" : null;
      if (kind) signal.recordResult({ ref: f.ref, kind, source: "you", quote });
      canvas.setOutcome(frameId, outcome);
      return frameDetail(frameId);
    },

    confirmClaim(product, claimId) {
      truth.confirmClaim(product, claimId);
      db.run("update canvas_alerts set resolved_at = datetime('now') where key = ? and resolved_at is null", `claim:${product}:${claimId}`);
    },

    removedPhrases,
    signalDetail(id) {
      const s = signal.signal(id);
      const entity = s.entityId === null ? null : signal.entity(s.entityId);
      return {
        signal: s,
        entity,
        account: entity && (entity.kind === "person" || entity.kind === "company") ? execution.ledger.account(entity.id) : null,
        timeline: entity ? timeline(entity.id) : [],
        frames: canvas.frames().filter((f) => f.signalIds.includes(id)),
        stale: s.status === "open" && s.truthVersion !== truth.offer(s.product).version,
      };
    },
    frameDetail,
    timeline,

    workspace(product, branch) {
      const architecture = truth.architecture(product, branch);
      const urls = new Set(architecture.nodes.flatMap((n) => (n.url ? [n.url] : [])));
      return {
        product,
        branch,
        architecture,
        branches: truth.branches(product).map((b) => ({ name: b.name, description: b.description, createdBy: b.createdBy, since: b.since })),
        evidence: Object.fromEntries(truth.evidence(product)),
        previews: previews.all().filter((p) => urls.has(p.url)),
        requests: requests.list(product),
        readings: readings.latest(product),
        runner: null,
      };
    },

    state() {
      const products: ProductSummary[] = truth.list().map((p) => {
        const offer = truth.offer(p.id);
        const claims = { verified: 0, stale: 0, removed: 0, unverified: 0 } as Record<(typeof CLAIM_STATUSES)[number], number>;
        for (const c of offer.claims) claims[c.status] += 1;
        canvas.checkCoherence(p.id);
        return { id: p.id, name: p.name, dir: p.dir, truthVersion: offer.version, open: signal.signals({ product: p.id, status: "open" }).length, claims };
      });
      return {
        products,
        signals: signal.signals(),
        entities: signal.entities(),
        accounts: execution.ledger.accounts(),
        frames: canvas.frames(),
        batches: execution.batches(),
        alerts: canvas.alerts(),
        proposals: truth.proposals().filter((p) => p.status === "open"),
        snapshots: signal.snapshots(),
        results: signal.territoryResults(),
        runs: db
          .all("select * from runs order by id desc limit 300")
          .map((r) => ({ id: num(r.id), product: str(r.product), agent: str(r.agent), inputs: json<string[]>(r.inputs, []), outputs: json<string[]>(r.outputs, []), truthVersion: str(r.truth_version), createdAt: str(r.created_at) })),
        channels: channelInfo(),
        sources,
      };
    },
  };
};
