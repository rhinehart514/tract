// First run is a first post (docs/explorations/go-wide.md, 2 and 7). A new board doesn't open on the bet
// form: it opens on five drafts for the channel the product is most likely to get its first visit from,
// each with its tagged link. The person posts one and presses It's live; the first hour is read every few
// minutes (core/live.ts cadenceOf), so the first visit shows the same day. Once the first result is in,
// the bet is written from it. Pure: the server seeds the drafts (src/canvas/firstpost.ts) and the app reads
// the lines from here.

import { iso, shortDay } from "./dates.ts";
import type { FrameId } from "./distribution.ts";
import { atMs, type Outcome } from "./outcomes.ts";
import type { Bet } from "./types.ts";

export const FIRST_IDS = ["first-1", "first-2", "first-3", "first-4", "first-5"] as const;
export const FIRST_FRAME = "first-posts";
export const isFirstPost = (id: string): boolean => (FIRST_IDS as readonly string[]).includes(id);

export interface FirstChannel {
  frame: FrameId;
  // "Posts on X": what the person reads.
  label: string;
  // What one of them is called in a sentence: "X post".
  noun: string;
  why: string;
}

// Where the first visit most likely comes from, by what the product says about itself. Builders and
// developers find tools on X; a browser extension or an app lives in its directory; Bluesky when the
// product names it. Otherwise X: a post with a link is the quickest first visit there is.
export const firstChannel = (says: string): FirstChannel => {
  if (/\bbluesky\b|\bbsky\b|\batproto\b/i.test(says)) return { frame: "bluesky-post", label: "Posts on Bluesky", noun: "Bluesky post", why: "It talks about Bluesky, so its people are there." };
  if (/\b(chrome|browser|firefox|vs ?code|raycast|figma|slack|shopify|wordpress)\s+(extension|plugin|app|add-on)\b|\bapp store\b|\bplay store\b/i.test(says))
    return { frame: "listing", label: "A directory listing", noun: "listing", why: "It installs from a directory, and people find it there." };
  if (/\b(developers?|devs?|cli|api|sdk|open[- ]source|github|npm|typescript|agents?|claude|cursor|founders?|indie|builders?|makers?|engineers?|code)\b/i.test(says))
    return { frame: "x-post", label: "Posts on X", noun: "X post", why: "It's for people who build, and they find new tools on X." };
  return { frame: "x-post", label: "Posts on X", noun: "X post", why: "A post with a link is the quickest first visit." };
};

export interface FirstDraft {
  id: (typeof FIRST_IDS)[number];
  title: string;
  body: string;
}

const X_LIMIT = 280;
// A URL counts as 23 characters on X whatever its length; the ref Tract adds rides along.
const URL_COST = 23;
const clip = (s: string, room: number): string => {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= room) return t;
  const cut = t.slice(0, Math.max(0, room - 1));
  return `${cut.replace(/\s+\S*$/, "")}…`;
};
const sentence = (s: string): string => {
  const t = s.trim();
  return !t || /[.!?…]$/.test(t) ? t : `${t}.`;
};

// Five simple drafts from the product's name and promise, each with the site's link (Tract adds ?ref= to
// it when the person copies it). Drafts, never approved: the person reads one, changes it, posts it.
// Nothing here is a claim the file doesn't already make.
export const firstDrafts = (o: { name: string; promise: string; site: string | null }): FirstDraft[] => {
  const name = o.name.trim() || "it";
  const link = o.site ? o.site.trim() : "";
  const fit = (lead: string, promise: string, tail: string): string => {
    const fixed = lead.length + tail.length + (link ? URL_COST + 1 : 0) + 4;
    const p = clip(sentence(promise), X_LIMIT - fixed);
    return [lead, p, tail].filter(Boolean).join(" ").replace(/\s+([.!?])/g, "$1").trim() + (link ? `\n\n${link}` : "");
  };
  // The link goes on its own line once: a sentence in the promise carrying a URL ("Try it at …") comes out.
  const promise = o.promise.replace(/[^.!?]*https?:\/\/\S+[^.!?]*[.!?]?/g, " ").replace(/\s+/g, " ").trim() || `${name} is out.`;
  return [
    { id: "first-1", title: "Draft: I built it", body: fit(`I built ${name}.`, promise, "") },
    { id: "first-2", title: "Draft: the promise", body: fit("", promise, `That's ${name}.`) },
    { id: "first-3", title: "Draft: shipping today", body: fit(`Shipping ${name} today.`, promise, "Tell me what breaks.") },
    { id: "first-4", title: "Draft: one line", body: fit(`${name} in one line:`, promise, "") },
    { id: "first-5", title: "Draft: first ten", body: fit(`Looking for the first ten people to try ${name}.`, promise, link ? "Start here:" : "Reply if that's you.") },
  ];
};

// What one piece of copy is called in a sentence, by the frame it's drawn in.
export const nounOfFrame = (frame: FrameId | null | undefined): string =>
  frame === "x-post" ? "X post" : frame === "bluesky-post" ? "Bluesky post" : frame === "listing" ? "listing" : frame === "email-inbox" || frame === "email-open" ? "email" : frame === "hero-desktop" || frame === "hero-mobile" ? "homepage" : "post";

// What the board shows while the first run is on: the channel, the drafts still there, how often results
// are read now, the first visit once it came, and the bet written from it.
export interface FirstRunView {
  channel: FirstChannel;
  site: string | null;
  drafts: string[];
  cadence: import("./live.ts").Cadence | null;
  firstVisit: FirstVisit | null;
  bet: (Pick<Bet, "says" | "primary"> & { test: { by: string; pass: string } }) | null;
}

// ------------------------------------------------------------------ the first visit

export interface FirstVisit {
  asset: string;
  // When it went live, and when the first visit came, in ms.
  live: number;
  at: number;
  minutes: number;
  line: string;
}

// When a result happened: its own time when the tool gave one, else when Tract recorded it.
const whenOf = (o: Pick<Outcome, "observedAt" | "createdAt">): number => (/\d{2}:\d{2}/.test(o.observedAt) ? atMs(o.observedAt) : atMs(o.createdAt));

export const afterWords = (minutes: number): string => {
  if (minutes < 1) return "under a minute";
  if (minutes < 90) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const h = Math.round(minutes / 60);
  if (h < 36) return `${h} hours`;
  return `${Math.round(h / 24)} days`;
};

// The first visit (or sign-up) any live copy brought, in one line: "First visit from your X post, 12
// minutes after it went out." Null until one comes back.
export const firstVisitOf = (live: Record<string, string>, outcomes: Pick<Outcome, "asset" | "kind" | "observedAt" | "createdAt" | "removedAt" | "value">[], nounOf: (asset: string) => string): FirstVisit | null => {
  let best: FirstVisit | null = null;
  for (const o of outcomes) {
    if (!o.asset || o.removedAt || o.value <= 0 || (o.kind !== "visit" && o.kind !== "signup")) continue;
    const since = live[o.asset];
    if (!since) continue;
    const l = atMs(since);
    const at = Math.max(whenOf(o), l);
    if (best && at >= best.at) continue;
    const minutes = Math.max(0, Math.round((at - l) / 60_000));
    best = { asset: o.asset, live: l, at, minutes, line: `First visit from your ${nounOf(o.asset)}, ${afterWords(minutes)} after it went out.` };
  }
  return best;
};

// ------------------------------------------------------------------ the bet, written from it

export const FIRST_BET_DAYS = 14;
export const FIRST_BET_PASS = 3;

// "One of these posts brings 3 or more sign-ups by Dec 22": the bet the first result opens pre-filled.
export const betFromFirst = (c: Pick<FirstChannel, "frame">, now: Date = new Date()): Pick<Bet, "says" | "primary"> & { test: { by: string; pass: string } } => {
  const by = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + FIRST_BET_DAYS));
  const these = c.frame === "listing" ? "these listings" : "these posts";
  return { says: `One of ${these} brings ${FIRST_BET_PASS} or more sign-ups by ${shortDay(by, now)}`, primary: "Sign-ups", test: { by, pass: `${FIRST_BET_PASS} sign-ups` } };
};
