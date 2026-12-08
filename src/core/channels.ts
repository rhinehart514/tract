// Channels: how copy leaves Tract. Each defines its fields, its hard spatial
// limits (which block approval unless a person overrides them) and the links a
// person uses to deliver it. Tract never sends anything itself. The numbers, their
// sources and the dates they were checked live in the distribution index.

import { renderCitations } from "./claimtext.ts";
import { gmailComposeUrl } from "./compose.ts";
import { emailCraft } from "./lint.ts";
import { graphemes, limitLabel, limitOf, xLength } from "./distribution.ts";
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
  // `meant`: the places the copy is meant for (X, Bluesky), from placesNamed. A place's own limit
  // then blocks approval like a hard one.
  limits: (t: CopyText, meant?: string[]) => Check[];
  craft: (t: CopyText, firstTouch: boolean) => Check[];
  deliveries: (t: CopyText, sourceUrl: string | null) => Delivery[];
}

const words = (t: string): number => (t.match(/\S+/g) ?? []).length;
// How a limit's value says the copy is over it for the place it's meant for ("447/280 chars: too long for X").
export const TOO_LONG_FOR = ": too long for ";
// A check against one of the channel's indexed limits.
const limit = (channel: ChannelId, id: string, n: number, meant: string[] = []): Check => {
  const l = limitOf(channel, id);
  const forThere = Boolean(l.where && meant.includes(l.where));
  return { id, label: limitLabel(l, n), value: `${n}/${l.max} ${l.unit === "graphemes" ? "chars" : l.unit}${forThere && n > l.max ? `${TOO_LONG_FOR}${l.where ?? ""}` : ""}`, ok: n > 0 && n <= l.max, hint: l.hint, hard: l.hard || forThere };
};
const fits = (channel: ChannelId, id: string, n: number): boolean => n <= limitOf(channel, id).max;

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
  // X stops at 280 and Bluesky at 300; Hacker News, LinkedIn and Reddit take longer posts. A post meant
  // for X or Bluesky has to fit there: that limit blocks approval. Any other post only shows it.
  // A post meant only for LinkedIn, Reddit or a short video is counted there instead of against X.
  limits: (t, meant = []) => {
    const elsewhere = ["LinkedIn", "Reddit", "Short video"].some((w) => meant.includes(w)) && !meant.includes("X") && !meant.includes("Bluesky");
    return [
      ...(elsewhere ? [] : [limit("post", "post_len", xLength(t.body), meant)]),
      ...(meant.includes("Bluesky") ? [limit("post", "bluesky_len", graphemes(t.body), meant)] : []),
      ...(meant.includes("LinkedIn") ? [limit("post", "linkedin_len", t.body.length, meant)] : []),
      ...(meant.includes("Reddit") ? [limit("post", "reddit_title", t.title.length, meant), limit("post", "reddit_len", t.body.length, meant)] : []),
      ...(meant.includes("Short video") ? [limit("post", "script_words", words(`${t.title} ${t.body}`), meant)] : []),
    ];
  },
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
