// What the person is looking at, and one run's review.
//
// The view: the app posts its viewport (in board units), selection, mode, layout, page and open card as
// they change. The latest per product is kept in Postgres with when it came, so an agent on tract mcp,
// which runs in its own process, can read it through get_view. Like an agent's presence it's short-lived:
// older than two minutes means the app isn't open. Nothing here is worth keeping across an import.
//
// The review: everything one run did, in the order a person judges it (docs/explorations/visual-canvas.md,
// section 3): the board's changes with their words before and after, the proposals it filed with their
// ripple across the copy that names the value, the copy it suggested drawn in its frame, and the code
// changes it proposed with their pull request. Keep and Undo stay the person's.

import { countedFit, names, resolveCard, type BoardCard, type CardsInput, type FrameFit, type FrameId, type NamedValueId } from "../core/cards.ts";
import { renderCitations } from "../core/claimtext.ts";
import { DEFAULT_FRAME, FRAME_SPECS } from "../core/distribution.ts";
import { namedValues, type NamedValue } from "../core/offers.ts";
import { ASSET_CHANNEL, isRefKind, type AgentRun, type ArchNode, type Architecture, type Asset, type AssetKind, type CodeChange, type NodeKind, type Offer, type Proposal } from "../core/types.ts";
import { json, str, type Sql } from "../shared/sql.ts";
import { diffBoards } from "./activity.ts";

// ------------------------------------------------------------------ the view

export const VIEW_MODES = ["think", "run"] as const;
export const VIEW_LAYOUTS = ["map", "flow", "tree", "list"] as const;
// After this long without a word from the app, it isn't open.
export const VIEW_FRESH_MS = 2 * 60_000;

export interface BoardView {
  page: string;
  mode: (typeof VIEW_MODES)[number];
  layout: (typeof VIEW_LAYOUTS)[number];
  // The part of the board in view, in board units, and the zoom it's drawn at.
  viewport: { x: number; y: number; w: number; h: number; zoom: number } | null;
  // The browser window it's seen in, in pixels: a picture opens at the same size.
  screen: [number, number] | null;
  selection: string[];
  // The card open in the panel.
  card: string | null;
}
export interface SeenView extends BoardView {
  at: string;
  // Where the app that sent it is served (http://127.0.0.1:<port>), for taking its picture.
  origin: string;
}

export interface BoardViews {
  set(product: string, v: BoardView, origin: string): Promise<void>;
  // The latest view while it's fresh; null when the app hasn't said anything for a while.
  latest(product: string, freshMs?: number): Promise<SeenView | null>;
}

export const createViews = (db: Sql): BoardViews => ({
  async set(product, v, origin) {
    await db.run("insert into board_views (product, view, origin, at) values (?, ?, ?, ?) on conflict (product) do update set view = excluded.view, origin = excluded.origin, at = excluded.at", product, JSON.stringify(v), origin, new Date().toISOString());
  },
  async latest(product, freshMs = VIEW_FRESH_MS) {
    const r = await db.one("select view, origin, at from board_views where product = ?", product);
    if (!r || Date.now() - Date.parse(str(r.at)) >= freshMs) return null;
    const v = json<BoardView | null>(r.view, null);
    return v ? { ...v, at: str(r.at), origin: str(r.origin) } : null;
  },
});

// ------------------------------------------------------------------ the review

// What a proposal does to the copy that names the value it changes (core/ripple.ts on the ripple track
// computes the same; a proposal that carries one is shown as it came).
export interface Ripple {
  copy: { asset: string; card: string | null; was: string; now: string; fit?: FrameFit; lapses: boolean }[];
  facts: { claim: string; was: string; now: string }[];
  checks: { asset: string; fails: string[] }[];
}

export interface ReviewCard {
  id: string;
  kind: NodeKind;
  label: string;
  // Its words before and after the run; null where it didn't exist.
  was: string | null;
  now: string | null;
}
export interface ReviewLine {
  from: string;
  to: string;
  fromLabel: string;
  toLabel: string;
  label: string | null;
  says: string | null;
  // Drawn by the run, or taken away by it.
  drawn: boolean;
}
export interface ReviewProposal {
  id: number;
  kind: Proposal["kind"];
  // In plain words: "Price: $19/mo → $24/mo".
  title: string;
  changes: { what: string; was: string; now: string }[];
  rationale: string;
  status: Proposal["status"];
  // The Inbox item a person decides it in.
  inbox: string;
  ripple: Ripple | null;
}
export interface ReviewCopy {
  asset: string;
  kind: AssetKind;
  title: string;
  frame: FrameId;
  // The words as they'd read, named values filled in.
  shown: { title: string; body: string };
  fit: FrameFit;
  why: string;
  card: string | null;
  inbox: string;
}
export interface ReviewCode {
  id: number;
  title: string;
  status: CodeChange["status"];
  pr: string | null;
  inbox: string;
}
export interface RunReview {
  run: Pick<AgentRun, "id" | "agent" | "prompt" | "startedAt" | "lastAt" | "settled" | "changes">;
  board: { added: ReviewCard[]; changed: ReviewCard[]; removed: ReviewCard[]; moved: { id: string; label: string; from: [number, number]; to: [number, number] }[]; lines: ReviewLine[] };
  proposals: ReviewProposal[];
  copy: ReviewCopy[];
  code: ReviewCode[];
}

export interface ReviewPorts {
  runs(product: string): Promise<AgentRun[]>;
  offer(product: string): Promise<Offer>;
  assets(product: string): Promise<Asset[]>;
  proposals(product: string): Promise<Proposal[]>;
  changes(product: string): Promise<CodeChange[]>;
  board(product: string): Promise<Architecture>;
}

// What a card says, as one block of plain text: its words, or what a lens card points at.
export const wordsOf = (n: ArchNode): string => {
  switch (n.kind) {
    case "named":
      return `Shows ${n.value?.startsWith("fact:") ? `the fact ${n.value.slice(5)}` : (n.value ?? "a value")}`;
    case "copy":
      return `Shows the copy ${n.copy ?? "?"}${n.frame ? ` in ${n.frame}` : ""}`;
    case "fact":
      return `Shows the fact ${n.claim ?? "?"}`;
    case "number":
      return `Counts ${!n.source ? "nothing yet" : n.source.from === "bet" ? "the bet" : n.source.from === "results" ? `results for ${n.source.asset}` : `${n.source.label} on ${n.source.card}`}`;
    default:
      return [n.label, n.notes].filter((x) => x?.trim()).join("\n");
  }
};
// What a resolved lens card says, as the board shows it.
export const lensWords = (c: BoardCard): string => {
  switch (c.kind) {
    case "named":
      return `${c.label}: ${c.reads}`;
    case "copy":
      return [c.shown.title, c.shown.body].filter((x) => x.trim()).join("\n") || `Copy in ${FRAME_SPECS[c.frame].label}`;
    case "fact":
      return c.text;
    case "number":
      return c.label;
    case "missing":
      return c.says;
    case "note":
      return c.text;
    default:
      return wordsOf(c.node);
  }
};
const labelOf = (n: ArchNode | undefined, id: string): string => (n ? (n.label.trim() || wordsOf(n)).split("\n")[0] || id : id);

// Times from Postgres (YYYY-MM-DD HH:MM:SS, UTC) and from JavaScript (ISO), as milliseconds.
const ms = (t: string): number => Date.parse(/T/.test(t) ? t : `${t.replace(" ", "T")}Z`);
// Agents name themselves loosely ("claude", "Claude Code", "agent"): the same one either way.
const agentKey = (a: string): string => {
  const t = a.trim().toLowerCase();
  if (!t || t === "agent" || t === "an agent") return "";
  return t.startsWith("claude") ? "claude code" : t;
};
const sameAgent = (a: string, b: string): boolean => {
  const x = agentKey(a);
  const y = agentKey(b);
  return !x || !y || x === y;
};

const fillIn = (text: string, values: NamedValue[]): string => (/\{[a-z0-9_.-]+\}/i.test(text) ? renderCitations(text, values) : text);
// The kind of copy a frame's channel takes, and the frame copy of a kind is drawn in.
export const kindForFrame = (frame: FrameId): AssetKind => (Object.entries(ASSET_CHANNEL).find(([, c]) => c === FRAME_SPECS[frame].channel)?.[0] as AssetKind | undefined) ?? "page";
export const frameForAsset = (a: Pick<Asset, "kind">, board: Architecture, id: string): FrameId => board.nodes.find((n) => n.kind === "copy" && n.copy === id && n.frame)?.frame ?? DEFAULT_FRAME[ASSET_CHANNEL[a.kind]];

// The offer with one value changed: the product's line, or one GTM's own.
const withValue = (o: Offer, value: NamedValueId, to: string, gtm: string | null): Offer => {
  if (value.startsWith("fact:")) return { ...o, claims: o.claims.map((c) => (c.id === value.slice(5) ? { ...c, text: to } : c)) };
  const key = value as "promise" | "price" | "offer";
  if (gtm) return { ...o, gtms: o.gtms.map((g) => (g.id === gtm ? { ...g, [key]: to, own: g.own.includes(key) ? g.own : [...g.own, key] } : g)) };
  return key === "promise" ? { ...o, primaryPromise: to } : { ...o, [key]: to };
};

// Every piece of copy that names the value, read as it is and as it would read after the change.
export const rippleOf = (o: Offer, assets: Asset[], board: Architecture, value: NamedValueId, to: string, gtm: string | null): Ripple => {
  const next = withValue(o, value, to, gtm);
  const copy = assets.flatMap((a) => {
    const raw = `${a.title}\n${a.body}`;
    const token = value.startsWith("fact:") ? value.slice(5) : value;
    const hit = gtm ? raw.includes(`{${token}.${gtm}}`) || (names(raw, value) && a.gtm === gtm) : names(raw, value) && !raw.match(new RegExp(`\\{${token}\\.`, "i"));
    if (!hit) return [];
    const values = namedValues(next, a.gtm);
    const now = { title: fillIn(a.title, values), body: fillIn(a.body, values) };
    const was = `${a.shown.title}\n${a.shown.body}`.trim();
    const is = `${now.title}\n${now.body}`.trim();
    if (was === is) return [];
    const card = board.nodes.find((n) => n.kind === "copy" && n.copy === a.id)?.id ?? a.card ?? null;
    return [{ asset: a.id, card, was, now: is, fit: countedFit(frameForAsset(a, board, a.id), now), lapses: Boolean(a.approved) }];
  });
  return { copy, facts: [], checks: [] };
};

const OFFER_FIELDS: { key: string; value: NamedValueId | null; what: string }[] = [
  { key: "message", value: "promise", what: "Promise" },
  { key: "price", value: "price", what: "Price" },
  { key: "offer", value: "offer", what: "Offer" },
  { key: "buyer", value: null, what: "Buyer" },
];

const isRipple = (r: unknown): r is Ripple => Boolean(r && typeof r === "object" && Array.isArray((r as Ripple).copy));

export const reviewProposal = (p: Proposal, o: Offer, assets: Asset[], board: Architecture): ReviewProposal => {
  const base = { id: p.id, kind: p.kind, rationale: p.rationale, status: p.status, inbox: `proposal-${p.id}` };
  const carried = isRipple(p.payload.ripple) ? p.payload.ripple : null;
  if (p.kind === "offer") {
    const gtm = typeof p.payload.gtm === "string" ? p.payload.gtm : null;
    const here = gtm ? o.gtms.find((g) => g.id === gtm) : null;
    const current = (k: string): string => (k === "message" ? (here?.promise ?? o.primaryPromise) : k === "price" ? (here?.price ?? o.price) : k === "offer" ? (here?.offer ?? o.offer) : "");
    const fields = OFFER_FIELDS.filter((f) => typeof p.payload[f.key] === "string");
    const changes = fields.map((f) => ({ what: f.what, was: current(f.key), now: String(p.payload[f.key]) }));
    const merged: Ripple = { copy: [], facts: [], checks: [] };
    for (const f of fields) if (f.value) merged.copy.push(...rippleOf(o, assets, board, f.value, String(p.payload[f.key]), gtm).copy);
    const title = changes.map((c) => `${c.what}${gtm ? ` (${here?.name ?? gtm})` : ""}`).join(", ") || "The offer";
    return { ...base, title, changes, ripple: carried ?? (merged.copy.length ? merged : null) };
  }
  if (p.kind === "claim" || p.kind === "fact") {
    const id = String(p.payload.claim ?? "");
    const c = [...o.claims, ...o.held].find((x) => x.id === id);
    const text = typeof p.payload.text === "string" ? p.payload.text : null;
    const changes = p.payload.drop ? [{ what: "Fact", was: c?.text ?? id, now: "Dropped" }] : [...(text !== null ? [{ what: "Fact", was: c?.text ?? "", now: text }] : []), ...(typeof p.payload.proof === "string" ? [{ what: "Proof", was: c?.anchor?.raw ?? "", now: p.payload.proof }] : [])];
    const ripple = carried ?? (text !== null && c ? rippleOf(o, assets, board, `fact:${id}`, text, null) : null);
    return { ...base, title: c ? `The fact “${c.id}”` : `A new fact, “${id}”`, changes, ripple: ripple && (ripple.copy.length || ripple.facts.length) ? ripple : null };
  }
  if (p.kind === "rule") {
    const scope = String(p.payload.scope ?? "global");
    return { ...base, title: `A rule${scope === "global" ? "" : ` for ${scope}`}`, changes: [{ what: String(p.payload.kind ?? "rule"), was: "", now: String(p.payload.value ?? "") }], ripple: carried };
  }
  return { ...base, title: p.kind === "subject" ? "Two names for one thing" : "A proposal", changes: [], ripple: carried };
};

export interface RunReviews {
  review(product: string, run: string): Promise<RunReview | null>;
}

export const createRunReviews = (db: Sql, ports: ReviewPorts): RunReviews => ({
  async review(product, runId) {
    const runs = await ports.runs(product);
    const run = runs.find((r) => r.id === runId);
    if (!run) return null;
    // The run's time: from its start until the same agent's next run began (or now).
    const start = Math.floor(ms(run.startedAt) / 1000) * 1000;
    const next = runs.filter((r) => r.id !== run.id && sameAgent(r.agent, run.agent) && ms(r.startedAt) > ms(run.startedAt)).map((r) => ms(r.startedAt));
    const end = next.length ? Math.min(...next) : Number.POSITIVE_INFINITY;
    const during = (t: string) => {
      const at = ms(t);
      return at >= start && at < end;
    };

    // The board before the run's first write and after its last, from the activity it recorded.
    const rows = await db.all("select id, page, board from activity where product = ? and run = ? and board is not null order by id", product, runId);
    const first = rows[0];
    const last = rows.at(-1);
    const after = last ? json<Architecture | null>(last.board, null) : null;
    const prior = first ? await db.one("select board from activity where product = ? and page = ? and board is not null and id < ? order by id desc limit 1", product, str(first.page), first.id ?? 0) : null;
    const before = prior ? json<Architecture | null>(prior.board, null) : null;
    const [offer, assets, proposals, changes, now] = await Promise.all([ports.offer(product), ports.assets(product), ports.proposals(product), ports.changes(product), ports.board(product)]);
    // A lens card reads as what it shows; copy that's only a suggestion so far reads as the suggestion.
    const page = first ? str(first.page) : "";
    const gtmOffer = offer.gtms.find((g) => g.id === page) ?? { id: page, name: page, promise: offer.primaryPromise, offer: offer.offer, price: offer.price, audiences: offer.audiences, own: [] };
    const shownAssets = assets.map((a) => (a.shown.title || a.shown.body || !a.suggested ? a : { ...a, shown: { title: fillIn(a.suggested.title, namedValues(offer, a.gtm)), body: fillIn(a.suggested.body, namedValues(offer, a.gtm)) } }));
    const lensInput = (b: Architecture): CardsInput => ({ board: b, offer: gtmOffer, claims: [...offer.claims, ...offer.pricingTiers, ...offer.held], assets: shownAssets, readings: {}, results: {}, bet: null });
    const said = (n: ArchNode, b: Architecture): string => (isRefKind(n.kind) ? lensWords(resolveCard(n, lensInput(b))) : wordsOf(n));
    const named = (n: ArchNode | undefined, b: Architecture | null, id: string): string => (n && b && isRefKind(n.kind) ? said(n, b).split("\n")[0] || id : labelOf(n, id));
    const board: RunReview["board"] = { added: [], changed: [], removed: [], moved: [], lines: [] };
    if (after) {
      const d = diffBoards(before, after);
      const was = new Map((before?.nodes ?? []).map((n) => [n.id, n]));
      const is = new Map(after.nodes.map((n) => [n.id, n]));
      const card = (id: string): ReviewCard => {
        const w = was.get(id);
        const n = is.get(id) ?? w;
        const isNow = is.get(id);
        return { id, kind: n?.kind ?? "note", label: isNow ? named(isNow, after, id) : named(w, before, id), was: w && before ? said(w, before) : null, now: isNow ? said(isNow, after) : null };
      };
      board.added = d.added.map(card);
      board.changed = d.changed.map(card);
      board.removed = d.removed.map(card);
      board.moved = d.moved.flatMap((id) => {
        const w = was.get(id)?.at;
        const n = is.get(id);
        return w && n?.at ? [{ id, label: named(n, after, id), from: w, to: n.at }] : [];
      });
      const key = (e: { from: string; to: string }) => `${e.from}->${e.to}`;
      const wasEdges = new Map((before?.edges ?? []).map((e) => [key(e), e]));
      const isEdges = new Map(after.edges.map((e) => [key(e), e]));
      const label = (id: string) => (is.has(id) ? named(is.get(id), after, id) : named(was.get(id), before, id));
      for (const e of after.edges) {
        const o = wasEdges.get(key(e));
        if (!o || o.label !== e.label || o.says !== e.says) board.lines.push({ from: e.from, to: e.to, fromLabel: label(e.from), toLabel: label(e.to), label: e.label ?? null, says: e.says ?? null, drawn: true });
      }
      for (const e of before?.edges ?? []) if (!isEdges.has(key(e)) && is.has(e.from) && is.has(e.to)) board.lines.push({ from: e.from, to: e.to, fromLabel: label(e.from), toLabel: label(e.to), label: e.label ?? null, says: e.says ?? null, drawn: false });
    }

    // Work that recorded its run matches by id, exactly. Older rows with no run fall back to the guess:
    // the same agent, between this run's start and that agent's next run.
    const ours = (x: { run?: string | null; by: string; at: string }): boolean => (x.run ? x.run === run.id : sameAgent(x.by, run.agent) && during(x.at));
    const filed = proposals.filter((p) => ours({ run: p.run, by: p.proposedBy, at: p.createdAt })).sort((a, b) => a.id - b.id);
    const copy = assets.flatMap((a): ReviewCopy[] => {
      const s = a.suggested;
      if (!s || !ours(s)) return [];
      const values = namedValues(offer, a.gtm);
      const shown = { title: fillIn(s.title, values), body: fillIn(s.body, values) };
      const frame = frameForAsset(a, now, a.id);
      const card = now.nodes.find((n) => n.kind === "copy" && n.copy === a.id)?.id ?? a.card ?? null;
      return [{ asset: a.id, kind: a.kind, title: shown.title || a.id, frame, shown, fit: countedFit(frame, shown), why: s.why, card, inbox: `copy-${a.id}` }];
    });
    const code = changes.filter((c) => ours({ run: c.run, by: c.proposedBy, at: c.createdAt })).map((c) => ({ id: c.id, title: c.title, status: c.status, pr: c.pr?.url ?? null, inbox: `change-${c.id}` }));
    return {
      run: { id: run.id, agent: run.agent, prompt: run.prompt, startedAt: run.startedAt, lastAt: run.lastAt, settled: run.settled, changes: run.changes },
      board,
      proposals: filed.map((p) => reviewProposal(p, offer, assets, now)),
      copy,
      code,
    };
  },
});
