// Which draft a selection's shape suggests, and how fresh a find is.

import type { ChannelId, Signal } from "@core/types.ts";
import { hoursSince } from "./api";

// The shape of a group points at the move:
//   directories or lists          -> a listing
//   questions you're missing from -> a page
//   one strong person             -> a one-to-one email
//   several people, same thing    -> one post that answers all of them
export const suggestMove = (signals: Signal[], lensMove?: ChannelId): { channel: ChannelId; why: string } => {
  const kinds = new Set(signals.map((s) => s.kind));
  const people = new Set(signals.filter((s) => s.entityId !== null && (s.kind === "person" || s.kind === "community" || s.kind === "inbound")).map((s) => s.entityId));
  if (kinds.size === 1 && kinds.has("surface")) return { channel: "listing", why: "Get listed." };
  if (kinds.size === 1 && kinds.has("market")) return { channel: "hero", why: "Answer it on your homepage." };
  if (kinds.has("search")) return { channel: "page", why: "Answer it with a page." };
  if (signals.length >= 3 && people.size >= 3) return { channel: "post", why: `${people.size} people, one post.` };
  if (people.size === 1) return { channel: "email", why: "Write to them." };
  return { channel: lensMove ?? "email", why: "" };
};

// Fresh signals are bright; a two-week-old one is faded.
export const freshness = (s: Signal): number => Math.max(0.45, 1 - hoursSince(s.observedAt) / (14 * 24));
