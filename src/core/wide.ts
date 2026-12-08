// Going wide (docs/explorations/go-wide.md, items 3 to 5): one angle for every kind of customer, on several
// channels at once, then counting each kind of customer and calling the weakest after a week. Pure: what the
// frames and copy cards are and where they go, the words Tract drafts when nobody wrote them, each frame's
// totals side by side, the call, and the next ten for the winner. src/truth/wide.ts writes; the app, the
// MCP and the home read the same answers.
//
// A kind of customer is a frame with its own values: who they are (`buyer`) and what they ask for every day
// (`asks`). Its copy is written from those, one piece per channel, each with its own ref, so results come back
// to each piece and add up per frame. Tract never sends any of it.

import { sizeOf, type Point } from "./cards.ts";
import { FRAME_SPECS, type FrameId } from "./distribution.ts";
import { channelOf, compareChannels, DAY_MS, linksIn, type ChannelComparison, type ChannelIn } from "./live.ts";
import { kindWords, type OutcomeKind, type Totals } from "./outcomes.ts";
import { hullOf } from "./race.ts";
import type { ArchNode, Architecture, AssetKind, BoardFrame, GateItem } from "./types.ts";

// The channels going wide drafts for, in the order a person reads them.
export const WIDE_FRAMES = ["x-post", "linkedin-post", "reddit-post", "email-open", "video-script", "bluesky-post"] as const satisfies readonly FrameId[];
export type WideFrame = (typeof WIDE_FRAMES)[number];
export const isWideFrame = (f: string): f is WideFrame => (WIDE_FRAMES as readonly string[]).includes(f);
// How many kinds of customer and channels one step makes at most: 6 × 6 pieces.
export const MAX_CUSTOMERS = 6;
// The next ten for the winner.
export const DOUBLE_DOWN = 10;
// The call comes a week after the frames went live, unless the person set a day.
export const CALL_AFTER_DAYS = 7;

// Copy ids read like the by-hand run's (`x-home`, `li-dental`): the channel, then the kind of customer.
const PREFIX: Record<WideFrame, string> = { "x-post": "x", "linkedin-post": "li", "reddit-post": "rd", "email-open": "em", "video-script": "vid", "bluesky-post": "bsky" };
export const kindOfFrame = (f: WideFrame): AssetKind => (f === "email-open" ? "email" : "post");

export interface Customer {
  // The subject it is (an id in get_subjects), new or already there.
  subject: string;
  // How a person names it: "Home services".
  name: string;
  // What they ask for every day, in their words: "change the hours, add a service area, swap the photos".
  asks: string;
}

export interface Words {
  title: string;
  body: string;
}

// ------------------------------------------------------------------ words

export const slug = (s: string, fallback = "x"): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "") || fallback;
export const freeId = (base: string, taken: Set<string>): string => {
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
};

// The everyday asks as a list: split on commas, semicolons, new lines and a last "and".
export const asksOf = (asks: string): string[] =>
  asks
    .split(/[,;\n]|\band\b/)
    .map((x) => x.trim().replace(/[.!?]+$/, ""))
    .filter(Boolean);
const first = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const sentence = (s: string) => (/[.?!]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
const listed = (xs: string[]): string => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const words = (t: string) => (t.match(/\S+/g) ?? []).length;

// The site the copy links to: the link most of the product's copy already carries, reduced to its home.
export const siteOf = (bodies: string[]): string | null => {
  const count = new Map<string, number>();
  for (const b of bodies)
    for (const u of linksIn(b)) {
      try {
        const home = `${new URL(u).origin}/`;
        count.set(home, (count.get(home) ?? 0) + 1);
      } catch {
        // not a link after all
      }
    }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

export interface DraftInput {
  angle: string;
  customer: Pick<Customer, "name" | "asks">;
  product: string;
  // What {promise} reads now: posts that must fit name it only when it still fits.
  promise: string;
  site: string | null;
}

// X and Bluesky stop at 280 and 300: a post that wouldn't fit drops the promise, then the second ask.
const SHORT = 270;
const short = (parts: (string | null)[]): string => parts.filter((x): x is string => Boolean(x)).join("\n\n");

// The angle drafted for one channel inside one kind of customer's frame: Tract's own plain draft, for the
// person (or an agent) to rewrite. The promise stays a {promise} reference, so changing it reaches every piece.
export const draftFor = (frame: WideFrame, i: DraftInput): Words => {
  const asks = asksOf(i.customer.asks);
  const who = i.customer.name.trim();
  const angle = i.angle.trim().replace(/[.!?]+$/, "");
  const a0 = asks[0] ?? "a small change";
  const link = i.site ?? "";
  switch (frame) {
    case "x-post":
    case "bluesky-post": {
      const filled = (withPromise: boolean, n: number) => short([sentence(angle), `${who}: ${listed(asks.slice(0, n))}.`, withPromise ? "{promise}" : null, link || null]);
      const len = (t: string) => t.replaceAll("{promise}", i.promise).replace(/https?:\/\/\S+/g, "x".repeat(23)).length;
      const pick = [filled(true, 2), filled(false, 2), filled(false, 1)].find((t) => len(t) <= SHORT) ?? filled(false, 1);
      return { title: `${angle} · ${who}`, body: pick };
    }
    case "linkedin-post":
      return {
        title: `${angle} · ${who}`,
        body: short([sentence(angle), `Every week ${lower(who)} clients ask for the same small things: ${listed(asks)}. Each one is quick to make and slow to get a yes on.`, "{promise}", link ? `How we do it: ${link}` : null]),
      };
    case "reddit-post":
      return {
        title: `${who}: how do you handle "${a0}" requests without a week of back and forth?`,
        body: short([`The asks are always small: ${listed(asks)}. ${sentence(first(angle))}`, "How do you handle it today?", `(I'm building ${i.product} for this: {promise}${link ? ` ${link}` : ""})`]),
      };
    case "email-open": {
      const subject = `${first(a0)}, without the wait`;
      return {
        title: subject.length <= 37 ? subject : first(a0).slice(0, 37),
        body: short([`Hi,`, `When a ${lower(who)} client asks you to ${lower(a0)}, ${lower(sentence(angle))}`, "{promise}", `Worth trying on one client?${link ? ` ${link}` : ""}`]),
      };
    }
    case "video-script":
      return {
        title: `${first(a0)}? ${sentence(angle)}`,
        body: [`- The ask: ${lower(listed(asks.slice(0, 2)))}`, `- The slow part: ${lower(sentence(angle))}`, `- With ${i.product}: {promise}`, link ? `The link: ${link}` : "Ask them to reply with their own."].join("\n"),
      };
  }
};

// A draft's fit in its frame, counted roughly before anything is written: over a hard place limit the
// person sees it on the card anyway; this only keeps Tract's own drafts inside the obvious ones.
export const draftWords = (w: Words): number => words(`${w.title} ${w.body}`);

// ------------------------------------------------------------------ the board

const PAD = 28;
const TOP = 76;
const GAP = 40;
const ROW_GAP = 96;
const VALUE_W = 220;

export interface WideCopy {
  id: string;
  card: string;
  frame: WideFrame;
  subject: string;
  // The frame on the board it sits in.
  region: string;
  kind: AssetKind;
  words: Words;
}
export interface WidePlan {
  board: Architecture;
  frames: BoardFrame[];
  copy: WideCopy[];
}

export interface WideInput {
  angle: string;
  customers: Customer[];
  frames: WideFrame[];
  product: string;
  promise: string;
  site: string | null;
  // Words an agent wrote, by `<subject>/<frame>`: they replace Tract's own draft for that piece.
  drafts?: Record<string, Words>;
  // Copy ids already taken.
  assets: Iterable<string>;
}

// One frame per kind of customer, stacked under everything on the board: the kind of customer's value card
// first, then one copy card per channel, each its own new piece of copy.
export const widePlan = (a: Architecture, i: WideInput): WidePlan => {
  if (!i.angle.trim()) throw new Error("Say the angle in a line first.");
  if (!i.customers.length) throw new Error("Pick at least one kind of customer.");
  if (i.customers.length > MAX_CUSTOMERS) throw new Error(`Go wide on up to ${MAX_CUSTOMERS} kinds of customer at a time.`);
  const channels = [...new Set(i.frames)];
  if (!channels.length) throw new Error("Pick at least one channel.");
  const subjects = new Set<string>();
  for (const c of i.customers) {
    if (subjects.has(c.subject)) throw new Error(`“${c.name}” is listed twice.`);
    subjects.add(c.subject);
  }
  const takenIds = new Set([...a.nodes.map((n) => n.id), ...(a.frames ?? []).map((f) => f.id)]);
  const takenAssets = new Set(i.assets);
  const hull = hullOf(a.nodes);
  const frameBottoms = (a.frames ?? []).map((f) => f.at[1] + f.size[1]);
  const x0 = Math.round(Math.min(a.nodes.length ? hull[0] : 0, ...(a.frames ?? []).map((f) => f.at[0])));
  let y = Math.round(Math.max(a.nodes.length ? hull[1] + hull[3] : -ROW_GAP, ...frameBottoms) + ROW_GAP);
  const nodes: ArchNode[] = [...a.nodes];
  const frames: BoardFrame[] = [...(a.frames ?? [])];
  const made: BoardFrame[] = [];
  const copy: WideCopy[] = [];
  for (const c of i.customers) {
    const region = freeId(`for-${slug(c.subject)}`, takenIds);
    takenIds.add(region);
    const heights = channels.map((f) => sizeOf({ kind: "copy", frame: f })[1]);
    const h = Math.max(sizeOf({ kind: "named" })[1], ...heights);
    let x = x0 + PAD;
    const top = y + TOP;
    const valueCard = freeId(`${slug(c.subject)}-who`, takenIds);
    takenIds.add(valueCard);
    nodes.push({ id: valueCard, kind: "named", label: "", value: `subject:${c.subject}`, at: [x, top] });
    x += VALUE_W + GAP;
    for (const f of channels) {
      const id = freeId(`${PREFIX[f]}-${slug(c.subject)}`, takenAssets);
      takenAssets.add(id);
      const card = freeId(`${id}-card`, takenIds);
      takenIds.add(card);
      const at: Point = [x, top];
      nodes.push({ id: card, kind: "copy", label: "", copy: id, frame: f, at });
      const own = i.drafts?.[`${c.subject}/${f}`];
      copy.push({ id, card, frame: f, subject: c.subject, region, kind: kindOfFrame(f), words: own ?? draftFor(f, { angle: i.angle, customer: c, product: i.product, promise: i.promise, site: i.site }) });
      x += sizeOf({ kind: "copy", frame: f })[0] + GAP;
    }
    const frame: BoardFrame = { id: region, label: c.name.trim(), at: [x0, y], size: [Math.round(x - GAP + PAD - x0), Math.round(TOP + h + PAD)], area: "customer", values: { buyer: c.name.trim(), asks: c.asks.trim() }, subject: c.subject };
    frames.push(frame);
    made.push(frame);
    y += frame.size[1] + ROW_GAP;
  }
  return { board: { nodes, frames }, frames: made, copy };
};

// ------------------------------------------------------------------ counting

// The copy cards in a frame, by copy id.
export const copyIn = (a: Pick<Architecture, "nodes">, f: Pick<BoardFrame, "at" | "size">): ArchNode[] =>
  a.nodes.filter((n) => n.kind === "copy" && n.copy && n.at && n.at[0] >= f.at[0] && n.at[1] >= f.at[1] && n.at[0] <= f.at[0] + f.size[0] && n.at[1] <= f.at[1] + f.size[1]);

// The kinds of customer's frames on a board: the frames going wide made (they name a subject).
export const customerFrames = (a: Pick<Architecture, "frames">): BoardFrame[] => (a.frames ?? []).filter((f) => f.subject);

// Each kind of customer side by side, the same way channels are (core/live.ts compareChannels): its copy's
// sign-ups and visits added up, and the chance its sign-ups per visit are the best. Cut frames are left out.
export const compareCustomers = (a: Pick<Architecture, "nodes" | "frames">, copy: ChannelIn[], results: Record<string, Totals>, success: OutcomeKind = "signup"): ChannelComparison => {
  const frames = customerFrames(a).filter((f) => !f.cut);
  const regionOf = new Map<string, BoardFrame>();
  for (const f of frames) for (const n of copyIn(a, f)) if (n.copy && !regionOf.has(n.copy)) regionOf.set(n.copy, f);
  const mine = copy.filter((c) => regionOf.has(c.asset));
  return compareChannels(mine, results, success, (c) => {
    const f = regionOf.get(c.asset);
    return { channel: f?.id ?? "", label: f?.label ?? "" };
  });
};

// Channels across the kinds of customer only (the other half of the side by side).
export const compareWideChannels = (a: Pick<Architecture, "nodes" | "frames">, copy: ChannelIn[], results: Record<string, Totals>, success: OutcomeKind = "signup"): ChannelComparison => {
  const inside = new Set(customerFrames(a).filter((f) => !f.cut).flatMap((f) => copyIn(a, f).flatMap((n) => (n.copy ? [n.copy] : []))));
  return compareChannels(copy.filter((c) => inside.has(c.asset)), results, success, channelOf);
};

// A frame's label line: "41 visits · 9 sign-ups", or null before anything came back.
export const frameLine = (t: Totals | undefined, success: OutcomeKind = "signup"): string | null => {
  if (!t || !t.outcomes) return null;
  return `${kindWords("visit", t.n.visit)} · ${kindWords(success, t.n[success])}`;
};

// Each kind of customer and each channel side by side, as home shows them, and the day the call comes.
export interface WideView {
  customers: ChannelComparison;
  channels: ChannelComparison;
  // Each kind of customer's frame, cut or not, and how many pieces of copy it holds.
  frames: { id: string; label: string; cut: string | null; pieces: number }[];
  // When the first of their copy went live, and the day the call comes.
  liveFrom: string | null;
  day: string | null;
  // The day was set by the person (else it's a week after going live).
  set: boolean;
}

// ------------------------------------------------------------------ the call

export interface CutCall {
  // The weakest kind of customer's frame, and the leader's.
  cut: { frame: string; label: string; n: number; of: number };
  lead: { frame: string; label: string; n: number; of: number };
  title: string;
  sub: string;
}

// The day the call is due: the day the person set, else a week after the first of these frames' copy went live.
export const callDay = (liveFrom: string | null, set: string | null): string | null => {
  if (set) return set.slice(0, 10);
  if (!liveFrom) return null;
  return new Date(Date.parse(liveFrom) + CALL_AFTER_DAYS * DAY_MS).toISOString().slice(0, 10);
};

// On its day, the call on the kinds of customer: the leader brought more than the weakest, so cut the
// weakest and write the next ten for the leader. Null before its day, with fewer than two kinds still in,
// or while nothing brought anything (no sign of a winner yet: the person keeps waiting).
export const cutCallOf = (rows: ChannelComparison, o: { day: string | null; today: string }): CutCall | null => {
  if (!o.day || o.today < o.day || rows.rows.length < 2) return null;
  const ranked = [...rows.rows].sort((x, y) => y.n - x.n || y.of - x.of);
  const top = ranked[0];
  const weak = ranked.at(-1);
  if (!top || !weak || top === weak || top.n === 0 || top.n <= weak.n) return null;
  const success = rows.success;
  const lead = { frame: top.channel, label: top.label, n: top.n, of: top.of };
  const cut = { frame: weak.channel, label: weak.label, n: weak.n, of: weak.of };
  const title = `${top.label} brought ${kindWords(success, top.n)}, ${lower(weak.label)} ${weak.n}. Cut ${lower(weak.label)} and write the next ten for ${lower(top.label)}?`;
  const sub = ranked.map((r) => `${r.label} ${kindWords(success, r.n)} from ${kindWords("visit", r.of)}`).join(" · ");
  return { cut, lead, title, sub };
};

export const cutItem = (c: CutCall): GateItem => ({ id: `cut-${c.cut.frame}`, kind: "cut", title: c.title, sub: c.sub, ref: { card: c.cut.frame, frame: c.cut.frame, winner: c.lead.frame } });

// ------------------------------------------------------------------ double down

export interface DoubleDownPiece {
  frame: WideFrame;
  // The piece it was written from: the best of that channel in the winner's frame.
  from: string;
  angle: string;
}

// Spread n new pieces over the channels that brought the most: each channel's share is its sign-ups plus
// one (a channel with none still gets a try while others share), the biggest remainder first.
export const shareOut = (rows: { frame: WideFrame; n: number }[], n = DOUBLE_DOWN): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!rows.length) return out;
  const weight = rows.map((r) => r.n + 1);
  const sum = weight.reduce((s, w) => s + w, 0);
  const exact = weight.map((w) => (w / sum) * n);
  rows.forEach((r, k) => (out[r.frame] = Math.floor(exact[k] ?? 0)));
  let left = n - Object.values(out).reduce((s, x) => s + x, 0);
  const order = rows.map((r, k) => ({ r, rem: (exact[k] ?? 0) - Math.floor(exact[k] ?? 0), w: weight[k] ?? 0 })).sort((x, y) => y.rem - x.rem || y.w - x.w);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) {
    const r = order[k]?.r;
    if (r) out[r.frame] = (out[r.frame] ?? 0) + 1;
  }
  return out;
};

// The opening line of a piece of copy: its first sentence, which is what worked when it brought sign-ups.
export const openingOf = (w: Words): string => (w.body.split(/\n+/)[0] ?? "").replace(/\{[^}]+\}/g, "").split(/(?<=[.?!])\s/)[0]?.trim().replace(/[.!?]+$/, "") ?? "";

// The next ten for the winner, from what worked: channels in proportion to what each brought, each new piece
// opening with what the best piece opened with, then with each everyday ask in turn ("Change the hours
// shouldn't wait a week").
export const doubleDownPlan = (
  a: Architecture,
  winner: string,
  o: { copy: Record<string, Words>; results: Record<string, Totals>; success?: OutcomeKind; assets: Iterable<string>; product: string; promise: string; site: string | null; n?: number },
): WidePlan => {
  const f = (a.frames ?? []).find((x) => x.id === winner);
  if (!f) throw new Error(`No frame "${winner}" on the board.`);
  if (f.cut) throw new Error(`“${f.label}” was cut. Bring it back first.`);
  const success = o.success ?? "signup";
  const inside = copyIn(a, f).filter((n): n is ArchNode & { copy: string; frame: WideFrame } => Boolean(n.copy && n.frame && isWideFrame(n.frame)));
  if (!inside.length) throw new Error(`“${f.label}” holds no posts or emails to write more of.`);
  const score = (id: string) => [o.results[id]?.n[success] ?? 0, o.results[id]?.n.visit ?? 0] as const;
  const byChannel = new Map<WideFrame, { n: number; best: string }>();
  for (const n of inside) {
    const [s, v] = score(n.copy);
    const was = byChannel.get(n.frame);
    const [bs, bv] = was ? score(was.best) : [-1, -1];
    byChannel.set(n.frame, { n: (was?.n ?? 0) + s, best: s > bs || (s === bs && v > bv) ? n.copy : (was?.best ?? n.copy) });
  }
  const rows = WIDE_FRAMES.filter((x) => byChannel.has(x)).map((frame) => ({ frame, n: byChannel.get(frame)?.n ?? 0 }));
  const shares = shareOut(rows, o.n ?? DOUBLE_DOWN);
  const customer: Pick<Customer, "name" | "asks"> = { name: f.values?.buyer ?? f.label, asks: f.values?.asks ?? "" };
  const asks = asksOf(customer.asks);
  const takenIds = new Set([...a.nodes.map((n) => n.id), ...(a.frames ?? []).map((x) => x.id)]);
  const takenAssets = new Set(o.assets);
  const nodes = [...a.nodes];
  const copy: WideCopy[] = [];
  // New cards go in a row right of what's in the frame; the frame grows to hold them.
  const right = Math.max(...inside.map((n) => (n.at?.[0] ?? 0) + sizeOf(n)[0]));
  const top = Math.min(...inside.map((n) => n.at?.[1] ?? f.at[1] + TOP));
  let x = right + GAP;
  let tallest = 0;
  let k = 0;
  const subject = f.subject ?? slug(f.label);
  for (const r of rows) {
    const best = byChannel.get(r.frame)?.best ?? "";
    const worked = openingOf(o.copy[best] ?? { title: "", body: "" });
    for (let j = 0; j < (shares[r.frame] ?? 0); j++, k++) {
      const ask = asks[k % Math.max(1, asks.length)];
      const angle = j === 0 && worked ? worked : ask ? `${first(ask)} shouldn't wait a week` : worked || f.label;
      const id = freeId(`${PREFIX[r.frame]}-${slug(subject)}`, takenAssets);
      takenAssets.add(id);
      const card = freeId(`${id}-card`, takenIds);
      takenIds.add(card);
      nodes.push({ id: card, kind: "copy", label: "", copy: id, frame: r.frame, at: [x, top] });
      const [w, h] = sizeOf({ kind: "copy", frame: r.frame });
      tallest = Math.max(tallest, h);
      x += w + GAP;
      copy.push({ id, card, frame: r.frame, subject, region: f.id, kind: kindOfFrame(r.frame), words: draftFor(r.frame, { angle, customer, product: o.product, promise: o.promise, site: o.site }) });
    }
  }
  const grown: BoardFrame = { ...f, size: [Math.max(f.size[0], Math.round(x - GAP + PAD - f.at[0])), Math.max(f.size[1], Math.round(top - f.at[1] + tallest + PAD))] };
  // Frames to the right of the winner move over by as much as it grew, with their cards.
  const dx = grown.size[0] - f.size[0];
  const pushed = (b: Pick<BoardFrame, "at" | "size">) => b !== f && b.at[0] >= f.at[0] + f.size[0] && b.at[1] < f.at[1] + grown.size[1] && b.at[1] + b.size[1] > f.at[1];
  const moving = (a.frames ?? []).filter((x) => x.id !== f.id && pushed(x));
  const movedCards = new Set(moving.flatMap((m) => a.nodes.filter((n) => n.at && n.at[0] >= m.at[0] && n.at[1] >= m.at[1] && n.at[0] <= m.at[0] + m.size[0] && n.at[1] <= m.at[1] + m.size[1]).map((n) => n.id)));
  const frames = (a.frames ?? []).map((x) => (x.id === f.id ? grown : moving.includes(x) ? { ...x, at: [x.at[0] + dx, x.at[1]] as Point } : x));
  const shifted = nodes.map((n) => (movedCards.has(n.id) && n.at ? { ...n, at: [n.at[0] + dx, n.at[1]] as Point } : n));
  return { board: { nodes: shifted, frames }, frames: [grown], copy };
};

// The frames' channel names, for the go-wide step's choices.
export const wideChoices = (): { frame: WideFrame; label: string }[] => WIDE_FRAMES.map((frame) => ({ frame, label: FRAME_SPECS[frame].label }));
