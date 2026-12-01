// Channels carry moves out of gtm. Each is a small plug-in: what fields a move
// needs, which checks apply, and how you deliver it yourself. No channel sends
// on its own; delivery always ends in your hand (a compose window, a copy, a file).
// Pure module: the web app uses it for live checks and delivery links.

import { gmailComposeUrl } from "../core/compose.ts";
import { lintMessage, unbackedFigures, type Check } from "../core/lint.ts";
import type { ChannelId, ChannelInfo } from "../core/types.ts";

export interface MoveDraft {
  to: string;
  subject: string;
  title: string;
  body: string;
}

export interface CheckContext {
  claimTexts: string[];
  avoid: string[];
  firstTouch: boolean;
}

export interface Delivery {
  label: string;
  url: string | null;
}

export interface Channel extends ChannelInfo {
  fields: { to: boolean; subject: boolean; title: boolean };
  placeholder: string;
  checks: (d: MoveDraft, ctx: CheckContext) => Check[];
  deliveries: (d: MoveDraft, sourceUrl: string | null) => Delivery[];
}

const claimsCheck = (body: string, ctx: CheckContext): Check => {
  const unbacked = unbackedFigures(body, ctx.claimTexts);
  return { id: "claims", label: "Claims backed", value: unbacked.length ? unbacked.join(", ") : "all", ok: unbacked.length === 0, hint: "Every number or price must be in claims.md." };
};

const voiceCheck = (body: string, ctx: CheckContext): Check => {
  const hit = ctx.avoid.filter((a) => a && body.toLowerCase().includes(a.toLowerCase()));
  return { id: "voice", label: "Voice", value: hit.length ? hit.join(", ") : "clean", ok: hit.length === 0, hint: "Phrases listed under Avoid in voice.md." };
};

const lengthCheck = (body: string, max: number, unit: "chars" | "words"): Check => {
  const n = unit === "chars" ? body.length : (body.match(/\S+/g) ?? []).length;
  return { id: "length", label: "Length", value: `${n} ${unit}`, ok: n > 0 && n <= max, hint: `Keep it under ${max} ${unit}.` };
};

const email: Channel = {
  id: "email",
  label: "Email",
  verb: "Email them",
  oneToOne: true,
  fields: { to: true, subject: true, title: false },
  placeholder: "Write it the way you'd say it.",
  checks: (d, ctx) => lintMessage(d.subject, d.body, ctx),
  deliveries: (d) => [{ label: "Open in Gmail", url: gmailComposeUrl(d.to, d.subject, d.body) }],
};

const post: Channel = {
  id: "post",
  label: "Post",
  verb: "Post about it",
  oneToOne: false,
  fields: { to: false, subject: false, title: false },
  placeholder: "Say the pattern you saw, in your words. One idea.",
  checks: (d, ctx) => [
    lengthCheck(d.body, 280, "chars"),
    { id: "links", label: "Links", value: String((d.body.match(/https?:\/\//g) ?? []).length), ok: (d.body.match(/https?:\/\//g) ?? []).length <= 1, hint: "At most one link." },
    claimsCheck(d.body, ctx),
    voiceCheck(d.body, ctx),
  ],
  deliveries: (d) => [
    { label: "Open X", url: `https://x.com/intent/post?text=${encodeURIComponent(d.body)}` },
    { label: "Open Bluesky", url: `https://bsky.app/intent/compose?text=${encodeURIComponent(d.body)}` },
  ],
};

const page: Channel = {
  id: "page",
  label: "Page",
  verb: "Write a page",
  oneToOne: false,
  fields: { to: false, subject: false, title: true },
  placeholder: "The page that answers this. Markdown. Lead with the answer.",
  checks: (d, ctx) => [
    { id: "title", label: "Title", value: `${d.title.length} chars`, ok: d.title.length > 0 && d.title.length <= 70, hint: "Under 70 characters, the question it answers." },
    { id: "length", label: "Length", value: `${(d.body.match(/\S+/g) ?? []).length} words`, ok: (d.body.match(/\S+/g) ?? []).length >= 150, hint: "A page that answers should be at least 150 words." },
    claimsCheck(d.body, ctx),
    voiceCheck(d.body, ctx),
  ],
  // Approved pages are written to the product repo's gtm/outbox/ by the server.
  deliveries: () => [{ label: "Save to gtm/outbox", url: null }],
};

const listing: Channel = {
  id: "listing",
  label: "Listing",
  verb: "Write the listing",
  oneToOne: false,
  fields: { to: false, subject: false, title: true },
  placeholder: "What a directory should say about you, from gtm.md only.",
  checks: (d, ctx) => [lengthCheck(d.body, 500, "chars"), claimsCheck(d.body, ctx), voiceCheck(d.body, ctx)],
  deliveries: (_d, sourceUrl) => [{ label: "Open the directory", url: sourceUrl }],
};

const note: Channel = {
  id: "note",
  label: "Note",
  verb: "Log it",
  oneToOne: false,
  fields: { to: false, subject: false, title: false },
  placeholder: "A call, a meeting, a word in person. What happened?",
  checks: () => [],
  deliveries: () => [],
};

export const CHANNEL_DEFS: Record<ChannelId, Channel> = { email, post, page, listing, note };

export const channelInfo = (): ChannelInfo[] =>
  Object.values(CHANNEL_DEFS).map(({ id, label, oneToOne, verb }) => ({ id, label, oneToOne, verb }));
