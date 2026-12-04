// Channels: how copy leaves Tract. Each defines its fields, its hard spatial
// limits (which block approval unless a person overrides them) and the links a
// person uses to deliver it. Tract never sends anything itself.

import { renderCitations } from "./claimtext.ts";
import { gmailComposeUrl } from "./compose.ts";
import { emailCraft } from "./lint.ts";
import { tagLinks } from "./ref.ts";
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

const words = (t: string): number => (t.match(/\S+/g) ?? []).length;
const limit = (id: string, label: string, n: number, max: number, unit: string, hint: string, hard = true): Check => ({
  id,
  label,
  value: `${n}/${max} ${unit}`,
  ok: n > 0 && n <= max,
  hint,
  hard,
});

const email: Channel = {
  id: "email",
  label: "Email",
  verb: "Write",
  oneToOne: true,
  fields: { to: true, subject: true, title: false },
  placeholder: "Write it the way you'd say it.",
  // Gmail on a phone shows about 35 characters of a subject.
  limits: (t) => [limit("subject_len", "Subject fits a phone", t.subject.length, 35, "chars", "Phones cut subjects past 35 characters."), limit("body_len", "Length", words(t.body), 150, "words", "Over 150 words, nobody reads it.")],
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
  // Only X and Bluesky stop at 280; Hacker News, LinkedIn and Reddit take longer posts.
  limits: (t) => [limit("post_len", "Fits X and Bluesky", t.body.length, 280, "chars", "Longer is fine for Hacker News, LinkedIn or Reddit, not for X or Bluesky.", false)],
  craft: (t) => [{ id: "links", label: "Links", value: String((t.body.match(/https?:\/\//g) ?? []).length), ok: (t.body.match(/https?:\/\//g) ?? []).length <= 1, hint: "At most one link.", hard: false }],
  // A reply goes where they said it; a short post can open X or Bluesky ready to go.
  deliveries: (t, sourceUrl) => [
    ...(sourceUrl ? [{ label: "Open the thread to reply", url: sourceUrl }] : []),
    ...(t.body.length > 280
      ? []
      : [
          { label: "Open X", url: `https://x.com/intent/post?text=${encodeURIComponent(t.body)}` },
          { label: "Open Bluesky", url: `https://bsky.app/intent/compose?text=${encodeURIComponent(t.body)}` },
        ]),
  ],
};

const page: Channel = {
  id: "page",
  label: "Page",
  verb: "Page",
  oneToOne: false,
  fields: { to: false, subject: false, title: true },
  placeholder: "The page that answers this. Lead with the answer.",
  limits: (t) => [limit("title_len", "Title", t.title.length, 70, "chars", "Search cuts titles past 70.")],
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
  limits: (t) => [limit("listing_len", "Fits a listing", t.body.length, 500, "chars", "Directories cut at 500.")],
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
      limit("headline_words", "Headline", words(t.title), 10, "words", "A hero headline is read in one glance."),
      { id: "props", label: "Value props", value: `${props}/3`, ok: props <= 3, hint: "More than three and none land.", hard: true },
      limit("hero_words", "Total words", words(t.title) + words(t.body), 45, "words", "Heroes that need scrolling don't work."),
    ];
  },
  craft: () => [],
  deliveries: () => [],
};

const note: Channel = {
  id: "note",
  label: "Note",
  verb: "Log",
  oneToOne: false,
  fields: { to: false, subject: false, title: false },
  placeholder: "A call or a word in person. What happened?",
  limits: () => [],
  craft: () => [],
  deliveries: () => [],
};

// The text exactly as it reaches the world: facts in words, links carrying the copy's ref.
export const outgoing = (t: CopyText, ref: string, claims: Claim[]): CopyText => ({
  to: t.to,
  subject: renderCitations(t.subject, claims),
  title: renderCitations(t.title, claims),
  body: tagLinks(renderCitations(t.body, claims), ref),
});

export const CHANNEL_DEFS: Record<ChannelId, Channel> = { email, post, page, listing, hero, note };

export const channelInfo = (): ChannelInfo[] => Object.values(CHANNEL_DEFS).map(({ id, label, verb, oneToOne }) => ({ id, label, verb, oneToOne }));
