// Channels: how copy leaves Cofork. Each defines its fields, its hard spatial
// limits (which block approval unless a person overrides them) and the links a
// person uses to deliver it. Cofork never sends anything itself. The numbers, their
// sources and the dates they were checked live in the distribution index.

import { renderCitations } from "./claimtext.ts";
import { gmailComposeUrl } from "./compose.ts";
import { emailCraft } from "./lint.ts";
import { graphemes, limitOf, xLength } from "./distribution.ts";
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
  // The place has no field for the words (a reply, a Facebook group, Hacker News past its title):
  // they go on the clipboard in the same click.
  paste?: boolean;
}

export interface Channel extends ChannelInfo {
  fields: { to: boolean; subject: boolean; title: boolean };
  placeholder: string;
  // `meant`: the places the copy is meant for (X, Bluesky), from placesNamed. A place's own limit
  // then blocks approval like a hard one.
  limits: (t: CopyText, meant?: string[]) => Check[];
  craft: (t: CopyText, firstTouch: boolean) => Check[];
  deliveries: (t: CopyText, sourceUrl: string | null, meant?: string[]) => Delivery[];
}

const words = (t: string): number => (t.match(/\S+/g) ?? []).length;
// How a limit's value says the copy is over it for the place it's meant for ("447/280 chars: too long for X").
export const TOO_LONG_FOR = ": too long for ";
// A check against one of the channel's indexed limits.
const limit = (channel: ChannelId, id: string, n: number, meant: string[] = []): Check => {
  const l = limitOf(channel, id);
  const forThere = Boolean(l.where && meant.includes(l.where));
  return { id, label: l.label, value: `${n}/${l.max} ${l.unit === "graphemes" ? "chars" : l.unit}${forThere && n > l.max ? `${TOO_LONG_FOR}${l.where ?? ""}` : ""}`, ok: n > 0 && n <= l.max, hint: l.hint, hard: l.hard || forThere };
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

// X and Bluesky are where a post goes unless it's named for somewhere else (a Show HN, a Facebook group, a text).
const socialToo = (meant: string[]): boolean => meant.includes("X") || meant.includes("Bluesky") || meant.every((m) => m === "X" || m === "Bluesky");
// A Hacker News story's title is the copy's title. With none yet, there's nothing to measure, and you
// type it on HN's own form.
const hnTitle = (t: CopyText): string => t.title.trim();
const firstLink = (body: string): string => (body.match(/https?:\/\/[^\s)>\]<"']+/)?.[0] ?? "").replace(/[.,;:!?'"]+$/, "");

// A text counts the way phones do: plain GSM characters fit 160 (the extension ones take two), and one
// character outside them sends the whole text as UCS-2, 70 to a text. Longer ones split into parts of 153 or 67.
const GSM = new Set([..."@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"]);
const GSM_EXT = new Set([..."^{}\\[~]|€\f"]);
export const textLength = (body: string): { n: number; gsm: boolean; parts: number } => {
  const chars = [...body];
  const gsm = chars.every((c) => GSM.has(c) || GSM_EXT.has(c));
  const n = gsm ? chars.reduce((s, c) => s + (GSM_EXT.has(c) ? 2 : 1), 0) : body.length;
  const [one, part] = gsm ? [160, 153] : [70, 67];
  return { n, gsm, parts: n <= one ? 1 : Math.ceil(n / part) };
};
// Over one text isn't wrong, it just costs more: the check says how many it takes and never blocks.
const textFits = (body: string): Check => {
  const { n, gsm, parts } = textLength(body);
  const c = limit("post", gsm ? "sms_len" : "sms_unicode_len", n);
  return { ...c, value: `${c.value}${parts > 1 ? ` · ${parts} texts` : ""}`, hard: false };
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
  // Hacker News, a Facebook group or a text: only when the copy is named for one, its own limit runs.
  limits: (t, meant = []) => [
    ...(socialToo(meant) ? [limit("post", "post_len", xLength(t.body), meant)] : []),
    ...(meant.includes("Bluesky") ? [limit("post", "bluesky_len", graphemes(t.body), meant)] : []),
    ...(meant.includes("Hacker News") && hnTitle(t) ? [limit("post", "hn_title_len", hnTitle(t).length, meant)] : []),
    ...(meant.includes("Facebook group") ? [limit("post", "facebook_len", t.body.length, meant)] : []),
    ...(meant.includes("Text message") ? [textFits(t.body)] : []),
  ],
  craft: (t) => [{ id: "links", label: "Links", value: String((t.body.match(/https?:\/\//g) ?? []).length), ok: (t.body.match(/https?:\/\//g) ?? []).length <= 1, hint: "At most one link.", hard: false }],
  // A reply goes where they said it. A post named for Hacker News or a Facebook group opens there;
  // any other post that fits opens X or Bluesky ready to go. A text has no link: it's copied.
  deliveries: (t, sourceUrl, meant = []) => [
    ...(sourceUrl ? [{ label: "Open the thread to reply", url: sourceUrl, paste: true }] : []),
    ...(meant.includes("Hacker News") && fits("post", "hn_title_len", hnTitle(t).length)
      ? [{ label: "Open Hacker News", url: `https://news.ycombinator.com/submitlink?u=${encodeURIComponent(firstLink(t.body))}&t=${encodeURIComponent(hnTitle(t))}`, paste: true }]
      : []),
    ...(meant.includes("Facebook group") ? [{ label: "Open your Facebook groups", url: "https://www.facebook.com/groups/feed/", paste: true }] : []),
    ...(socialToo(meant) && fits("post", "post_len", xLength(t.body)) ? [{ label: "Open X", url: `https://x.com/intent/post?text=${encodeURIComponent(t.body)}` }] : []),
    ...(socialToo(meant) && fits("post", "bluesky_len", graphemes(t.body)) ? [{ label: "Open Bluesky", url: `https://bsky.app/intent/compose?text=${encodeURIComponent(t.body)}` }] : []),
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

// The words as copied out of Cofork, approved or not: every link carries the ref, so the first result
// lands on these words even when they went out before the yes.
export const copyOut = (t: Pick<CopyText, "title" | "body">, ref: string): string => tagLinks([t.title, t.body].filter((x) => x.trim()).join("\n\n"), ref);

export const CHANNEL_DEFS: Record<ChannelId, Channel> = { email, post, page, listing, hero, note };

export const channelInfo = (): ChannelInfo[] => Object.values(CHANNEL_DEFS).map(({ id, label, verb, oneToOne }) => ({ id, label, verb, oneToOne }));
