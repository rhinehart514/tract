// The distribution index (docs/adr/0016): a versioned record of how each channel
// works, so agents look it up instead of guessing from stale training data. Each
// limit and rule names its source and the date someone checked it. The copy checks
// in channels.ts read their numbers from here. Pure data: no Node imports.

import type { ChannelId } from "./types.ts";

// Bumped whenever any record changes. A record's own version counts its edits.
export const INDEX_VERSION = "2026-12-08";

export interface Sourced {
  // Where the fact can be checked, and the day it was.
  source: string;
  checkedAt: string;
}

// A number copy has to fit. "platform" limits are enforced by the place itself;
// "convention" limits are what works there, from research or long practice.
export interface ChannelLimit extends Sourced {
  id: string;
  label: string;
  measures: "subject" | "title" | "body" | "title+body" | "bullets";
  max: number;
  unit: "chars" | "graphemes" | "words" | "items";
  basis: "platform" | "convention";
  // Hard limits block approval unless a person gives a reason.
  hard: boolean;
  // The place the number belongs to, when the channel spans several (X, Bluesky).
  where?: string;
  // Words that say copy is meant for that place ("x", "tweet"): copy named so, or on a card named so, has
  // to fit, and this limit blocks approval like a hard one.
  names?: string[];
  hint: string;
}

export interface ChannelRule extends Sourced {
  id: string;
  text: string;
  basis: "platform" | "convention";
}

// How a person delivers it by hand. Cofork builds the link; the person sends.
export interface DeliveryRoute extends Partial<Sourced> {
  label: string;
  // A link with {text}, {to}, {subject} filled in, or null when it's the person's own place.
  link: string | null;
  // Over this length (in the limit's unit) the link isn't offered.
  fitsLimit?: string;
}

// An MCP server, CLI or API that acts on the channel or measures it.
export interface ChannelBinding extends Sourced {
  name: string;
  kind: "mcp" | "cli" | "api";
  does: "drafts" | "posts" | "measures";
  scopes: string[];
  rateLimit: string;
  unitCost: string;
}

export interface ChannelRecord {
  id: ChannelId;
  version: number;
  label: string;
  summary: string;
  // Other words people and agents use for it; resolve matches these.
  aka: string[];
  formats: string[];
  limits: ChannelLimit[];
  delivery: DeliveryRoute[];
  rules: ChannelRule[];
  bindings: ChannelBinding[];
}

const CHECKED = "2026-12-06";
const BSKY_LEXICON = "https://github.com/bluesky-social/atproto/blob/main/lexicons/app/bsky/feed/post.json";
const X_COUNTING = "https://docs.x.com/fundamentals/counting-characters";
const NNG_READING = "https://www.nngroup.com/articles/how-users-read-on-the-web/";
// Checked this day: Hacker News, Facebook groups and text messages.
const LOOKED = "2026-12-07";
const HN_SHOW = "https://news.ycombinator.com/showhn.html";
const HN_GUIDELINES = "https://news.ycombinator.com/newsguidelines.html";
// HN's own submit form sits behind a login; its published Arc source (kept as Anarki) sets the limit.
const HN_TITLE = "https://github.com/arclanguage/anarki/blob/master/apps/news/news.arc#L1563";
const SMS_LIMIT = "https://www.twilio.com/docs/glossary/what-sms-character-limit";

export const INDEX: Record<ChannelId, ChannelRecord> = {
  email: {
    id: "email",
    version: 1,
    label: "Email",
    summary: "One person, one email from your own inbox. Cofork opens Gmail with it filled in; you send it.",
    aka: ["gmail", "cold email", "outreach", "inbox", "follow-up", "intro"],
    formats: ["plain text", "one to one"],
    limits: [
      {
        id: "subject_len",
        label: "Subject fits a phone",
        measures: "subject",
        max: 35,
        unit: "chars",
        basis: "convention",
        hard: true,
        hint: "Phones cut subjects past 35 characters.",
        source: "https://www.buzzstream.com/blog/email-subject-line-length/",
        checkedAt: CHECKED,
      },
      {
        id: "body_len",
        label: "Length",
        measures: "body",
        max: 150,
        unit: "words",
        basis: "convention",
        hard: true,
        hint: "Over 150 words, nobody reads it.",
        source: "https://blog.boomerangapp.com/2016/02/7-tips-for-getting-more-responses-to-your-emails-with-data/",
        checkedAt: CHECKED,
      },
    ],
    delivery: [{ label: "Open in Gmail", link: "https://mail.google.com/mail/?view=cm&fs=1&to={to}&su={subject}&body={text}" }],
    rules: [
      {
        id: "bulk-spam-rate",
        text: "Gmail wants a reported spam rate under 0.1% and never 0.3% or more; above 0.3% a sender loses Google's help with delivery.",
        basis: "platform",
        source: "https://support.google.com/mail/answer/81126",
        checkedAt: CHECKED,
      },
      {
        id: "bulk-unsubscribe",
        text: "Sending more than 5,000 messages a day to Gmail, marketing mail needs one-click unsubscribe headers.",
        basis: "platform",
        source: "https://support.google.com/mail/answer/14229414",
        checkedAt: CHECKED,
      },
    ],
    bindings: [
      {
        name: "Gmail API (users.drafts.create)",
        kind: "api",
        does: "drafts",
        scopes: ["https://www.googleapis.com/auth/gmail.compose"],
        rateLimit: "6,000 quota units per user per minute",
        unitCost: "10 quota units per draft; no charge",
        source: "https://developers.google.com/workspace/gmail/api/reference/quota",
        checkedAt: CHECKED,
      },
    ],
  },
  post: {
    id: "post",
    version: 4,
    label: "Post",
    summary: "A public post, a reply, or words people pass along: X, Bluesky, Hacker News, LinkedIn, Reddit, a Facebook group or a text message. Short ones open ready to post.",
    aka: ["x", "twitter", "tweet", "bluesky", "bsky", "skeet", "hacker news", "hn", "show hn", "linkedin", "reddit", "facebook", "facebook group", "fb", "sms", "text message", "group text", "reply", "thread", "social"],
    formats: ["plain text", "one link at most"],
    limits: [
      {
        id: "post_len",
        label: "Fits X",
        measures: "body",
        max: 280,
        unit: "chars",
        basis: "platform",
        hard: false,
        where: "X",
        names: ["x", "twitter", "tweet"],
        hint: "X stops at 280 (a link counts as 23). Bluesky takes 300; Hacker News, LinkedIn and Reddit take longer.",
        source: X_COUNTING,
        checkedAt: CHECKED,
      },
      {
        id: "bluesky_len",
        label: "Fits Bluesky",
        measures: "body",
        max: 300,
        unit: "graphemes",
        basis: "platform",
        hard: false,
        where: "Bluesky",
        names: ["bluesky", "bsky", "skeet"],
        hint: "Bluesky stops at 300 characters as you see them, and 3,000 bytes.",
        source: BSKY_LEXICON,
        checkedAt: CHECKED,
      },
      {
        id: "hn_title_len",
        label: "Fits a Hacker News title",
        measures: "title",
        max: 80,
        unit: "chars",
        basis: "platform",
        hard: false,
        where: "Hacker News",
        names: ["hn", "hacker news", "hackernews", "show hn"],
        hint: "Hacker News refuses a title over 80 characters.",
        source: HN_TITLE,
        checkedAt: LOOKED,
      },
      {
        id: "facebook_len",
        label: "Fits Facebook",
        measures: "body",
        max: 63206,
        unit: "chars",
        basis: "platform",
        hard: false,
        where: "Facebook group",
        names: ["facebook", "fb", "facebook group"],
        hint: "A Facebook post stops at 63,206 characters.",
        source: "https://www.ayrshare.com/docs/help-center/technical-support/character_limits.md",
        checkedAt: LOOKED,
      },
      {
        id: "sms_len",
        label: "Fits one text",
        measures: "body",
        max: 160,
        unit: "chars",
        basis: "platform",
        hard: false,
        where: "Text message",
        names: ["sms", "text message", "group text", "imessage"],
        hint: "One text holds 160 plain characters; a longer one goes as several parts of 153.",
        source: SMS_LIMIT,
        checkedAt: LOOKED,
      },
      {
        id: "sms_unicode_len",
        label: "Fits one text",
        measures: "body",
        max: 70,
        unit: "chars",
        basis: "platform",
        hard: false,
        hint: "An emoji, a curly quote or any character outside plain text drops one text to 70 characters, and parts of 67.",
        source: SMS_LIMIT,
        checkedAt: LOOKED,
      },
    ],
    delivery: [
      { label: "Open the thread to reply", link: null },
      { label: "Open X", link: "https://x.com/intent/post?text={text}", fitsLimit: "post_len", source: "https://docs.x.com/x-for-websites/post-button/guides/web-intent", checkedAt: CHECKED },
      { label: "Open Bluesky", link: "https://bsky.app/intent/compose?text={text}", fitsLimit: "bluesky_len", source: "https://docs.bsky.app/docs/advanced-guides/intent-links", checkedAt: CHECKED },
      // Fills the title and the link; the words go on the clipboard in the same click.
      { label: "Open Hacker News", link: "https://news.ycombinator.com/submitlink?u={url}&t={title}", fitsLimit: "hn_title_len", source: "https://news.ycombinator.com/bookmarklet.html", checkedAt: LOOKED },
      // Facebook has no link that fills a group post: the words go on the clipboard and your groups open.
      { label: "Open your Facebook groups", link: "https://www.facebook.com/groups/feed/", source: "https://www.facebook.com/groups/feed/", checkedAt: LOOKED },
      // A text goes from your own phone: copy it.
      { label: "Copy it for a text", link: null },
    ],
    rules: [
      {
        id: "x-weighting",
        text: "On X every link counts as 23 characters, and emoji and Chinese, Japanese or Korean characters count as 2.",
        basis: "platform",
        source: X_COUNTING,
        checkedAt: CHECKED,
      },
      {
        id: "bluesky-graphemes",
        text: "Bluesky counts characters as you see them: an emoji is one. A post must also fit in 3,000 bytes.",
        basis: "platform",
        source: BSKY_LEXICON,
        checkedAt: CHECKED,
      },
      {
        id: "intent-confirms",
        text: "Intent links only fill the composer; the person still presses post.",
        basis: "platform",
        source: "https://docs.bsky.app/docs/advanced-guides/intent-links",
        checkedAt: CHECKED,
      },
      {
        id: "show-hn",
        text: "A Show HN is a story whose title begins with \"Show HN\": something you made that people can try now, ideally without a sign-up. Landing pages, sign-up pages and blog posts aren't Show HNs.",
        basis: "platform",
        source: HN_SHOW,
        checkedAt: LOOKED,
      },
      {
        id: "hn-no-asking",
        text: "On Hacker News, don't ask friends to upvote or comment, and don't dress up a title with capitals, exclamation points or praise.",
        basis: "platform",
        source: HN_GUIDELINES,
        checkedAt: LOOKED,
      },
      {
        id: "facebook-group-approval",
        text: "A Facebook group's admins can hold every post for approval before members see it, and remove one that breaks a group rule. Read the group's rules before posting.",
        basis: "platform",
        source: "https://research.facebook.com/blog/2022/7/post-approvals-in-online-communities/",
        checkedAt: LOOKED,
      },
      {
        id: "sms-encoding",
        text: "A text of plain characters holds 160; one emoji or curly quote switches it to 70. A longer text is split into parts of 153 or 67, each sent and billed on its own.",
        basis: "platform",
        source: SMS_LIMIT,
        checkedAt: LOOKED,
      },
      {
        id: "sms-stop",
        text: "Business texting in the US has to honor STOP (and END, CANCEL, UNSUBSCRIBE, QUIT) and answer HELP; say how to opt out, like \"Reply STOP to opt out\", in the first text.",
        basis: "platform",
        source: "https://www.infobip.com/docs/essentials/usa-and-canada-compliance/usa-messaging-content-requirements",
        checkedAt: LOOKED,
      },
    ],
    bindings: [
      {
        name: "X API (POST /2/tweets)",
        kind: "api",
        does: "posts",
        scopes: ["tweet.write", "tweet.read", "users.read"],
        rateLimit: "pay per use; 3 million post reads a month",
        unitCost: "$0.015 per post, $0.20 per post with a link",
        source: "https://docs.x.com/x-api/getting-started/pricing",
        checkedAt: CHECKED,
      },
      {
        name: "Bluesky (com.atproto.repo.createRecord)",
        kind: "api",
        does: "posts",
        scopes: ["app password or OAuth atproto scope"],
        rateLimit: "5,000 points an hour, 35,000 a day per account; a post costs 3",
        unitCost: "free",
        source: "https://docs.bsky.app/docs/advanced-guides/rate-limits",
        checkedAt: CHECKED,
      },
    ],
  },
  page: {
    id: "page",
    version: 1,
    label: "Page",
    summary: "A page on your site that answers one question, for search and for AI answers.",
    aka: ["seo", "blog", "article", "landing page", "docs", "search", "answer page"],
    formats: ["markdown", "html"],
    limits: [
      {
        id: "title_len",
        label: "Title",
        measures: "title",
        max: 70,
        unit: "chars",
        basis: "convention",
        hard: true,
        hint: "Search cuts titles past 70.",
        source: "https://zyppy.com/title-tags/meta-title-tag-length/",
        checkedAt: CHECKED,
      },
    ],
    delivery: [],
    rules: [
      {
        id: "title-truncation",
        text: "Google sets no title limit; it cuts the title link to fit the screen, and sometimes writes its own from the page's main heading.",
        basis: "platform",
        source: "https://developers.google.com/search/docs/appearance/title-link",
        checkedAt: CHECKED,
      },
    ],
    bindings: [
      {
        name: "Google Search Console API (searchanalytics.query)",
        kind: "api",
        does: "measures",
        scopes: ["https://www.googleapis.com/auth/webmasters.readonly"],
        rateLimit: "1,200 queries per minute per site and user",
        unitCost: "free",
        source: "https://developers.google.com/webmaster-tools/limits",
        checkedAt: CHECKED,
      },
    ],
  },
  listing: {
    id: "listing",
    version: 1,
    label: "Listing",
    summary: "What a directory or launch site says about you: Product Hunt, marketplaces, MCP registries.",
    aka: ["directory", "product hunt", "marketplace", "registry", "launch", "app store"],
    formats: ["plain text"],
    limits: [
      {
        id: "listing_len",
        label: "Fits a listing",
        measures: "body",
        max: 500,
        unit: "chars",
        basis: "platform",
        hard: true,
        where: "Product Hunt",
        hint: "Directories cut at 500.",
        source: "https://www.producthunt.com/launch/preparing-for-launch",
        checkedAt: CHECKED,
      },
    ],
    delivery: [{ label: "Open the directory", link: null }],
    rules: [
      {
        id: "ph-tagline",
        text: "Product Hunt taglines stop at 60 characters, and only the first 260 of a description show before it's opened.",
        basis: "platform",
        source: "https://www.producthunt.com/launch/preparing-for-launch",
        checkedAt: CHECKED,
      },
    ],
    bindings: [],
  },
  hero: {
    id: "hero",
    version: 1,
    label: "Hero",
    summary: "The top of your homepage: one headline, one line under it, at most three value props.",
    aka: ["homepage", "headline", "website", "above the fold", "value props"],
    formats: ["headline", "subhead", "bullets"],
    limits: [
      { id: "headline_words", label: "Headline", measures: "title", max: 10, unit: "words", basis: "convention", hard: true, hint: "A hero headline is read in one glance.", source: NNG_READING, checkedAt: CHECKED },
      { id: "props", label: "Value props", measures: "bullets", max: 3, unit: "items", basis: "convention", hard: true, hint: "More than three and none land.", source: NNG_READING, checkedAt: CHECKED },
      { id: "hero_words", label: "Total words", measures: "title+body", max: 45, unit: "words", basis: "convention", hard: true, hint: "Heroes that need scrolling don't work.", source: NNG_READING, checkedAt: CHECKED },
    ],
    delivery: [],
    rules: [
      {
        id: "scanning",
        text: "Most people scan a new page rather than read it, so the first words of the headline carry it.",
        basis: "convention",
        source: NNG_READING,
        checkedAt: CHECKED,
      },
    ],
    bindings: [],
  },
  note: {
    id: "note",
    version: 1,
    label: "Note",
    summary: "A call, a meeting or a word in person, logged so the outcome counts.",
    aka: ["call", "meeting", "in person", "log", "conversation"],
    formats: ["plain text"],
    limits: [],
    delivery: [],
    rules: [],
    bindings: [],
  },
};

// Where Cofork reads people from, for find runs and list fills (src/signal/sources.ts, reddit.ts).
// Read-only: Cofork's own code calls these, never the agent's web fetch, and none of them can post.
// Each says what was seen when it was last checked live, so a source that stops answering is found.
export interface ListeningSource extends Sourced {
  id: "hn" | "github" | "bluesky" | "reddit" | "reddit-public" | "reddit-archive";
  label: string;
  // What's called, as a template.
  endpoint: string;
  // What it needs from the person: nothing, their `gh` sign-in, or an app they make.
  needs: string;
  // What the live check saw.
  seen: string;
}

const HEARD = "2026-12-07";
// Re-checked live on 2026-12-08 while measuring how many people a branch fill finds (PR build/people-supply).
const RECHECKED = "2026-12-08";
export const LISTENING: ListeningSource[] = [
  {
    id: "hn",
    label: "Hacker News",
    endpoint: "https://hn.algolia.com/api/v1/search_by_date?query={words}&tags=(story,comment)&numericFilters=created_at_i>{since}",
    needs: "nothing",
    seen: "Answered without a key: stories and comments newest first, each with objectID, author, created_at_i and comment_text or story_text (HTML). items/{id} returns a thread with its replies.",
    source: "https://hn.algolia.com/api",
    checkedAt: HEARD,
  },
  {
    id: "github",
    label: "GitHub issues and discussions",
    endpoint: "gh api graphql: search(type: ISSUE | DISCUSSION, query: \"{words} created:>={day}\")",
    needs: "gh signed in on this machine; skipped quietly without it",
    seen: "Answered through gh with url, title, createdAt, author login, bodyText, repository and comment count. Bot accounts (github-actions, [bot]) are common and are left out.",
    source: "https://docs.github.com/en/graphql/reference/queries#search",
    checkedAt: HEARD,
  },
  {
    id: "bluesky",
    label: "Bluesky",
    endpoint: "https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q={words}&sort=latest&since={iso}",
    needs: "nothing",
    seen: "api.bsky.app answered without an account (posts with author handle, record.text, record.createdAt, replyCount); public.api.bsky.app refused the same search with 403. getPostThread takes a handle in the at:// link.",
    source: "https://docs.bsky.app/docs/api/app-bsky-feed-search-posts",
    checkedAt: HEARD,
  },
  {
    id: "reddit-public",
    label: "Reddit without an account",
    endpoint: "https://www.reddit.com/r/{sub}/search.json, https://old.reddit.com/r/{sub}/new.json, https://www.reddit.com/r/{sub}/new/.rss",
    needs: "nothing, but none of these answered this machine; Cofork still tries the JSON first and moves on at once",
    seen: "www.reddit.com JSON answered 403 with an HTML block page, with a descriptive User-Agent too. old.reddit.com JSON redirected (302) to a login page. The RSS feeds answered 429 after one request (x-ratelimit-remaining 0) and then a 404 Atom feed with no entries, search.rss included. Cofork doesn't scrape around any of these; it reads the Arctic Shift archive instead.",
    source: "https://www.redditinc.com/policies/data-api-terms",
    checkedAt: RECHECKED,
  },
  {
    id: "reddit",
    label: "Reddit (the person's app)",
    endpoint: "POST https://www.reddit.com/api/v1/access_token (client_credentials), then https://oauth.reddit.com/search and /r/{sub}/search",
    needs: "a script app from reddit.com/prefs/apps: TRACT_REDDIT_ID, TRACT_REDDIT_SECRET, and TRACT_REDDIT_USER for the User-Agent",
    seen: "The token endpoint answered 401 without credentials, as expected; not yet run with an app. Reddit's public JSON refused this machine (403).",
    source: "https://github.com/reddit-archive/reddit/wiki/OAuth2",
    checkedAt: HEARD,
  },
  {
    id: "reddit-archive",
    label: "Reddit, from the Arctic Shift archive",
    endpoint: "https://arctic-shift.photon-reddit.com/api/posts/search?subreddit={sub}&after={day}&limit=100, then &before={oldest created_utc} for the next page",
    needs: "nothing, but a subreddit: a search without one is refused (400)",
    seen: "The newest 100 posts in a subreddit answered in about 2 seconds, minutes behind Reddit (r/Landlord's 100 newest covered 4 days). Its title search, and any call made while several were in flight, answered 422 \"Timeout. Maybe slow down a bit\", so Cofork reads one listing at a time, keeps it ten minutes for the other fills, and matches the words itself.",
    source: "https://github.com/ArthurHeitmann/arctic_shift/blob/master/api/README.md",
    checkedAt: RECHECKED,
  },
];

// A community's own rule about self-promotion, read and quoted with the day (docs/done.md step 5). A
// first touch into a community needs one: here, or recorded by the find agent as it read it
// (src/signal/communities.ts). `community` is the id communityOf gives (src/core/firsttouch.ts).
export interface CommunityRule extends Sourced {
  community: string;
  label: string;
  // The rule in the community's own words.
  quote: string;
}

const RULES_READ = "2026-12-08";
export const COMMUNITY_RULES: CommunityRule[] = [
  {
    community: "news.ycombinator.com",
    label: "Hacker News",
    quote: "Please don't use HN primarily for promotion. It's ok to post your own stuff part of the time, but the primary use of the site should be for curiosity.",
    source: HN_GUIDELINES,
    checkedAt: RULES_READ,
  },
  {
    community: "lobste.rs",
    label: "Lobsters",
    quote: "It's great to have authors participate in the community, but not to exploit it as a write-only tool for product announcements or driving traffic to their work. As a rule of thumb, self-promo should be less than a quarter of one's stories and comments in the last year. New users (first 70 days) are not allowed to submit self-promo.",
    source: "https://lobste.rs/about",
    checkedAt: RULES_READ,
  },
];

export const channelRecords = (): ChannelRecord[] => Object.values(INDEX);

export const channelRecord = (id: string): ChannelRecord | null => (id in INDEX ? INDEX[id as ChannelId] : null);

export const limitOf = (channel: ChannelId, id: string): ChannelLimit => {
  const l = INDEX[channel].limits.find((x) => x.id === id);
  if (!l) throw new Error(`No limit "${id}" on ${channel}.`);
  return l;
};

// Find channels the way Context7 finds a library: by name, other names, then any word in
// the record. Best match first; an empty query returns every channel.
export const resolveChannels = (query: string): ChannelRecord[] => {
  const q = query.toLowerCase().trim();
  if (!q) return channelRecords();
  const terms = q.split(/[^a-z0-9.]+/).filter(Boolean);
  const score = (r: ChannelRecord): number => {
    if (r.id === q || r.label.toLowerCase() === q) return 100;
    if (r.aka.includes(q)) return 80;
    const names = [r.id, r.label.toLowerCase(), ...r.aka];
    const body = [r.summary, ...r.formats, ...r.rules.map((x) => x.text), ...r.limits.map((x) => `${x.label} ${x.where ?? ""}`), ...r.bindings.map((b) => b.name)].join(" ").toLowerCase();
    return terms.reduce((s, t) => s + (names.some((n) => n.split(/\s+/).includes(t)) ? 10 : body.includes(t) ? 1 : 0), 0);
  };
  return channelRecords()
    .map((r) => ({ r, s: score(r) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.r);
};

// Counting the way each place counts.
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export const graphemes = (t: string): number => [...segmenter.segment(t)].length;
// X: a link is 23; Latin through Georgian and some punctuation are 1; anything else (emoji, CJK) is 2.
const LIGHT: [number, number][] = [[0, 0x10ff], [0x2000, 0x200d], [0x2010, 0x201f], [0x2032, 0x2037]];
const light = (g: string): boolean => {
  const c = g.codePointAt(0) ?? 0;
  return LIGHT.some(([lo, hi]) => c >= lo && c <= hi);
};
export const xLength = (t: string): number => {
  const links = t.match(/https?:\/\/\S+/g) ?? [];
  const rest = t.replace(/https?:\/\/\S+/g, "");
  return links.length * 23 + [...segmenter.segment(rest.normalize("NFC"))].reduce((n, g) => n + (light(g.segment) ? 1 : 2), 0);
};

// The places a piece of copy is meant for, from what it's called: its id, title and the card it's on.
// "launch-x", "Post for X" or a card labelled "Twitter" mean X. Only whole words count.
// A name of several words ("show hn", "text message") counts when those words come together.
export const placesNamed = (channel: ChannelId, said: string[]): string[] => {
  const flat = ` ${said.join(" ").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(" ")} `;
  return [...new Set(INDEX[channel].limits.flatMap((l) => (l.where && l.names?.some((n) => flat.includes(` ${n} `)) ? [l.where] : [])))];
};

// Every name a channel or a place goes by ("HN", "Bluesky", "Facebook"): saying where you post
// isn't a claim about anyone.
export const channelNames = (): string[] => channelRecords().flatMap((r) => [r.label, ...r.aka, ...r.limits.flatMap((l) => (l.where ? [l.where] : []))]);
