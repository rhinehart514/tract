// The one core. The HTTP API (for the app) and the MCP server (for agents) both
// call these functions, so they can never disagree. Agents get no way to approve
// or deliver a move: those exist only behind the app's buttons.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { CHANNEL_DEFS, channelInfo, type MoveDraft } from "../channels/index.ts";
import { approvalHash, WEEKLY_CAP } from "./approval.ts";
import type { Check } from "./lint.ts";
import { loadTruth } from "./truth.ts";
import {
  MOVE_STATUSES,
  type ChannelId,
  type Entity,
  type EntityKind,
  type Move,
  type MoveDetail,
  type MoveStatus,
  type Note,
  type Outcome,
  type ProductSummary,
  type Rule,
  type Run,
  type Signal,
  type SignalDetail,
  type SignalKind,
  type SourceInfo,
  type State,
  type Touch,
  type Truth,
} from "./types.ts";

type Row = Record<string, SQLInputValue>;

export class GtmError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const s = (v: SQLInputValue | undefined): string => (v === null || v === undefined ? "" : String(v));
const sn = (v: SQLInputValue | undefined): string | null => (v === null || v === undefined ? null : String(v));
const n = (v: SQLInputValue | undefined): number => Number(v ?? 0);
const nn = (v: SQLInputValue | undefined): number | null => (v === null || v === undefined ? null : Number(v));

const toEntity = (r: Row): Entity => ({
  id: n(r.id),
  kind: s(r.kind) as EntityKind,
  name: s(r.name),
  email: sn(r.email),
  org: sn(r.org),
  url: sn(r.url),
  ownerProduct: s(r.owner_product),
});

const toSignal = (r: Row): Signal => ({
  id: n(r.id),
  product: s(r.product),
  kind: s(r.kind) as SignalKind,
  title: s(r.title),
  evidence: s(r.evidence),
  whyNow: s(r.why_now),
  sourceName: s(r.source_name),
  sourceUrl: sn(r.source_url),
  play: sn(r.play),
  strength: n(r.strength),
  observedAt: s(r.observed_at),
  themes: JSON.parse(s(r.themes) || "[]") as string[],
  entityId: nn(r.entity_id),
  status: s(r.status) as Signal["status"],
  truthVersion: s(r.truth_version),
  createdAt: s(r.created_at),
});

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
  entity?: { kind?: EntityKind; name: string; email?: string; org?: string; url?: string };
}

const OPEN_MOVE: MoveStatus[] = ["draft", "approved"];
const clamp = (v: number | undefined, d: number) => Math.max(0, Math.min(100, Math.round(v ?? d)));
const cleanThemes = (t: string[] = []) => [...new Set(t.map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 6);

export class Gtm {
  db: DatabaseSync;
  sources: SourceInfo[];
  constructor(db: DatabaseSync, sources: SourceInfo[] = []) {
    this.db = db;
    this.sources = sources;
  }

  private all(sql: string, ...p: SQLInputValue[]): Row[] {
    return this.db.prepare(sql).all(...p) as Row[];
  }
  private one(sql: string, ...p: SQLInputValue[]): Row | undefined {
    return this.db.prepare(sql).get(...p) as Row | undefined;
  }
  private exec(sql: string, ...p: SQLInputValue[]): number {
    return Number(this.db.prepare(sql).run(...p).lastInsertRowid);
  }
  private event(product: string, target: string, action: string, reason: string | null = null): void {
    this.exec("insert into events (product, target, action, reason) values (?, ?, ?, ?)", product, target, action, reason);
  }

  // ---- products and truth -------------------------------------------------

  register(repoDir: string): Truth {
    const t = loadTruth(repoDir);
    this.exec(
      `insert into products (id, name, dir, truth_version) values (?, ?, ?, ?)
       on conflict(id) do update set name = excluded.name, dir = excluded.dir, truth_version = excluded.truth_version`,
      t.product,
      t.name,
      repoDir,
      t.version,
    );
    return t;
  }

  truth(product: string): Truth {
    const r = this.one("select dir from products where id = ?", product);
    if (!r) throw new GtmError(`Unknown product "${product}". Run \`gtm init\` in its repo.`, 404);
    // Re-read the files every time so edits in the repo show up at once.
    return this.register(s(r.dir));
  }

  private currentVersion(product: string): string | null {
    try {
      return this.truth(product).version;
    } catch {
      // A moved or broken repo can't be compared; callers treat null as "unknown".
      return null;
    }
  }

  products(): ProductSummary[] {
    return this.all("select * from products order by name").map((p) => {
      const id = s(p.id);
      const moves = Object.fromEntries(MOVE_STATUSES.map((m) => [m, 0])) as Record<MoveStatus, number>;
      for (const r of this.all("select status, count(*) as c from moves where product = ? group by status", id)) moves[s(r.status) as MoveStatus] = n(r.c);
      return {
        id,
        name: s(p.name),
        dir: s(p.dir),
        truthVersion: this.currentVersion(id) ?? s(p.truth_version),
        open: n(this.one("select count(*) as c from signals where product = ? and status = 'open'", id)?.c),
        moves,
      };
    });
  }

  // ---- entities -----------------------------------------------------------

  private upsertEntity(e: NonNullable<SignalInput["entity"]>, product: string): number {
    const email = e.email?.trim().toLowerCase() || null;
    if (email) {
      const found = this.one("select id from entities where email = ?", email);
      if (found) return n(found.id);
    }
    if (e.url) {
      const found = this.one("select id from entities where url = ?", e.url);
      if (found) {
        if (email) this.exec("update entities set email = ? where id = ? and email is null", email, n(found.id));
        return n(found.id);
      }
    }
    return this.exec(
      "insert into entities (kind, name, email, org, url, owner_product) values (?, ?, ?, ?, ?, ?)",
      e.kind ?? "person",
      e.name,
      email,
      e.org ?? null,
      e.url ?? null,
      product,
    );
  }

  entity(id: number): Entity | null {
    const r = this.one("select * from entities where id = ?", id);
    return r ? toEntity(r) : null;
  }

  private touches(entityId: number): Touch[] {
    return this.all("select * from touches where entity_id = ? order by sent_at desc", entityId).map((r) => ({
      id: n(r.id),
      entityId: n(r.entity_id),
      product: s(r.product),
      moveId: nn(r.move_id),
      channel: s(r.channel) as ChannelId,
      sentAt: s(r.sent_at),
    }));
  }

  // ---- signals ------------------------------------------------------------

  addSignal(input: SignalInput): { signal: Signal; created: boolean } {
    const t = this.truth(input.product);
    if (input.sourceUrl) {
      const dup = this.one("select * from signals where product = ? and source_url = ?", input.product, input.sourceUrl);
      if (dup) return { signal: toSignal(dup), created: false };
    }
    const entityId = input.entity ? this.upsertEntity(input.entity, input.product) : null;
    const id = this.exec(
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
      t.version,
    );
    return { signal: this.signal(id), created: true };
  }

  signal(id: number): Signal {
    const r = this.one("select * from signals where id = ?", id);
    if (!r) throw new GtmError(`No signal ${id}.`, 404);
    return toSignal(r);
  }

  signalDetail(id: number): SignalDetail {
    const signal = this.signal(id);
    const entity = signal.entityId === null ? null : this.entity(signal.entityId);
    const moveIds = this.all("select move_id from move_signals where signal_id = ?", id).map((r) => n(r.move_id));
    const current = this.currentVersion(signal.product);
    return {
      signal,
      entity,
      history: entity ? this.touches(entity.id) : [],
      moves: moveIds.map((m) => this.move(m)),
      stale: signal.status === "open" && current !== null && signal.truthVersion !== current,
    };
  }

  tagSignals(ids: number[], themes: string[], mode: "add" | "set" = "add"): Signal[] {
    return ids.map((id) => {
      const sig = this.signal(id);
      const next = cleanThemes(mode === "set" ? themes : [...sig.themes, ...themes]);
      this.exec("update signals set themes = ? where id = ?", JSON.stringify(next), id);
      return this.signal(id);
    });
  }

  dismiss(ids: number[], reason: string): Signal[] {
    const out = ids.map((id) => {
      const sig = this.signal(id);
      this.exec("update signals set status = 'dismissed' where id = ?", id);
      this.event(sig.product, `signal:${id}`, "dismiss", reason);
      return this.signal(id);
    });
    // The same reason three times becomes a proposed rule you can accept.
    const product = out[0]?.product;
    if (product) {
      const count = n(this.one("select count(*) as c from events where product = ? and action = 'dismiss' and reason = ?", product, reason)?.c);
      if (count >= 3) this.proposeRule(product, `Score down signals like these: "${reason}" (${count} times).`, "click");
    }
    return out;
  }

  reopen(id: number): Signal {
    const sig = this.signal(id);
    this.exec("update signals set status = 'open' where id = ?", id);
    this.event(sig.product, `signal:${id}`, "reopen");
    return this.signal(id);
  }

  // ---- moves --------------------------------------------------------------

  private moveSignalIds(moveId: number): number[] {
    return this.all("select signal_id from move_signals where move_id = ? order by signal_id", moveId).map((r) => n(r.signal_id));
  }

  move(id: number): Move {
    const r = this.one("select * from moves where id = ?", id);
    if (!r) throw new GtmError(`No move ${id}.`, 404);
    return {
      id: n(r.id),
      product: s(r.product),
      channel: s(r.channel) as ChannelId,
      status: s(r.status) as MoveStatus,
      title: s(r.title),
      to: s(r.recipient),
      subject: s(r.subject),
      body: s(r.body),
      signalIds: this.moveSignalIds(id),
      entityId: nn(r.entity_id),
      approvedHash: sn(r.approved_hash),
      approvedAt: sn(r.approved_at),
      sentAt: sn(r.sent_at),
      outcome: sn(r.outcome) as Outcome | null,
      truthVersion: s(r.truth_version),
      createdAt: s(r.created_at),
      updatedAt: s(r.updated_at),
    };
  }

  moveDetail(id: number): MoveDetail {
    const move = this.move(id);
    const signals = move.signalIds.map((sid) => this.signal(sid));
    const entity = move.entityId === null ? null : this.entity(move.entityId);
    const notes = this.all("select * from notes where move_id = ? order by id", id).map(
      (r): Note => ({ id: n(r.id), moveId: n(r.move_id), author: s(r.author) as Note["author"], kind: s(r.kind) as Note["kind"], body: s(r.body), createdAt: s(r.created_at) }),
    );
    const current = this.currentVersion(move.product);
    return {
      move,
      signals,
      entity,
      history: entity ? this.touches(entity.id) : [],
      notes,
      stale: OPEN_MOVE.includes(move.status) && current !== null && move.truthVersion !== current,
    };
  }

  // Respond: one move answers one or more signals from the same product.
  createMove(signalIds: number[], channel: ChannelId, by: "you" | "agent" = "you"): MoveDetail {
    if (!CHANNEL_DEFS[channel]) throw new GtmError(`Unknown channel "${channel}".`);
    const signals = signalIds.map((id) => this.signal(id));
    const products = new Set(signals.map((x) => x.product));
    if (signals.length === 0) throw new GtmError("Pick at least one signal.");
    if (products.size > 1) throw new GtmError("A move speaks for one product. Pick signals from one product.");
    const product = signals[0]?.product ?? "";
    const t = this.truth(product);
    // A one-to-one move goes to the one entity behind the signals, if there is exactly one.
    const entityIds = [...new Set(signals.map((x) => x.entityId).filter((x): x is number => x !== null))];
    const entityId = CHANNEL_DEFS[channel].oneToOne && entityIds.length === 1 ? (entityIds[0] ?? null) : null;
    const entity = entityId === null ? null : this.entity(entityId);
    // A listing is about you, so it starts with your product's name; a page starts empty.
    const title = channel === "listing" ? t.name : "";
    const id = this.exec(
      "insert into moves (product, channel, recipient, title, entity_id, truth_version) values (?, ?, ?, ?, ?, ?)",
      product,
      channel,
      entity?.email ?? "",
      title,
      entityId,
      t.version,
    );
    for (const sid of signalIds) this.exec("insert or ignore into move_signals (move_id, signal_id) values (?, ?)", id, sid);
    this.event(product, `move:${id}`, "create", by);
    return this.moveDetail(id);
  }

  private draftOf(m: Move): MoveDraft {
    return { to: m.to, subject: m.subject, title: m.title, body: m.body };
  }

  checks(id: number): Check[] {
    const d = this.moveDetail(id);
    const t = this.truth(d.move.product);
    // Figures from the evidence are facts about them, so they count as backed too.
    const backed = [...t.claims.map((c) => c.text), ...d.signals.flatMap((x) => [x.evidence, x.whyNow, x.title])];
    const firstTouch = d.history.filter((h) => h.channel === "email").length === 0;
    return CHANNEL_DEFS[d.move.channel].checks(this.draftOf(d.move), { claimTexts: backed, avoid: t.voice.avoid, firstTouch });
  }

  saveMove(id: number, input: Partial<MoveDraft>): MoveDetail {
    const m = this.move(id);
    if (m.status === "sent" || m.status === "closed") throw new GtmError("This move is done. Start a new one.", 409);
    const next = { ...this.draftOf(m), ...input };
    const keep = m.approvedHash === approvalHash({ channel: m.channel, ...next });
    this.exec(
      "update moves set recipient = ?, subject = ?, title = ?, body = ?, approved_hash = ?, approved_at = ?, status = ?, updated_at = datetime('now') where id = ?",
      next.to.trim(),
      next.subject,
      next.title,
      next.body,
      keep ? m.approvedHash : null,
      keep ? m.approvedAt : null,
      keep ? m.status : "draft",
      id,
    );
    return this.moveDetail(id);
  }

  approve(id: number): MoveDetail {
    const m = this.move(id);
    const ch = CHANNEL_DEFS[m.channel];
    if (m.status !== "draft" && m.status !== "approved") throw new GtmError("This move is done.", 409);
    if (m.channel !== "note" && !m.body.trim()) throw new GtmError("Write it first.");
    if (ch.fields.subject && !m.subject.trim()) throw new GtmError("Add a subject.");
    if (ch.fields.title && !m.title.trim()) throw new GtmError("Add a title.");
    if (ch.fields.to && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.to)) throw new GtmError("Add the recipient's email address.");
    const unbacked = this.checks(id).find((c) => c.id === "claims" && !c.ok);
    if (unbacked) throw new GtmError(`Unbacked figures: ${unbacked.value}. Add them to claims.md or cut them.`);
    if (ch.oneToOne) {
      const recipient = m.entityId ?? nn(this.one("select id from entities where email = ?", m.to.trim().toLowerCase())?.id);
      if (recipient !== null) {
        const recent = n(this.one("select count(*) as c from touches where entity_id = ? and channel = 'email' and sent_at > datetime('now', '-7 days')", recipient)?.c);
        if (recent >= WEEKLY_CAP) throw new GtmError(`${this.entity(recipient)?.name ?? m.to} already got an email from one of your products this week.`, 409);
      }
    }
    this.exec(
      "update moves set approved_hash = ?, approved_at = datetime('now'), status = 'approved', updated_at = datetime('now') where id = ?",
      approvalHash({ channel: m.channel, ...this.draftOf(m) }),
      id,
    );
    this.event(m.product, `move:${id}`, "approve");
    return this.moveDetail(id);
  }

  // You delivered it yourself (pressed send, posted, published). Only an approved,
  // unchanged move can be marked delivered.
  delivered(id: number): MoveDetail {
    const d = this.moveDetail(id);
    const m = d.move;
    if (m.status !== "approved" && !(m.channel === "note" && m.status === "draft")) throw new GtmError("Approve it before marking it delivered.", 409);
    if (m.channel !== "note" && approvalHash({ channel: m.channel, ...this.draftOf(m) }) !== m.approvedHash) {
      throw new GtmError("The text changed after you approved it. Approve again.", 409);
    }
    if (m.channel === "page") this.writeOutbox(m);
    if (CHANNEL_DEFS[m.channel].oneToOne && m.to) {
      const entityId = m.entityId ?? this.upsertEntity({ name: m.to, email: m.to }, m.product);
      this.exec("update moves set entity_id = ? where id = ?", entityId, id);
      this.exec("update entities set email = ? where id = ? and email is null", m.to.trim().toLowerCase(), entityId);
      this.exec("insert into touches (entity_id, product, move_id, channel) values (?, ?, ?, ?)", entityId, m.product, id, m.channel);
    }
    this.exec("update moves set status = 'sent', sent_at = datetime('now'), updated_at = datetime('now') where id = ?", id);
    for (const sid of m.signalIds) this.exec("update signals set status = 'answered' where id = ? and status = 'open'", sid);
    this.event(m.product, `move:${id}`, "delivered");
    return this.moveDetail(id);
  }

  // Approved pages land in the product repo as markdown, for you or an agent to publish.
  private writeOutbox(m: Move): void {
    const dir = join(this.truth(m.product).dir, "outbox");
    mkdirSync(dir, { recursive: true });
    const slug = m.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || `move-${m.id}`;
    writeFileSync(join(dir, `${slug}.md`), `# ${m.title}\n\n${m.body.trim()}\n`);
  }

  recordOutcome(id: number, outcome: Outcome, note?: string): MoveDetail {
    const m = this.move(id);
    this.exec("update moves set outcome = ?, status = 'closed', updated_at = datetime('now') where id = ?", outcome, id);
    if (note) this.addNote(id, "you", "note", `${outcome}: ${note}`);
    this.event(m.product, `move:${id}`, `outcome:${outcome}`, note ?? null);
    return this.moveDetail(id);
  }

  discard(id: number): void {
    const m = this.move(id);
    if (m.status === "sent" || m.status === "closed") throw new GtmError("Delivered moves stay in the record.", 409);
    this.exec("delete from notes where move_id = ?", id);
    this.exec("delete from move_signals where move_id = ?", id);
    this.exec("delete from moves where id = ?", id);
    this.event(m.product, `move:${id}`, "discard");
  }

  addNote(id: number, author: Note["author"], kind: Note["kind"], body: string): Note {
    this.move(id);
    const nid = this.exec("insert into notes (move_id, author, kind, body) values (?, ?, ?, ?)", id, author, kind, body);
    return { id: nid, moveId: id, author, kind, body, createdAt: s(this.one("select created_at from notes where id = ?", nid)?.created_at) };
  }

  // ---- memory: rules and the run log --------------------------------------

  proposeRule(product: string, text: string, origin: Rule["origin"]): Rule {
    const stem = text.replace(/\s*\(\d+ times\)\.$/, "");
    const dup = this.one("select id from rules where product = ? and status = 'proposed' and substr(text, 1, ?) = ?", product, stem.length, stem);
    if (dup) {
      this.exec("update rules set text = ? where id = ?", text, n(dup.id));
      return this.rule(n(dup.id));
    }
    return this.rule(this.exec("insert into rules (product, text, origin) values (?, ?, ?)", product, text, origin));
  }

  private rule(id: number): Rule {
    const r = this.one("select * from rules where id = ?", id);
    if (!r) throw new GtmError(`No rule ${id}.`, 404);
    return { id: n(r.id), product: s(r.product), text: s(r.text), origin: s(r.origin) as Rule["origin"], status: s(r.status) as Rule["status"], createdAt: s(r.created_at) };
  }

  // Accepting a rule writes it into the repo's voice.md: you decide what becomes truth.
  decideRule(id: number, status: "accepted" | "rejected"): Rule {
    const rule = this.rule(id);
    if (rule.status !== "proposed") throw new GtmError("Already decided.", 409);
    this.exec("update rules set status = ? where id = ?", status, id);
    if (status === "accepted") {
      const voicePath = join(this.truth(rule.product).dir, "voice.md");
      const current = existsSync(voicePath) ? readFileSync(voicePath, "utf8") : "# Voice\n\n## Rules\n";
      if (/^## Rules/m.test(current)) writeFileSync(voicePath, current.replace(/^## Rules\n/m, `## Rules\n- ${rule.text}\n`));
      else appendFileSync(voicePath, `\n## Rules\n- ${rule.text}\n`);
    }
    return this.rule(id);
  }

  logRun(product: string, agent: string, inputs: string[], outputs: string[]): Run {
    const t = this.truth(product);
    const id = this.exec("insert into runs (product, agent, inputs, outputs, truth_version) values (?, ?, ?, ?, ?)", product, agent, JSON.stringify(inputs), JSON.stringify(outputs), t.version);
    return this.runs().find((r) => r.id === id) as Run;
  }

  runs(): Run[] {
    return this.all("select * from runs order by id desc limit 300").map((r) => ({
      id: n(r.id),
      product: s(r.product),
      agent: s(r.agent),
      inputs: JSON.parse(s(r.inputs)) as string[],
      outputs: JSON.parse(s(r.outputs)) as string[],
      truthVersion: s(r.truth_version),
      createdAt: s(r.created_at),
    }));
  }

  // Per play (lens): how many moves went out and how many got a reply.
  playStats(product: string): { play: string; moves: number; replies: number; kill: boolean }[] {
    const t = this.truth(product);
    return t.plays.map((p) => {
      const q = (extra: string) =>
        n(
          this.one(
            `select count(distinct m.id) as c from moves m join move_signals ms on ms.move_id = m.id join signals sg on sg.id = ms.signal_id
             where m.product = ? and sg.play = ? and m.status in ('sent','closed') ${extra}`,
            product,
            p.id,
          )?.c,
        );
      const moves = q("");
      const replies = q("and m.outcome in ('replied','meeting','won')");
      return { play: p.id, moves, replies, kill: moves >= t.kill.minSends && replies / Math.max(moves, 1) < t.kill.minReplyRate };
    });
  }

  state(): State {
    return {
      products: this.products(),
      signals: this.all("select * from signals order by strength desc, observed_at desc limit 2000").map(toSignal),
      entities: this.all("select * from entities").map(toEntity),
      moves: this.all("select id from moves order by updated_at desc").map((r) => this.move(n(r.id))),
      rules: this.all("select id from rules order by id desc").map((r) => this.rule(n(r.id))),
      runs: this.runs(),
      channels: channelInfo(),
      sources: this.sources,
    };
  }
}
