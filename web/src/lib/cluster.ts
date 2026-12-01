// How the Field groups signals, and which move a group's shape suggests.
// Themes come from agents (gtm_tag_signals) or from you; untagged signals group by lens.

import type { ChannelId, Signal, Truth } from "@core/types.ts";
import { hoursSince } from "./api";

export interface Cluster {
  key: string;
  product: string;
  label: string;
  tagged: boolean;
  signals: Signal[];
  strength: number;
  suggest: ChannelId;
  why: string;
}

// The shape of a group points at the move:
//   directories or lists          -> a listing
//   questions you're missing from -> a page
//   one strong person             -> a one-to-one email
//   several people, same thing    -> one post that answers all of them
export const suggestMove = (signals: Signal[], lensMove?: ChannelId): { channel: ChannelId; why: string } => {
  const kinds = new Set(signals.map((s) => s.kind));
  const people = new Set(signals.filter((s) => s.entityId !== null && (s.kind === "person" || s.kind === "community" || s.kind === "inbound")).map((s) => s.entityId));
  if (kinds.size === 1 && kinds.has("surface")) return { channel: "listing", why: "A directory or list you should be on." };
  if (kinds.has("search")) return { channel: "page", why: "A question where you're missing from the answer." };
  if (signals.length >= 3 && people.size >= 3) return { channel: "post", why: `${people.size} people saying the same thing: answer them all at once.` };
  if (people.size === 1) return { channel: "email", why: "One person with a clear need." };
  return { channel: lensMove ?? "email", why: lensMove ? "The lens's usual move." : "One-to-one by default." };
};

export const clusterSignals = (signals: Signal[], truths: Record<string, Truth>): Cluster[] => {
  const groups = new Map<string, Cluster>();
  for (const s of signals) {
    const theme = s.themes[0];
    const play = truths[s.product]?.plays.find((p) => p.id === s.play);
    const key = `${s.product}:${theme ? `t:${theme}` : `l:${s.play ?? s.sourceName}`}`;
    const label = theme ?? (play ? play.name : s.sourceName);
    const g = groups.get(key) ?? { key, product: s.product, label, tagged: Boolean(theme), signals: [], strength: 0, suggest: "email" as ChannelId, why: "" };
    g.signals.push(s);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => {
      g.signals.sort((a, b) => b.strength - a.strength);
      g.strength = Math.round(g.signals.reduce((a, s) => a + s.strength, 0) / g.signals.length);
      const lens = truths[g.product]?.plays.find((p) => p.id === g.signals[0]?.play)?.move;
      const sug = suggestMove(g.signals, lens);
      g.suggest = sug.channel;
      g.why = sug.why;
      return g;
    })
    .sort((a, b) => Number(b.tagged) - Number(a.tagged) || b.strength * Math.sqrt(b.signals.length) - a.strength * Math.sqrt(a.signals.length));
};

// Fresh signals are bright; a two-week-old one is faded.
export const freshness = (s: Signal): number => Math.max(0.45, 1 - hoursSince(s.observedAt) / (14 * 24));
