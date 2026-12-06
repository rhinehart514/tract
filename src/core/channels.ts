// Channels: how copy leaves Tract. Each defines its fields, its hard spatial
// limits (which block approval unless a person overrides them) and the links a
// person uses to deliver it. Tract never sends anything itself. The numbers, their
// sources and the dates they were checked live in the distribution index.

import { renderCitations } from "./claimtext.ts";
import { gmailComposeUrl } from "./compose.ts";
import { graphemes, limitOf, xLength } from "./distribution.ts";
import type { ChannelId, ChannelInfo, Check, Claim } from "./types.ts";

export interface CopyText {
  to: string;
  subject: string;
  title: string;
  body: string;
}

export interface Delivery {
  label: string;
  url: string | null;
}

export interface Channel extends ChannelInfo {
  fields: { to: boolean; subject: boolean; title: boolean };
  placeholder: string;
  limits: (t: CopyText) => Check[];
  craft: (t: CopyText, firstTouch: boolean) => Check[];
  deliveries: (t: CopyText, sourceUrl: string | null) => Delivery[];
}

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;
const words = (t: string): number => count(t, /\S+/g);
// A check against one of the channel's indexed limits.
const limit = (channel: ChannelId, id: string, n: number): Check => {
  const l = limitOf(channel, id);
  return { id, label: l.label, value: `${n}/${l.max} ${l.unit === "graphemes" ? "chars" : l.unit}`, ok: n > 0 && n <= l.max, hint: l.hint, hard: l.hard };
};
const fits = (channel: ChannelId, id: string, n: number): boolean => n <= limitOf(channel, id).max;

// Craft checks for a one-to-one email: soft advice from public reply-rate data
// (Gong, Instantly 2026). They never block; hard limits come from the index.
const BUZZ = /\b(free|guarantee|quick|synergy|revolutionary|game.?changer|unlock|leverage|boost)\b|!/i;
const emailCraft = (subject: string, body: string, firstTouch: boolean): Check[] => {
  const [w, sentences, asks, links] = [words(body), count(body, /[.!?](\s|$)/g), count(body, /\?/g), count(body, /https?:\/\/|www\./g)];
  const [me, you, sw] = [count(body, /\b(I|we|our|my|us)\b/gi), count(body, /\b(you|your)\b/gi), words(subject)];
  const rows: [id: string, label: string, value: string, ok: boolean, hint: string][] = [
    ["words", "Words", String(w), w > 0 && w <= 100, "Replies peak under 100 words."],
    ["sentences", "Sentences", String(sentences), sentences <= 5, "Three or four read best on a phone."],
    ["asks", "One ask", String(asks), asks === 1, "End on one easy question."],
    ["links", "Links", String(links), !firstTouch || links === 0, "No links in a first email."],
    ["you", "You vs I", `${you}:${me}`, you >= me, "About them more than you."],
    ["subject_words", "Subject", `${sw} words`, sw > 0 && sw <= 5 && !/\d/.test(subject) && !BUZZ.test(subject), "Short and plain."],
  ];
  return rows.map(([id, label, value, ok, hint]) => ({ id, label, value, ok, hint, hard: false }));
};

// A copy's ref (its id) rides along in its links (?ref=launch-post) so a visit can be traced back
// to the words that caused it. A Stripe Payment Link also carries it as client_reference_id, which
// Stripe hands back on the completed Checkout Session, so a payment lands on the copy that sold it
// (docs/adr/0005, 0014).
// Stripe keeps client_reference_id only when it's alphanumeric, dashes or underscores, at
// most 200 characters; anything else it silently drops (docs.stripe.com/payment-links/url-parameters,
// checked 2026-12-06). Copy ids are lowercase-with-dashes, so every one fits.
export const REF = /^[A-Za-z0-9_-]{1,200}$/;
export const isRef = (s: string): boolean => REF.test(s);

const STRIPE_LINK = /^(?:buy|checkout)\.stripe\.com$/i;
export const isPaymentLink = (u: URL): boolean => STRIPE_LINK.test(u.hostname);

// Punctuation that ends a sentence, not the link: "see https://a.com." keeps its period outside.
const TRAILING = /[.,;:!?'"]+$/;

// One link, tagged. Idempotent: a link that already has a ref (or a client_reference_id)
// keeps it, so tagging twice never doubles a parameter or overwrites someone else's.
export const tagUrl = (url: string, ref: string): string => {
  if (!isRef(ref)) return url;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return url;
  let changed = false;
  if (!u.searchParams.has("ref")) {
    u.searchParams.set("ref", ref);
    changed = true;
  }
  if (isPaymentLink(u) && !u.searchParams.has("client_reference_id")) {
    u.searchParams.set("client_reference_id", ref);
    changed = true;
  }
  return changed ? u.toString() : url;
};

// Add ?ref= to every link in a text, keeping any query string it already has.
export const tagLinks = (text: string, ref: string): string =>
  text.replace(/https?:\/\/[^\s)>\]<"']+/g, (match) => {
    const tail = TRAILING.exec(match)?.[0] ?? "";
    const url = tail ? match.slice(0, -tail.length) : match;
    return tagUrl(url, ref) + tail;
  });

// The refs a text's links carry, in order, once each.
export const refsIn = (text: string): string[] => {
  const out = new Set<string>();
  for (const m of text.matchAll(/https?:\/\/[^\s)>\]<"']+/g)) {
    try {
      const u = new URL(m[0].replace(TRAILING, ""));
      const r = u.searchParams.get("ref") ?? u.searchParams.get("client_reference_id");
      if (r && isRef(r)) out.add(r);
    } catch {
      // not a URL
    }
  }
  return [...out];
};

const email: Channel = {
  id: "email",
  label: "Email",
  verb: "Write",
  oneToOne: true,
  fields: { to: true, subject: true, title: false },
  placeholder: "Write it the way you'd say it.",
  limits: (t) => [limit("email", "subject_len", t.subject.length), limit("email", "body_len", words(t.body))],
  craft: (t, first) => emailCraft(t.subject, t.body, first),
  deliveries: (t) => [{ label: "Open in Gmail", url: gmailComposeUrl(t.to, t.subject, t.body) }],
};

const post: Channel = {
  id: "post",
  label: "Post",
  verb: "Post",
  oneToOne: false,
  fields: { to: false, subject: false, title: false },
  placeholder: "Say the pattern you saw. One idea.",
  // X stops at 280 and Bluesky at 300; Hacker News, LinkedIn and Reddit take longer posts. Never blocks.
  limits: (t) => [limit("post", "post_len", xLength(t.body))],
  craft: (t) => [{ id: "links", label: "Links", value: String((t.body.match(/https?:\/\//g) ?? []).length), ok: (t.body.match(/https?:\/\//g) ?? []).length <= 1, hint: "At most one link.", hard: false }],
  // A reply goes where they said it; a post that fits opens X or Bluesky ready to go.
  deliveries: (t, sourceUrl) => [
    ...(sourceUrl ? [{ label: "Open the thread to reply", url: sourceUrl }] : []),
    ...(fits("post", "post_len", xLength(t.body)) ? [{ label: "Open X", url: `https://x.com/intent/post?text=${encodeURIComponent(t.body)}` }] : []),
    ...(fits("post", "bluesky_len", graphemes(t.body)) ? [{ label: "Open Bluesky", url: `https://bsky.app/intent/compose?text=${encodeURIComponent(t.body)}` }] : []),
  ],
};

const page: Channel = {
  id: "page",
  label: "Page",
  verb: "Page",
  oneToOne: false,
  fields: { to: false, subject: false, title: true },
  placeholder: "The page that answers this. Lead with the answer.",
  limits: (t) => [limit("page", "title_len", t.title.length)],
  craft: (t) => [{ id: "depth", label: "Depth", value: `${words(t.body)} words`, ok: words(t.body) >= 150, hint: "An answer needs about 150 words.", hard: false }],
  deliveries: () => [],
};

const listing: Channel = {
  id: "listing",
  label: "Listing",
  verb: "List us",
  oneToOne: false,
  fields: { to: false, subject: false, title: true },
  placeholder: "What a directory should say about you.",
  limits: (t) => [limit("listing", "listing_len", t.body.length)],
  craft: () => [],
  deliveries: (_t, url) => [{ label: "Open the directory", url }],
};

// A website hero: one headline, one line under it, at most three value props.
const hero: Channel = {
  id: "hero",
  label: "Hero",
  verb: "Hero",
  oneToOne: false,
  fields: { to: false, subject: false, title: true },
  placeholder: "One line under the headline, then up to three bullets.",
  limits: (t) => {
    const props = t.body.split("\n").filter((l) => /^\s*[-*•]\s+/.test(l)).length;
    return [
      limit("hero", "headline_words", words(t.title)),
      // No bullets is fine: the props check only stops a fourth.
      { ...limit("hero", "props", props), value: `${props}/${limitOf("hero", "props").max}`, ok: fits("hero", "props", props) },
      limit("hero", "hero_words", words(t.title) + words(t.body)),
    ];
  },
  craft: () => [],
  deliveries: () => [],
};

const note: Channel = { id: "note", label: "Note", verb: "Log", oneToOne: false, fields: { to: false, subject: false, title: false }, placeholder: "A call or a word in person. What happened?", limits: () => [], craft: () => [], deliveries: () => [] };

// The text exactly as it reaches the world: facts in words, links carrying the copy's ref.
export const outgoing = (t: CopyText, ref: string, claims: Claim[]): CopyText => ({
  to: t.to,
  subject: renderCitations(t.subject, claims),
  title: renderCitations(t.title, claims),
  body: tagLinks(renderCitations(t.body, claims), ref),
});

export const CHANNEL_DEFS: Record<ChannelId, Channel> = { email, post, page, listing, hero, note };

export const channelInfo = (): ChannelInfo[] => Object.values(CHANNEL_DEFS).map(({ id, label, verb, oneToOne }) => ({ id, label, verb, oneToOne }));
