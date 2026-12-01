// The one core. The HTTP API (for the app) and the MCP server (for agents) both
// call these functions, so they can never disagree. Agents get no way to
// approve or send: those exist only behind the app's buttons.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { approvalHash, gmailComposeUrl, WEEKLY_CAP } from "./approval.ts";
import { lintMessage } from "./lint.ts";
import { loadTruth } from "./truth.ts";
import {
  LANES,
  type Card,
  type CardDetail,
  type CardKind,
  type Draft,
  type Lane,
  type Note,
  type Outcome,
  type Person,
  type ProductSummary,
  type Rule,
  type Run,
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

const toCard = (r: Row): Card => ({
  id: n(r.id),
  product: s(r.product),
  kind: s(r.kind) as CardKind,
  lane: s(r.lane) as Lane,
  title: s(r.title),
  summary: s(r.summary),
  whyNow: s(r.why_now),
  sourceUrl: sn(r.source_url),
  sourceName: s(r.source_name),
  play: sn(r.play),
  fit: n(r.fit),
  urgency: n(r.urgency),
  personId: r.person_id === null ? null : n(r.person_id),
  truthVersion: s(r.truth_version),
  createdAt: s(r.created_at),
  updatedAt: s(r.updated_at),
});

const toPerson = (r: Row): Person => ({
  id: n(r.id),
  name: s(r.name),
  email: sn(r.email),
  org: sn(r.org),
  url: sn(r.url),
  ownerProduct: s(r.owner_product),
});

const toDraft = (r: Row): Draft => ({
  cardId: n(r.card_id),
  to: s(r.recipient),
  subject: s(r.subject),
  body: s(r.body),
  approvedHash: sn(r.approved_hash),
  approvedAt: sn(r.approved_at),
  sentAt: sn(r.sent_at),
});

export interface SignalInput {
  product: string;
  kind?: CardKind;
  title: string;
  summary?: string;
  whyNow?: string;
  sourceUrl?: string;
  sourceName?: string;
  play?: string;
  fit?: number;
  urgency?: number;
  person?: { name: string; email?: string; org?: string; url?: string };
}

export type QuickAction = "write" | "watch" | "not_a_fit" | "skip" | "reopen";

export class Gtm {
  db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  private all(sql: string, ...p: SQLInputValue[]): Row[] {
    return this.db.prepare(sql).all(...p) as Row[];
  }
  private one(sql: string, ...p: SQLInputValue[]): Row | undefined {
    return this.db.prepare(sql).get(...p) as Row | undefined;
  }
  private run(sql: string, ...p: SQLInputValue[]): number {
    return Number(this.db.prepare(sql).run(...p).lastInsertRowid);
  }

  // ---- products and truth -------------------------------------------------

  register(repoDir: string): Truth {
    const t = loadTruth(repoDir);
    this.run(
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

  products(): ProductSummary[] {
    return this.all("select * from products order by name").map((p) => {
      const id = s(p.id);
      const counts = Object.fromEntries(LANES.map((l) => [l, 0])) as Record<Lane, number>;
      for (const c of this.all("select lane, count(*) as c from cards where product = ? group by lane", id)) {
        counts[s(c.lane) as Lane] = n(c.c);
      }
      let truthVersion = s(p.truth_version);
      try {
        truthVersion = this.truth(id).version;
      } catch {
        // A moved or broken repo keeps its last known version; the card list still loads.
      }
      return { id, name: s(p.name), dir: s(p.dir), truthVersion, counts };
    });
  }

  // ---- signals and cards --------------------------------------------------

  private upsertPerson(p: NonNullable<SignalInput["person"]>, product: string): number {
    if (p.email) {
      const found = this.one("select id from people where email = ?", p.email.toLowerCase());
      if (found) return n(found.id);
    } else if (p.url) {
      const found = this.one("select id from people where url = ?", p.url);
      if (found) return n(found.id);
    }
    return this.run(
      "insert into people (name, email, org, url, owner_product) values (?, ?, ?, ?, ?)",
      p.name,
      p.email ? p.email.toLowerCase() : null,
      p.org ?? null,
      p.url ?? null,
      product,
    );
  }

  addSignal(input: SignalInput): { card: Card; created: boolean } {
    const t = this.truth(input.product);
    if (input.sourceUrl) {
      const dup = this.one("select * from cards where product = ? and source_url = ?", input.product, input.sourceUrl);
      if (dup) return { card: toCard(dup), created: false };
    }
    const personId = input.person ? this.upsertPerson(input.person, input.product) : null;
    const clamp = (v: number | undefined, d: number) => Math.max(0, Math.min(100, Math.round(v ?? d)));
    const id = this.run(
      `insert into cards (product, kind, title, summary, why_now, source_url, source_name, play, fit, urgency, person_id, truth_version)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      input.product,
      input.kind ?? "signal",
      input.title,
      input.summary ?? "",
      input.whyNow ?? "",
      input.sourceUrl ?? null,
      input.sourceName ?? "manual",
      input.play ?? null,
      clamp(input.fit, 50),
      clamp(input.urgency, 50),
      personId,
      t.version,
    );
    return { card: this.card(id), created: true };
  }

  card(id: number): Card {
    const r = this.one("select * from cards where id = ?", id);
    if (!r) throw new GtmError(`No card ${id}.`, 404);
    return toCard(r);
  }

  detail(id: number): CardDetail {
    const card = this.card(id);
    const pr = card.personId === null ? undefined : this.one("select * from people where id = ?", card.personId);
    const dr = this.one("select * from drafts where card_id = ?", id);
    const notes = this.all("select * from notes where card_id = ? order by id", id).map(
      (r): Note => ({
        id: n(r.id),
        cardId: n(r.card_id),
        author: s(r.author) as Note["author"],
        kind: s(r.kind) as Note["kind"],
        body: s(r.body),
        createdAt: s(r.created_at),
      }),
    );
    const history = card.personId === null ? [] : this.touches(card.personId);
    let stale: boolean;
    try {
      stale = card.truthVersion !== this.truth(card.product).version && ["found", "writing", "approved"].includes(card.lane);
    } catch {
      // A moved or broken repo can't be compared; don't claim the card is stale.
      stale = false;
    }
    return { card, person: pr ? toPerson(pr) : null, draft: dr ? toDraft(dr) : null, notes, history, stale };
  }

  private touches(personId: number): Touch[] {
    return this.all("select * from touches where person_id = ? order by sent_at desc", personId).map((r) => ({
      id: n(r.id),
      personId: n(r.person_id),
      product: s(r.product),
      cardId: r.card_id === null ? null : n(r.card_id),
      sentAt: s(r.sent_at),
    }));
  }

  private setLane(id: number, lane: Lane): void {
    this.run("update cards set lane = ?, updated_at = datetime('now') where id = ?", lane, id);
  }

  private event(card: Card, action: string, reason: string | null = null): void {
    this.run("insert into events (card_id, product, action, reason) values (?, ?, ?, ?)", card.id, card.product, action, reason);
  }

  act(id: number, action: QuickAction, reason?: string): CardDetail {
    const card = this.card(id);
    switch (action) {
      case "write": {
        const person = card.personId === null ? undefined : this.one("select email from people where id = ?", card.personId);
        this.run(
          "insert into drafts (card_id, recipient) values (?, ?) on conflict(card_id) do nothing",
          id,
          s(person?.email),
        );
        this.setLane(id, "writing");
        break;
      }
      case "watch":
        this.addNote(id, "you", "note", "Watching this account.");
        break;
      case "not_a_fit": {
        if (!reason) throw new GtmError("Say why it isn't a fit, so the agents learn.");
        this.setLane(id, "closed");
        // Repeated reasons become a proposed rule you can accept.
        const same = n(
          this.one("select count(*) as c from events where product = ? and action = 'not_a_fit' and reason = ?", card.product, reason)?.c,
        );
        if (same + 1 >= 3) this.proposeRule(card.product, `Score down signals like these: "${reason}" (${same + 1} times).`, "click");
        break;
      }
      case "skip":
        this.setLane(id, "closed");
        break;
      case "reopen":
        this.setLane(id, "found");
        break;
    }
    this.event(card, action, reason ?? null);
    return this.detail(id);
  }

  // ---- writing, approving, sending ----------------------------------------

  checks(id: number) {
    const d = this.detail(id);
    const t = this.truth(d.card.product);
    const draft = d.draft ?? { to: "", subject: "", body: "" };
    // Figures from the brief are facts about them, so they count as backed too.
    const backed = [...t.claims.map((c) => c.text), d.card.summary, d.card.whyNow];
    return lintMessage(draft.subject, draft.body, { claimTexts: backed, avoid: t.voice.avoid, firstTouch: d.history.length === 0 });
  }

  saveDraft(id: number, input: { to: string; subject: string; body: string }): CardDetail {
    const card = this.card(id);
    if (card.lane === "sent") throw new GtmError("Already sent. Start a follow-up instead.", 409);
    const existing = this.one("select * from drafts where card_id = ?", id);
    const hash = approvalHash(input.to, input.subject, input.body);
    const keepApproval = existing && sn(existing.approved_hash) === hash;
    this.run(
      `insert into drafts (card_id, recipient, subject, body) values (?, ?, ?, ?)
       on conflict(card_id) do update set recipient = excluded.recipient, subject = excluded.subject, body = excluded.body,
       approved_hash = ?, approved_at = ?`,
      id,
      input.to.trim(),
      input.subject,
      input.body,
      keepApproval ? hash : null,
      keepApproval ? sn(existing?.approved_at) : null,
    );
    if (!keepApproval && card.lane === "approved") this.setLane(id, "writing");
    if (card.lane === "found") this.setLane(id, "writing");
    return this.detail(id);
  }

  approve(id: number): { detail: CardDetail; composeUrl: string } {
    const d = this.detail(id);
    const draft = d.draft;
    if (!draft || !draft.body.trim() || !draft.subject.trim()) throw new GtmError("Write a subject and a message first.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(draft.to)) throw new GtmError("Add the recipient's email address.");
    const blocking = this.checks(id).filter((c) => !c.ok && c.id === "claims");
    if (blocking.length) throw new GtmError(`Unbacked figures: ${blocking[0]?.value}. Add them to claims.md or cut them.`);
    if (d.person) {
      const recent = n(
        this.one("select count(*) as c from touches where person_id = ? and sent_at > datetime('now', '-7 days')", d.person.id)?.c,
      );
      if (recent >= WEEKLY_CAP) {
        throw new GtmError(`${d.person.name} already got an email from one of your products this week.`, 409);
      }
    }
    const hash = approvalHash(draft.to, draft.subject, draft.body);
    this.run("update drafts set approved_hash = ?, approved_at = datetime('now') where card_id = ?", hash, id);
    this.setLane(id, "approved");
    this.event(d.card, "approve");
    return { detail: this.detail(id), composeUrl: gmailComposeUrl(draft.to, draft.subject, draft.body) };
  }

  markSent(id: number): CardDetail {
    const d = this.detail(id);
    const draft = d.draft;
    if (!draft?.approvedHash) throw new GtmError("Approve the message before marking it sent.", 409);
    if (approvalHash(draft.to, draft.subject, draft.body) !== draft.approvedHash) {
      throw new GtmError("The text changed after you approved it. Approve again.", 409);
    }
    this.run("update drafts set sent_at = datetime('now') where card_id = ?", id);
    let personId = d.card.personId;
    if (personId === null) {
      personId = this.upsertPerson({ name: draft.to, email: draft.to }, d.card.product);
      this.run("update cards set person_id = ? where id = ?", personId, id);
    } else if (!d.person?.email) {
      this.run("update people set email = ? where id = ? and email is null", draft.to.toLowerCase(), personId);
    }
    this.run("insert into touches (person_id, product, card_id) values (?, ?, ?)", personId, d.card.product, id);
    this.setLane(id, "sent");
    this.event(d.card, "sent");
    return this.detail(id);
  }

  recordOutcome(id: number, outcome: Outcome, note?: string): CardDetail {
    const card = this.card(id);
    this.setLane(id, outcome === "replied" || outcome === "meeting" ? "replied" : "closed");
    this.addNote(id, "you", "outcome", note ? `${outcome}: ${note}` : outcome);
    this.event(card, `outcome:${outcome}`, note ?? null);
    return this.detail(id);
  }

  addNote(id: number, author: Note["author"], kind: Note["kind"], body: string): Note {
    this.card(id);
    const nid = this.run("insert into notes (card_id, author, kind, body) values (?, ?, ?, ?)", id, author, kind, body);
    const r = this.one("select * from notes where id = ?", nid);
    return { id: nid, cardId: id, author, kind, body, createdAt: s(r?.created_at) };
  }

  // ---- memory: rules and the run log --------------------------------------

  proposeRule(product: string, text: string, origin: Rule["origin"]): Rule {
    const dup = this.one("select * from rules where product = ? and text = ?", product, text);
    const id = dup ? n(dup.id) : this.run("insert into rules (product, text, origin) values (?, ?, ?)", product, text, origin);
    return this.rule(id);
  }

  private rule(id: number): Rule {
    const r = this.one("select * from rules where id = ?", id);
    if (!r) throw new GtmError(`No rule ${id}.`, 404);
    return {
      id: n(r.id),
      product: s(r.product),
      text: s(r.text),
      origin: s(r.origin) as Rule["origin"],
      status: s(r.status) as Rule["status"],
      createdAt: s(r.created_at),
    };
  }

  // Accepting a rule writes it into the repo's voice.md: you decide what becomes truth.
  decideRule(id: number, status: "accepted" | "rejected"): Rule {
    const rule = this.rule(id);
    if (rule.status !== "proposed") throw new GtmError("Already decided.", 409);
    this.run("update rules set status = ? where id = ?", status, id);
    if (status === "accepted") {
      const voicePath = join(this.truth(rule.product).dir, "voice.md");
      const current = existsSync(voicePath) ? readFileSync(voicePath, "utf8") : "# Voice\n\n## Rules\n";
      if (/^## Rules/m.test(current)) {
        writeFileSync(voicePath, current.replace(/^## Rules\n/m, `## Rules\n- ${rule.text}\n`));
      } else {
        appendFileSync(voicePath, `\n## Rules\n- ${rule.text}\n`);
      }
    }
    return this.rule(id);
  }

  logRun(product: string, agent: string, inputs: string[], outputs: string[]): Run {
    const t = this.truth(product);
    const id = this.run(
      "insert into runs (product, agent, inputs, outputs, truth_version) values (?, ?, ?, ?, ?)",
      product,
      agent,
      JSON.stringify(inputs),
      JSON.stringify(outputs),
      t.version,
    );
    return this.runs(product).find((r) => r.id === id) as Run;
  }

  runs(product?: string): Run[] {
    const rows = product
      ? this.all("select * from runs where product = ? order by id desc limit 200", product)
      : this.all("select * from runs order by id desc limit 200");
    return rows.map((r) => ({
      id: n(r.id),
      product: s(r.product),
      agent: s(r.agent),
      inputs: JSON.parse(s(r.inputs)) as string[],
      outputs: JSON.parse(s(r.outputs)) as string[],
      truthVersion: s(r.truth_version),
      createdAt: s(r.created_at),
    }));
  }

  playStats(product: string): { play: string; sends: number; replies: number; kill: boolean }[] {
    const t = this.truth(product);
    return t.plays.map((p) => {
      const sends = n(this.one("select count(*) as c from cards where product = ? and play = ? and lane in ('sent','replied','closed') and id in (select card_id from touches)", product, p.id)?.c);
      const replies = n(this.one("select count(*) as c from cards where product = ? and play = ? and lane = 'replied'", product, p.id)?.c);
      return { play: p.id, sends, replies, kill: sends >= t.kill.minSends && replies / Math.max(sends, 1) < t.kill.minReplyRate };
    });
  }

  state(): State {
    const cards = this.all("select * from cards order by (fit * 2 + urgency) desc, id desc").map(toCard);
    const rules = this.all("select * from rules order by id desc").map((r) => this.rule(n(r.id)));
    return { products: this.products(), cards, rules, runs: this.runs() };
  }
}
