// Shipping a frame (docs/adr/0023, docs/canvas.md): the contract between the board, the server and the
// diff drawer. A frame is shipped only by a person's click, after the drawer showed exactly what changes.
// No MCP tool ships (docs/adr/0001).
//
// HTTP (src/server/http.ts):
//   POST /api/products/:product/frames/:frame/ship  { base: Rev, dry: true }
//     -> ShipDiff: what shipping would change. Writes nothing.
//   POST /api/products/:product/frames/:frame/ship  { base: Rev, dry?: false, how: ShipHow, holds: string[] }
//     -> ShipResult. `holds`: the hold ids the person saw in the diff they're answering; a ship whose
//        holds changed since is refused with the new diff, never shipped on an older picture.
//   POST /api/products/:product/frames/:frame/fork  { base: Rev, value?: { id: FrameValue; to: string } }
//     -> FrameFork: the frame copied beside itself, its copy forked, and (when given) one value set on
//        the copy only.
//
//   POST /api/products/:product/frames/:frame/ship/undo  { step }
//     -> takes back an applied ship: the .tract file as it was, values and copy included.
//
// The pure helpers are below the types; the server (src/truth/ship.ts) reads the store and the file.

import type { BoardOp, NewCard, Rev } from "./boardops.ts";
import type { FlagCheck } from "./cards.ts";
import { FLAG_CHECKS, names, priceProofOf, priceTrouble, sizeOf, type Point } from "./cards.ts";
import { boardChecks, type FlagInput } from "./flagchecks.ts";
import { renderCitations } from "./claimtext.ts";
import type { GtmOffer } from "./offers.ts";
import { priceWords, type StripePrice } from "./stripe.ts";
import { FRAME_VALUES, type FrameValue, type ArchNode, type Architecture, type Asset, type BoardFrame, type Claim } from "./types.ts";
import type { FrameId } from "./distribution.ts";

export const SHIP_HOWS = ["apply", "pr"] as const;
// apply: write the main GTM in the .tract file now. pr: write it on a new branch and open a pull request
// through the person's own gh (src/truth/pullrequest.ts); merging is their yes.
export type ShipHow = (typeof SHIP_HOWS)[number];

// One file the ship writes, before and after, whole (the drawer renders the diff).
export interface ShipFileDiff {
  path: string;
  before: string;
  after: string;
}

// One piece of copy in the frame, as the main GTM reads it now and after the ship.
export interface ShipCopyDiff {
  asset: string;
  card: string;
  frame: FrameId;
  was: { title: string; body: string };
  now: { title: string; body: string };
  // approved: ships as approved. needs-approval: a person must approve it first (a draft, a suggestion).
  // lapses: approved now, and the ship takes its approval back until a person reads it again.
  approval: "approved" | "needs-approval" | "lapses";
  // Copy outside the frame that names a value the ship changes: it isn't shipped, but its words change
  // with the GTM's value (and an approval lapses). Never a hold.
  elsewhere?: true;
}

// A value the frame sets that the main GTM will read after the ship.
export interface ShipValueDiff {
  id: FrameValue;
  was: string;
  now: string;
}

// What the ship means for billing, read-only: Tract never changes Stripe. A price the copy will say
// against the Stripe price behind it.
export interface ShipBillingDiff {
  // The fact the price rests on (a stripe: proof), or null when no fact backs the price.
  fact: string | null;
  price: string | null;
  says: string;
  stripe: string | null;
  matches: boolean;
}

// Something that holds the ship until it's dealt with: a failing check on a card in the frame, the price
// gate, copy nobody approved, a stale base. Each has a stable id, so the person answers what they saw.
export interface ShipHold {
  id: string;
  card: string | null;
  check: FlagCheck | "approval" | "stale";
  says: string;
}

export interface ShipDiff {
  frame: string;
  base: Rev;
  values: ShipValueDiff[];
  copy: ShipCopyDiff[];
  billing: ShipBillingDiff[];
  files: ShipFileDiff[];
  holds: ShipHold[];
  // True when nothing holds it: the drawer's Ship buttons are live.
  ready: boolean;
}

export type ShipResult =
  // `step`: what takes an applied ship back (null for a pull request: closing it is the undo).
  // `live`: the copy the ship puts out (what a person then puts live, or what goes live when the pull request merges).
  | { ok: true; rev: Rev; how: ShipHow; pr: string | null; step: string | null; live: string[] }
  | { ok: false; reason: "held" | "stale" | "changed"; diff: ShipDiff };

export interface FrameFork {
  rev: Rev;
  frame: string;
  // Card ids in the new frame, by the card they were copied from.
  cards: Record<string, string>;
  value: { id: FrameValue; to: string } | null;
  // The step that takes the fork back, copy included (races/undo).
  step: string;
}

// ------------------------------------------------------------------ helpers (pure)
// The server reads the file, the store and Stripe's last answer, then asks these what a fork places and
// what a ship would change. Nothing here writes.

// Room between a frame and its fork.
export const FORK_GAP = 64;
const CLEAR = 24;

// A short, steady fingerprint of some words (FNV-1a, 32 bits): a hold keeps its id while it says the same.
const print = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
};
export const holdId = (check: ShipHold["check"], card: string | null, says: string): string => (check === "stale" ? "stale" : `${check}:${card ?? "-"}:${print(says)}`);

type Rect = [number, number, number, number];
const hits = (a: Rect, b: Rect, gap = CLEAR): boolean => a[0] < b[0] + b[2] + gap && b[0] < a[0] + a[2] + gap && a[1] < b[1] + b[3] + gap && b[1] < a[1] + a[3] + gap;
const inside = (f: Pick<BoardFrame, "at" | "size">, at: Point | undefined): boolean => Boolean(at && at[0] >= f.at[0] && at[1] >= f.at[1] && at[0] <= f.at[0] + f.size[0] && at[1] <= f.at[1] + f.size[1]);

const frameOfPoint = (board: Pick<Architecture, "frames">, at: Point): BoardFrame | null => (board.frames ?? []).filter((x) => inside(x, at)).sort((a, b) => a.size[0] * a.size[1] - b.size[0] * b.size[1])[0] ?? null;

export const findFrameIn = (board: Pick<Architecture, "frames">, frame: string): BoardFrame | null => (board.frames ?? []).find((f) => f.id === frame) ?? (board.frames ?? []).find((f) => f.label.trim().toLowerCase() === frame.trim().toLowerCase()) ?? null;

// The cards a frame holds (its smallest frame is this one), comments left out: they follow what they're on.
export const cardsInFrame = (board: Architecture, f: BoardFrame): ArchNode[] => {
  return board.nodes.filter((n) => n.kind !== "note" && n.at && frameOfPoint(board, n.at)?.id === f.id);
};

const free = (base: string, taken: ReadonlySet<string>): string => {
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
};
// A fork's copy is named after the copy it came from, so a ship knows which piece it replaces.
const FORKED = /-fork(-\d+)?$/;
export const forkedCopyId = (asset: string, taken: ReadonlySet<string>): string => free(`${asset.replace(FORKED, "").slice(0, 50)}-fork`, taken);
// The copy a fork's piece of copy came from, when it's still there.
export const forkedFrom = (asset: string, have: ReadonlySet<string>): string | null => {
  if (!FORKED.test(asset)) return null;
  const was = asset.replace(FORKED, "");
  return have.has(was) ? was : null;
};

export interface ForkFramePlan {
  frame: BoardFrame;
  ops: BoardOp[];
  // Original card -> its copy; original copy id -> the new piece of copy (the caller writes its words).
  cards: Record<string, string>;
  copy: Record<string, string>;
}

// The frame copied beside itself, clear of every other frame and card: its cards copied as the same
// pointers, each piece of copy pointed at a new piece of copy, comments on those cards along with them, a
// number reading a copied piece's results reading the new one's. `value` sets one value on the copy only.
export const forkFramePlan = (board: Architecture, frame: string, o: { assets: Iterable<string>; value?: { id: FrameValue; to: string } | null }): ForkFramePlan => {
  const f = findFrameIn(board, frame);
  if (!f) throw new Error(`No frame "${frame}" on the board.`);
  const group = cardsInFrame(board, f);
  if (!group.length) throw new Error(`The frame “${f.label}” holds no cards to fork.`);
  const ids = new Set(group.map((n) => n.id));
  const notes = board.nodes.filter((n) => n.kind === "note" && n.on && ids.has(n.on));
  const moving = new Set([...ids, ...notes.map((n) => n.id)]);
  // Beside it to the right; lower while that lands on another frame or a card that isn't coming along.
  const others: Rect[] = [...(board.frames ?? []).filter((x) => x.id !== f.id).map((x): Rect => [x.at[0], x.at[1], x.size[0], x.size[1]]), ...board.nodes.filter((n) => n.at && !moving.has(n.id) && !inside(f, n.at)).map((n): Rect => [n.at?.[0] ?? 0, n.at?.[1] ?? 0, ...sizeOf(n)])];
  const dx = f.size[0] + FORK_GAP;
  let dy = 0;
  for (let i = 0; i < 200; i++) {
    const me: Rect = [f.at[0] + dx, f.at[1] + dy, f.size[0], f.size[1]];
    if (!others.some((r) => hits(me, r))) break;
    dy += f.size[1] + FORK_GAP;
  }
  const takenIds = new Set([...board.nodes.map((n) => n.id), ...(board.frames ?? []).map((x) => x.id)]);
  const id = free(`${f.id.replace(FORKED, "").slice(0, 50)}-fork`, takenIds);
  takenIds.add(id);
  const takenAssets = new Set(o.assets);
  const cards: Record<string, string> = {};
  const copy: Record<string, string> = {};
  for (const n of [...group, ...notes]) {
    cards[n.id] = free(`${n.id.replace(FORKED, "").slice(0, 50)}-fork`, takenIds);
    takenIds.add(cards[n.id] as string);
    if (n.kind === "copy" && n.copy && !copy[n.copy]) {
      copy[n.copy] = forkedCopyId(n.copy, takenAssets);
      takenAssets.add(copy[n.copy] as string);
    }
  }
  const values = { ...(f.values ?? {}), ...(o.value ? { [o.value.id]: o.value.to } : {}) };
  const next: BoardFrame = { id, label: `${f.label} (fork)`, at: [f.at[0] + dx, f.at[1] + dy], size: [f.size[0], f.size[1]], ...(Object.keys(values).length ? { values } : {}), of: f.id };
  const added = (n: ArchNode): BoardOp => {
    const card: NewCard = { id: cards[n.id] as string, kind: n.kind, label: n.label };
    if (n.on) card.on = cards[n.on] ?? n.on;
    if (n.act) card.act = n.act;
    if (n.value) card.value = n.value;
    if (n.copy) card.copy = copy[n.copy] ?? n.copy;
    if (n.frame) card.frame = n.frame;
    if (n.claim) card.claim = n.claim;
    if (n.source) card.source = n.source.from === "results" && copy[n.source.asset] ? { ...n.source, asset: copy[n.source.asset] as string } : n.source;
    const [x, y] = n.at ?? [f.at[0], f.at[1]];
    return { op: "add", card, place: { at: [x + dx, y + dy] } };
  };
  return { frame: next, ops: [{ op: "frame", frame: next }, ...group.map(added), ...notes.map(added)], cards, copy };
};

// ------------------------------------------------------------------ the diff

type Words = { title: string; body: string };
type Lines = Pick<GtmOffer, "promise" | "price" | "offer">;
// The offer as copy inside a frame reads it: the frame's own values over the GTM's.
export const linesIn = (gtm: Lines, f: Pick<BoardFrame, "values"> | null): Lines => ({ promise: f?.values?.promise ?? gtm.promise, price: f?.values?.price ?? gtm.price, offer: f?.values?.offer ?? gtm.offer });
// Words as they read with these lines: every value filled in, as a copy card fills them (core/cards.ts).
export const readsWith = (w: Words, lines: Lines, claims: Pick<Claim, "id" | "text">[]): Words => {
  const values = [...claims.map((c) => ({ id: c.id, text: c.text })), { id: "promise", text: lines.promise }, { id: "price", text: lines.price }, { id: "offer", text: lines.offer }];
  const fill = (t: string) => (/\{[a-z0-9_.-]+\}/i.test(t) ? renderCitations(t, values) : t);
  return { title: fill(w.title), body: fill(w.body) };
};

// Which approval a piece of copy ships with. `target`: the copy it replaces in the main GTM (itself when
// it isn't a fork's); `mine`: the frame's own. Approved words keep their yes; a value they name that the
// ship changes takes it back (lapses); words nobody approved wait for a person.
// `self`: the frame's copy is the target itself (a frame that isn't a fork), so there's nothing to carry.
export const approvalAfter = (target: Pick<Asset, "title" | "body" | "approved"> | null, mine: Pick<Asset, "title" | "body" | "approved">, changes: readonly FrameValue[], self = false): { approval: ShipCopyDiff["approval"]; carry: boolean } => {
  const same = Boolean(target && target.title.trim() === mine.title.trim() && target.body.trim() === mine.body.trim());
  const yes = same && target?.approved ? "target" : mine.approved ? "mine" : null;
  if (!yes) return { approval: "needs-approval", carry: false };
  const named = changes.some((k) => names(`${mine.title}\n${mine.body}`, k));
  return { approval: named ? "lapses" : "approved", carry: yes === "mine" && Boolean(target) && !self };
};

export interface ShipInput {
  board: Architecture;
  frame: string;
  // The file's revision now, and the one the person's diff was made on (null on a first look).
  rev: Rev;
  seen: Rev | null;
  // The open GTM's offer, every claim, the copy as the main GTM reads it, and what Stripe last returned.
  gtm: GtmOffer;
  claims: Claim[];
  assets: Asset[];
  stripe: Readonly<Record<string, StripePrice>>;
  // What the board's checks read (core/flagchecks.ts), with the board resolved.
  checks: FlagInput;
}

// One piece of copy the ship writes: the copy whose words it replaces, and the frame's.
export interface ShipCopyPlan extends ShipCopyDiff {
  target: string;
  mine: string;
  // The frame's copy carries its own approval onto the copy it replaces.
  carry: boolean;
}
export interface ShipPlan {
  frame: BoardFrame;
  values: ShipValueDiff[];
  copy: ShipCopyPlan[];
  billing: ShipBillingDiff[];
  holds: ShipHold[];
}

const quoted = (s: string): string => {
  const t = s.trim().replace(/\s+/g, " ");
  return `“${t.length > 50 ? `${t.slice(0, 49)}…` : t}”`;
};

export const shipPlan = (i: ShipInput): ShipPlan => {
  const f = findFrameIn(i.board, i.frame);
  if (!f) throw new Error(`No frame "${i.frame}" on the board.`);
  const lines = linesIn(i.gtm, f);
  const values: ShipValueDiff[] = FRAME_VALUES.flatMap((k) => (f.values?.[k] !== undefined && f.values[k] !== i.gtm[k] ? [{ id: k, was: i.gtm[k], now: f.values[k] }] : []));
  const changes = values.map((v) => v.id);
  const byId = new Map(i.assets.map((a) => [a.id, a]));
  const have = new Set(byId.keys());
  const cards = cardsInFrame(i.board, f).filter((n): n is ArchNode & { copy: string } => n.kind === "copy" && Boolean(n.copy));
  const holds: ShipHold[] = [];
  const hold = (check: ShipHold["check"], card: string | null, says: string) => {
    const id = holdId(check, card, says);
    if (!holds.some((h) => h.id === id)) holds.push({ id, card, check, says });
  };
  const copy: ShipCopyPlan[] = cards.flatMap((n) => {
    const mine = byId.get(n.copy);
    if (!mine) return [];
    const from = f.of ? forkedFrom(mine.id, have) : null;
    const was = from ? (byId.get(from) ?? null) : null;
    // Copy that already went out keeps its words: the fork's ships as new copy beside it.
    const target = was && !was.delivered ? was : f.of && from ? null : mine;
    // Claude's draft with nothing accepted yet reads as its suggestion, as the card shows it; it isn't approved.
    const drafted = !mine.body.trim() && mine.suggested ? mine.suggested : null;
    const words: Words = drafted ? { title: drafted.title, body: drafted.body } : { title: mine.title, body: mine.body };
    const now = drafted || (f.values && Object.keys(f.values).length) ? readsWith(words, lines, i.claims) : mine.shown;
    const { approval, carry } = approvalAfter(target, { ...words, approved: drafted ? null : mine.approved }, changes, target?.id === mine.id);
    if (approval === "needs-approval") hold("approval", n.id, `${mine.title.trim() ? quoted(mine.title) : "This copy"} isn't approved yet. Read it and approve it before it ships.`);
    return [{ asset: mine.id, card: n.id, frame: n.frame ?? "link-card", was: target ? target.shown : { title: "", body: "" }, now, approval, target: target?.id ?? mine.id, mine: mine.id, carry }];
  });
  // Copy elsewhere on the board that names a value the ship changes reads the new value too.
  const shipped = new Set(copy.flatMap((c) => [c.target, c.mine]));
  for (const n of i.board.nodes) {
    if (n.kind !== "copy" || !n.copy || !n.at || shipped.has(n.copy)) continue;
    const a = byId.get(n.copy);
    const own = frameOfPoint(i.board, n.at);
    const hit = changes.filter((k) => own?.values?.[k] === undefined && a && names(`${a.title}\n${a.body}`, k));
    if (!a || !hit.length) continue;
    shipped.add(a.id);
    const after = linesIn({ ...i.gtm, ...lines }, own);
    copy.push({ asset: a.id, card: n.id, frame: n.frame ?? "link-card", was: a.shown, now: readsWith(a, after, i.claims), approval: a.approved ? "lapses" : "needs-approval", elsewhere: true, target: a.id, mine: a.id, carry: false });
  }
  // Billing, read-only: the price the copy will say against the Stripe price behind it.
  const namesPrice = cards.some((n) => {
    const a = byId.get(n.copy);
    return a ? names(`${a.title}\n${a.body}`, "price") : false;
  });
  const billing: ShipBillingDiff[] = [];
  if (namesPrice || changes.includes("price")) {
    const fact = priceProofOf(lines.price, i.claims);
    const sp = fact ? i.stripe[fact.id] : undefined;
    billing.push({ fact: fact?.id ?? null, price: fact?.anchor?.kind === "stripe" ? fact.anchor.price : null, says: lines.price, stripe: sp ? priceWords(sp) : null, matches: Boolean(fact) && !priceTrouble(lines.price, i.claims, i.stripe) });
  }
  // The price gate: copy naming {price} waits while the Stripe price behind it moved or disagrees.
  const trouble = priceTrouble(lines.price, i.claims, i.stripe);
  if (trouble)
    for (const n of cards) {
      const a = byId.get(n.copy);
      if (a && names(`${a.title}\n${a.body}`, "price")) hold("price", n.id, `Names {price}, which will read ${quoted(lines.price)}. ${trouble.says}`);
    }
  // Every check that fails over the frame, read as the GTM will read it after the ship.
  for (const x of boardChecks({ ...i.checks, gtm: { ...i.checks.gtm, ...lines } }, { frame: f.id }, FLAG_CHECKS.filter((c) => c !== "price"))) if (x.level === "fail") hold(x.check, x.card, x.says);
  if (i.seen && i.seen !== i.rev) hold("stale", null, "The board changed since you opened this. Look at the new diff before you ship.");
  // The holds a person deals with first: the stale base, then checks, then approvals.
  const rank = (h: ShipHold) => (h.check === "stale" ? 0 : h.check === "approval" ? 2 : 1);
  holds.sort((a, b) => rank(a) - rank(b));
  return { frame: f, values, copy, billing, holds };
};

export const shipDiff = (p: ShipPlan, rev: Rev, files: ShipFileDiff[]): ShipDiff => ({
  frame: p.frame.id,
  base: rev,
  values: p.values,
  copy: p.copy.map(({ asset, card, frame, was, now, approval, elsewhere }) => ({ asset, card, frame, was, now, approval, ...(elsewhere ? { elsewhere } : {}) })),
  billing: p.billing,
  files,
  holds: p.holds,
  ready: p.holds.length === 0,
});

// Whether shipping would change anything at all: a value, or copy that reads differently.
export const shipChanges = (d: Pick<ShipDiff, "values" | "copy">): boolean => d.values.length > 0 || d.copy.some((c) => c.was.title !== c.now.title || c.was.body !== c.now.body);

// The person answers the holds they saw: the same set, in any order.
export const sameHolds = (seen: readonly string[], now: readonly ShipHold[]): boolean => {
  const a = [...new Set(seen)].sort();
  const b = [...new Set(now.map((h) => h.id))].sort();
  return a.length === b.length && a.every((x, k) => x === b[k]);
};

// ------------------------------------------------------------------ a unified diff
// For the drawer's Files: line by line, the longest common run kept, with a few lines of context
// around each change. Pure and small; files here are a few hundred lines.
export type DiffLine = { kind: "same" | "add" | "del"; text: string; a: number | null; b: number | null };
export interface DiffHunk {
  // 1-based first line in before and after, and how many lines of each it spans.
  a: number;
  b: number;
  na: number;
  nb: number;
  lines: DiffLine[];
}
export const diffLines = (before: string, after: string): DiffLine[] => {
  const a = before.split("\n");
  const b = after.split("\n");
  // Trim what both share at the ends, so the table is only the middle.
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const am = a.slice(s, a.length - e);
  const bm = b.slice(s, b.length - e);
  const n = am.length;
  const m = bm.length;
  // LCS lengths, from the end.
  const t: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let x = n - 1; x >= 0; x--) {
    const row = t[x] as Uint32Array;
    const below = t[x + 1] as Uint32Array;
    for (let y = m - 1; y >= 0; y--) row[y] = am[x] === bm[y] ? (below[y + 1] ?? 0) + 1 : Math.max(below[y] ?? 0, row[y + 1] ?? 0);
  }
  const out: DiffLine[] = a.slice(0, s).map((text, k) => ({ kind: "same", text, a: k + 1, b: k + 1 }));
  let x = 0;
  let y = 0;
  while (x < n || y < m) {
    if (x < n && y < m && am[x] === bm[y]) {
      out.push({ kind: "same", text: am[x] as string, a: s + x + 1, b: s + y + 1 });
      x++;
      y++;
    } else if (x < n && (y >= m || (t[x + 1]?.[y] ?? 0) >= (t[x]?.[y + 1] ?? 0))) {
      // What went reads before what came in its place.
      out.push({ kind: "del", text: am[x] as string, a: s + x + 1, b: null });
      x++;
    } else {
      out.push({ kind: "add", text: bm[y] as string, a: null, b: s + y + 1 });
      y++;
    }
  }
  a.slice(a.length - e).forEach((text, k) => out.push({ kind: "same", text, a: a.length - e + k + 1, b: b.length - e + k + 1 }));
  return out;
};
export const diffHunks = (before: string, after: string, context = 3): DiffHunk[] => {
  const all = diffLines(before, after);
  // A line is shown when a change is within `context` lines of it; shown lines that touch make one hunk.
  const keep = new Array<boolean>(all.length).fill(false);
  all.forEach((l, k) => {
    if (l.kind === "same") return;
    for (let j = Math.max(0, k - context); j <= Math.min(all.length - 1, k + context); j++) keep[j] = true;
  });
  const hunks: DiffHunk[] = [];
  let cur: DiffLine[] = [];
  all.forEach((l, k) => {
    if (keep[k]) cur.push(l);
    else if (cur.length) {
      hunks.push(hunkOf(cur));
      cur = [];
    }
  });
  if (cur.length) hunks.push(hunkOf(cur));
  return hunks;
};
const hunkOf = (lines: DiffLine[]): DiffHunk => ({
  a: lines.find((l) => l.a !== null)?.a ?? 0,
  b: lines.find((l) => l.b !== null)?.b ?? 0,
  na: lines.filter((l) => l.kind !== "add").length,
  nb: lines.filter((l) => l.kind !== "del").length,
  lines,
});
