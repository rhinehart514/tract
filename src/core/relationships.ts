// Relationships: where each person or company stands with one product, derived from what already
// happened and never typed in (docs/adr/0014). Asked (they said something), told (copy went to them,
// or a reply answering what they said), tried (a sign-up or install a tool tied to them), paid (a
// payment tied to them), left (a cancellation after their last payment). Quiet: nothing for a while.
// Every stage shows the evidence behind it, so no stage is ever a label someone set.
//
// Pure: the app, the server, the CLI and MCP all read relationships through this, and nothing about
// them is stored except which person a result was (src/signal/outcomes.ts). People data: it stays in
// Postgres on this machine and never goes into a .tract file (docs/adr/0002, 0011).

import { localDay } from "./dates.ts";
import { slugify } from "./text.ts";
import { after, promisesIn, waitingOf, type ThreadSide, type Touch, type Waiting } from "./thread.ts";
import type { Entity, EntityKind, Signal } from "./types.ts";

export const RELATIONSHIP_STAGES = ["asked", "told", "tried", "paid", "left"] as const;
export type RelationshipStage = (typeof RELATIONSHIP_STAGES)[number];

// Nothing new for this long and a relationship is quiet.
export const QUIET_DAYS = 30;

// The kinds of entity a relationship is with: people and companies, not pages or search queries.
const WITH: ReadonlySet<EntityKind> = new Set(["person", "company"]);
// Signals that are someone asking or saying something (not a market note or a tool's log).
const ASKING = new Set(["person", "inbound", "community", "search", "product", "calendar"]);

// Where a company or a practitioner is listed rather than speaking: what's read there is about them.
const LISTED = /\b(listings?|director(y|ies)|websites?|web ?sites?|registr(y|ies)|register|roster|yellow ?pages|homeadvisor|mapquest)\b/i;
// Whether what was read at this source is about them, not from them.
export const listedAt = (source: string): boolean => LISTED.test(source);
// Whether somebody said it themselves: a person, somewhere people speak. A company, or an entry in a
// directory, is on file and has said nothing.
export const saidItThemselves = (kind: EntityKind, sources: string[]): boolean => kind !== "company" && sources.some((s) => !listedAt(s));

export interface Step {
  stage: RelationshipStage;
  // When it happened (a day or a full time).
  on: string;
  // What happened, in a line, without the person's name: "Asked: “Can it export CSV?”".
  what: string;
  // The evidence: a signal, a piece of copy (and its item), or a result.
  ref: { signal?: number; asset?: string; item?: string; outcome?: number };
}

export interface Relationship {
  entity: Pick<Entity, "id" | "kind" | "name" | "email" | "org" | "url">;
  product: string;
  stage: RelationshipStage;
  // Nothing new for QUIET_DAYS (never true once they've left).
  quiet: boolean;
  // Whether they said it themselves (saidItThemselves): the rest are on file.
  said: boolean;
  // When they reached this stage, and the latest evidence of any kind.
  since: string;
  last: string;
  // Every piece of evidence, oldest first.
  steps: Step[];
  // What they asked, with its themes: the asks a shipped change can answer.
  asks: { signal: number; on: string; themes: string[] }[];
  // Their one thread across every channel, oldest first: what they said (a find, with its link), what
  // went to them (copy), and what came back tied to them (a reply, a call, a payment).
  thread: ThreadEntry[];
  // What copy that went to them promised, with a day, and nothing has gone to them since. `late`: due
  // before today.
  promises: { says: string; due: string; made: string; late: boolean; ref: { asset: string; item?: string } }[];
  // Who the thread waits on: you (they answered, you haven't) or them (no answer in 24 hours or more).
  waiting: Waiting | null;
}

export interface ThreadEntry {
  side: ThreadSide;
  on: string;
  // In a line, without their name: their words quoted, the copy's title, or what came back.
  what: string;
  // Where they said it, when the find has a link.
  link: string | null;
  ref: Step["ref"];
}

export interface RelationshipInput {
  product: string;
  entities: Pick<Entity, "id" | "kind" | "name" | "email" | "org" | "url">[];
  signals: (Pick<Signal, "id" | "entityId" | "kind" | "title" | "evidence" | "themes" | "observedAt" | "status" | "sourceName"> & { sourceUrl?: string | null })[];
  // Copy that went to someone: an email's recipient, the finds a reply answers, a template's items.
  // Its words, when given, are read for promises.
  copy: { id: string; title: string; body?: string; to: string | null; replies: number[]; delivered: { on: string } | null; items: { key: string; to: string | null; delivered: { on: string } | null }[] }[];
  // Results a tool tied to a person (src/signal/outcomes.ts). Results with no person are left out.
  outcomes: { id: number; kind: string; value: number; currency: string | null; observedAt: string; entityId: number | null; ref: string; event?: string | null }[];
  // YYYY-MM-DD.
  today: string;
  // Now, in milliseconds, for the 24-hour flag. The end of `today` when left out.
  now?: number;
}

// The local day of a stored day or timestamp: a delivery at 00:30Z is still yesterday evening west of
// Greenwich, the same day as a payment typed in as today (localDay, src/core/dates.ts).
const day = (iso: string) => {
  const t = iso.length > 10 ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(t) ? iso.slice(0, 10) : localDay(t);
};
const daysBetween = (from: string, to: string) => Math.round((Date.parse(day(to)) - Date.parse(day(from))) / 86_400_000);
// The address in "Jane <jane@acme.com>" or "jane@acme.com", lower case.
export const addressOf = (s: string | null | undefined): string | null => {
  const m = /[^\s<>@"]+@[^\s<>@"]+\.[^\s<>@"]+/.exec(s ?? "");
  return m ? m[0].toLowerCase() : null;
};
const clip = (s: string, n = 90) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const named = (title: string) => (title.trim() ? `“${clip(title, 60)}”` : "a reply");
const money = (v: number, cur: string) => `${cur === "USD" ? "$" : ""}${Number.isInteger(v) ? v : v.toFixed(2)}${cur === "USD" ? "" : ` ${cur}`}`;

// Results that are them answering, and want an answer back: a reply (a "no" too), a call, a booking.
const ANSWERS = new Set(["reply", "call", "booking"]);
const backWords = (o: RelationshipInput["outcomes"][number]): string => {
  if (o.kind === "reply") return o.event === "no" ? "Said no" : "Replied";
  if (o.kind === "call") return "Had a call";
  if (o.kind === "booking") return "Booked a call";
  if (o.kind === "signup") return "Signed up";
  if (o.kind === "install") return "Installed it";
  if (o.kind === "payment" || o.kind === "donation") return `${o.kind === "payment" ? "Paid" : "Gave"}${o.currency ? ` ${money(o.value, o.currency)}` : ""}`;
  if (o.kind === "cancel") return "Cancelled";
  return `${o.kind[0]?.toUpperCase() ?? ""}${o.kind.slice(1)}`;
};

// Order within one day: what was asked comes before the answer, the answer before the trial. Tools
// give a day or a full time, so days compare first and the stage settles the rest.
const RANK: Record<RelationshipStage, number> = { asked: 0, told: 1, tried: 2, paid: 3, left: 4 };
const byTime = (a: Step, b: Step) => day(a.on).localeCompare(day(b.on)) || RANK[a.stage] - RANK[b.stage] || a.on.localeCompare(b.on);

// The stage the evidence adds up to. Left only when the last cancellation came on or after the last
// payment (paying again brings them back); otherwise the furthest they got.
export const stageOf = (steps: Pick<Step, "stage" | "on">[]): RelationshipStage | null => {
  if (!steps.length) return null;
  const last = (s: RelationshipStage) => steps.filter((x) => x.stage === s).map((x) => x.on).sort().at(-1) ?? null;
  const left = last("left");
  const paid = last("paid");
  if (left && (!paid || day(left) >= day(paid))) return "left";
  if (paid) return "paid";
  if (last("tried")) return "tried";
  if (last("told")) return "told";
  return "asked";
};

export const relationshipsOf = (i: RelationshipInput): Relationship[] => {
  const steps = new Map<number, Step[]>();
  const asks = new Map<number, Relationship["asks"]>();
  const add = (entity: number, s: Step) => steps.set(entity, [...(steps.get(entity) ?? []), s]);
  const threads = new Map<number, ThreadEntry[]>();
  const say = (entity: number, t: ThreadEntry) => threads.set(entity, [...(threads.get(entity) ?? []), t]);
  const bodies = new Map(i.copy.map((c) => [c.id, c.body ?? ""]));
  const people = new Map(i.entities.filter((e) => WITH.has(e.kind)).map((e) => [e.id, e]));
  const byEmail = new Map<string, number>();
  for (const e of people.values()) {
    const a = addressOf(e.email);
    if (a && !byEmail.has(a)) byEmail.set(a, e.id);
  }

  // Asked: what they said, unless it was set aside as not for us (or is Claude's own note).
  const whose = new Map<number, number>();
  const sources = new Map<number, string[]>();
  for (const s of i.signals) {
    if (s.entityId === null || !people.has(s.entityId) || s.status === "dismissed" || !ASKING.has(s.kind) || s.sourceName.trim().toLowerCase() === "claude") continue;
    whose.set(s.id, s.entityId);
    sources.set(s.entityId, [...(sources.get(s.entityId) ?? []), s.sourceName]);
    add(s.entityId, { stage: "asked", on: s.observedAt, what: `Asked: “${clip(s.evidence || s.title)}”`, ref: { signal: s.id } });
    say(s.entityId, { side: "said", on: s.observedAt, what: `“${clip(s.evidence || s.title)}”`, link: s.sourceUrl ?? null, ref: { signal: s.id } });
    asks.set(s.entityId, [...(asks.get(s.entityId) ?? []), { signal: s.id, on: s.observedAt, themes: s.themes }]);
  }

  // Told: copy that went to them by address, or a reply answering something they said. One step per
  // piece of copy and person, however many of their asks it answers.
  for (const c of i.copy) {
    const told = new Set<number>();
    if (c.delivered) {
      const to = byEmail.get(addressOf(c.to) ?? "");
      if (to !== undefined) told.add(to);
      for (const id of c.replies) {
        const e = whose.get(id);
        if (e !== undefined) told.add(e);
      }
      for (const e of told) {
        add(e, { stage: "told", on: c.delivered.on, what: `Sent ${named(c.title)}`, ref: { asset: c.id } });
        say(e, { side: "sent", on: c.delivered.on, what: named(c.title), link: null, ref: { asset: c.id } });
      }
    }
    for (const it of c.items) {
      const e = byEmail.get(addressOf(it.to) ?? "");
      if (!it.delivered || e === undefined || told.has(e)) continue;
      told.add(e);
      add(e, { stage: "told", on: it.delivered.on, what: `Sent ${named(c.title)}`, ref: { asset: c.id, item: it.key } });
      say(e, { side: "sent", on: it.delivered.on, what: named(c.title), link: null, ref: { asset: c.id, item: it.key } });
    }
  }

  // Tried, paid, left: results a tool tied to them. Visits and replies say nothing about a stage, but
  // every result tied to them is in their thread, and a reply or a call wants an answer.
  const answered = new Set<number>();
  for (const o of i.outcomes) {
    if (o.entityId === null || !people.has(o.entityId)) continue;
    say(o.entityId, { side: "back", on: o.observedAt, what: backWords(o), link: null, ref: { outcome: o.id } });
    if (ANSWERS.has(o.kind)) answered.add(o.id);
    const via = ` (by ref ${o.ref})`;
    if (o.kind === "signup" || o.kind === "install") add(o.entityId, { stage: "tried", on: o.observedAt, what: `${o.kind === "signup" ? "Signed up" : "Installed it"}${via}`, ref: { outcome: o.id } });
    else if (o.kind === "payment") add(o.entityId, { stage: "paid", on: o.observedAt, what: `Paid${o.currency ? ` ${money(o.value, o.currency)}` : ""}${via}`, ref: { outcome: o.id } });
    else if (o.kind === "cancel") add(o.entityId, { stage: "left", on: o.observedAt, what: `Cancelled${via}`, ref: { outcome: o.id } });
  }

  const now = i.now ?? (() => {
    const [y, m, d] = i.today.split("-").map(Number) as [number, number, number];
    return new Date(y, m - 1, d, 23, 59, 59).getTime();
  })();
  const out: Relationship[] = [];
  for (const [id, raw] of steps) {
    const e = people.get(id);
    const stage = stageOf(raw);
    if (!e || !stage) continue;
    const sorted = [...raw].sort(byTime);
    const last = sorted.at(-1)?.on ?? i.today;
    // When they reached the stage they're at: its first step since they last left (paying again
    // after leaving starts "paid" over), or for "left" the last cancellation.
    const lastLeft = sorted.filter((s) => s.stage === "left").at(-1)?.on ?? "";
    const mine = sorted.filter((s) => s.stage === stage);
    const since = (stage === "left" ? mine.at(-1) : (mine.find((s) => day(s.on) >= day(lastLeft)) ?? mine[0]))?.on ?? last;
    const thread = [...(threads.get(id) ?? [])].sort((a, b) => (after(a, b) ? 1 : after(b, a) ? -1 : 0));
    const touch = (t: ThreadEntry): Touch => ({ side: t.side, on: t.on });
    const sent = thread.filter((t) => t.side === "sent");
    const answers = thread.filter((t) => t.side === "said" || (t.side === "back" && answered.has(t.ref.outcome ?? -1)));
    const latestAnswer = answers.at(-1);
    const waiting = waitingOf({ sent: sent.map(touch), answers: answers.map(touch), heard: thread.filter((t) => t.side !== "sent").map(touch), repliedTo: latestAnswer?.side === "back", now });
    // A promise stays open until something else goes to them after it.
    const promises = sent.flatMap((s) =>
      promisesIn(bodies.get(s.ref.asset ?? "") ?? "", s.on)
        .filter(() => !sent.some((x) => after({ side: "sent", on: x.on }, { side: "sent", on: s.on })))
        .map((p) => ({ ...p, made: s.on, late: p.due < i.today, ref: { asset: s.ref.asset ?? "", ...(s.ref.item ? { item: s.ref.item } : {}) } })),
    );
    out.push({ entity: e, product: i.product, stage, quiet: stage !== "left" && daysBetween(last, i.today) >= QUIET_DAYS, said: saidItThemselves(e.kind, sources.get(id) ?? []), since, last, steps: sorted, asks: asks.get(id) ?? [], thread, promises, waiting });
  }
  // Furthest along first (those who left last), then the most recent.
  const order = (r: Relationship) => (r.stage === "left" ? -1 : RANK[r.stage]);
  return out.sort((a, b) => order(b) - order(a) || (a.last < b.last ? 1 : a.last > b.last ? -1 : a.entity.id - b.entity.id));
};

export type StageCounts = Record<RelationshipStage, number> & { quiet: number };
export const countsOf = (rs: Pick<Relationship, "stage" | "quiet">[]): StageCounts => {
  const c: StageCounts = { asked: 0, told: 0, tried: 0, paid: 0, left: 0, quiet: 0 };
  for (const r of rs) {
    c[r.stage] += 1;
    if (r.quiet) c.quiet += 1;
  }
  return c;
};
// "3 asked · 1 paid · 2 quiet", or null with nobody. Counts only: no names.
export const peopleLine = (c: StageCounts): string | null => {
  const parts = RELATIONSHIP_STAGES.filter((s) => c[s]).map((s) => `${c[s]} ${s}`);
  if (c.quiet) parts.push(`${c.quiet} quiet`);
  return parts.length ? parts.join(" · ") : null;
};

// ---- You asked, we shipped ----

export interface Shipped {
  // A merged change (its id), a commit (its short sha) or a piece of copy that went out (its id).
  kind: "change" | "commit" | "copy";
  id: string;
  // What it says: a change's or commit's title, or the copy's words.
  text: string;
  on: string;
  // The link that makes it an answer, when it has one: the theme a change was built for, and the
  // asks (signals) it or a piece of copy answers. Without either, only its words can suggest it.
  theme?: string;
  answers?: number[];
}

export interface AnsweredAsks {
  // The theme they asked about, as they were tagged ("csv export").
  theme: string;
  // The latest thing that shipped it.
  shipped: Shipped;
  // True when the shipped thing is linked to the ask (built for its theme, or answering those asks).
  // False when only its words name the theme: a suggestion the person confirms, never "it shipped".
  sure: boolean;
  // Everyone still at "asked" whose ask on this theme came before it.
  people: { entity: number; name: string; email: string | null; signals: number[] }[];
}

const STOP = new Set(["the", "and", "for", "with", "a", "an", "of", "to", "in", "on", "it", "is", "more", "better", "need", "needs", "want", "wants", "add", "adds", "added", "please", "new", "way", "via"]);
const stem = (w: string): string => {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
};
const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !STOP.has(w)).map(stem);
const themeOf = (t: string): string => t.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

// Whether a shipped thing's words name the theme: every word the theme carries, in any form
// ("CSV export" matches "Export to CSV", "Exports CSVs"). A theme of only filler words names nothing.
// Words alone only ever suggest that something shipped (answeredAsks' `sure: false`).
export const answersTheme = (theme: string, text: string): boolean => {
  const want = words(theme);
  if (!want.length) return false;
  const have = new Set(words(text));
  return want.every((w) => have.has(w));
};

// Whether a shipped thing is linked to one ask: it answers that signal, or it is a change built for
// that theme and merged on or after the ask.
const linked = (s: Shipped, theme: string, ask: { signal: number; on: string }): boolean =>
  (s.answers ?? []).includes(ask.signal) || (!!s.theme && themeOf(s.theme) === theme && day(s.on) >= day(ask.on));
const isLinked = (s: Shipped): boolean => !!s.theme || !!s.answers?.length;

// Groups of asks a shipped change answers: per theme, the people still at "asked" whose ask came on
// or before the latest thing that shipped it. A group is sure when what shipped is linked to the ask;
// one found only by words is a suggestion, and a person in a sure group is never in a suggestion.
// Sure groups first, then most people first.
export const answeredAsks = (rs: Relationship[], shipped: Shipped[]): AnsweredAsks[] => {
  const groups = new Map<string, AnsweredAsks>();
  // The newest; on a tie (two commits in one second), the first given: git lists the newest first.
  const latest = (xs: Shipped[]) => [...xs].sort((x, y) => y.on.localeCompare(x.on))[0];
  for (const r of rs) {
    if (r.stage !== "asked") continue;
    for (const a of r.asks) {
      for (const theme of a.themes) {
        const t = themeOf(theme);
        const strong = latest(shipped.filter((s) => linked(s, t, a)));
        // Words never stand in for a link: a linked thing that answers other asks doesn't suggest this one.
        const answer = strong ?? latest(shipped.filter((s) => !isLinked(s) && day(s.on) >= day(a.on) && answersTheme(t, s.text)));
        if (!answer) continue;
        const sure = !!strong;
        const key = `${sure ? "sure" : "maybe"}:${t}`;
        const g = groups.get(key) ?? { theme: t, shipped: answer, sure, people: [] };
        if (answer.on > g.shipped.on) g.shipped = answer;
        const me = g.people.find((p) => p.entity === r.entity.id);
        if (me) {
          if (!me.signals.includes(a.signal)) me.signals.push(a.signal);
        } else g.people.push({ entity: r.entity.id, name: r.entity.name, email: addressOf(r.entity.email), signals: [a.signal] });
        groups.set(key, g);
      }
    }
  }
  // In each group, whoever asked first comes first.
  const firstAsk = new Map(rs.map((r) => [r.entity.id, r.asks.map((a) => a.on).sort()[0] ?? ""]));
  for (const g of groups.values()) g.people.sort((a, b) => (firstAsk.get(a.entity) ?? "").localeCompare(firstAsk.get(b.entity) ?? "") || a.entity - b.entity);
  // Someone a linked change answers is never also in a suggestion for that theme.
  const sureOf = new Map<string, Set<number>>();
  for (const g of groups.values()) if (g.sure) sureOf.set(g.theme, new Set(g.people.map((p) => p.entity)));
  for (const g of groups.values()) if (!g.sure) g.people = g.people.filter((p) => !sureOf.get(g.theme)?.has(p.entity));
  // One person in two themes answered by the same change shows once, under the theme with more people.
  const sorted = [...groups.values()].sort((a, b) => Number(b.sure) - Number(a.sure) || b.people.length - a.people.length || a.theme.localeCompare(b.theme));
  const seen = new Map<number, string>();
  return sorted
    .map((g) => ({
      ...g,
      people: g.people.filter((p) => {
        const was = seen.get(p.entity);
        if (was && was === `${g.shipped.kind}:${g.shipped.id}`) return false;
        seen.set(p.entity, `${g.shipped.kind}:${g.shipped.id}`);
        return true;
      }),
    }))
    .filter((g) => g.people.length);
};

// What the person reads for a suggestion: words only, so a question, never "it shipped".
export const maybeShippedTitle = (theme: string): string => `Looks like ${theme} may have shipped: say so?`;
// The Inbox id of a suggestion for one theme.
export const maybeShippedId = (theme: string): string => `maybe-shipped-${slugify(theme, 50) || "theme"}`;

// The copy id the replies to one group are drafted under: asked-csv-export.
export const askedAssetId = (theme: string): string => `asked-${slugify(theme, 50) || "theme"}`;
