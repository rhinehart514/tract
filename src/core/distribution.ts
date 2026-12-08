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

// How a person delivers it by hand. Tract builds the link; the person sends.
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
// LinkedIn, Reddit and short video, checked 2026-12-08 (docs/explorations/go-wide.md, item 6).
const WIDE_CHECKED = "2026-12-08";
const LINKEDIN_HELP = "https://www.linkedin.com/help/linkedin/answer/86780";
// Reddit publishes no help page with its post limits; these are the limits its composer enforces, as
// counted by a third party and matched by every other count found that day.
const REDDIT_LIMITS = "https://typecount.com/blog/reddit-post-character-limit";
const SHORTS_HELP = "https://support.google.com/youtube/answer/15424877";

export const INDEX: Record<ChannelId, ChannelRecord> = {
  email: {
    id: "email",
    version: 1,
    label: "Email",
    summary: "One person, one email from your own inbox. Tract opens Gmail with it filled in; you send it.",
    aka: ["gmail", "cold email", "outreach", "inbox", "follow-up", "intro"],
    formats: ["plain text", "one to one"],
    limits: [
      {
        id: "subject_len",
        label: "Subject fits a phone",
        measures: "subject",
        max: 37,
        unit: "chars",
        basis: "convention",
        hard: true,
        // Buzzstream's table (updated June 1, 2026): the Gmail app shows 37 on iPhone and Android.
        hint: "Gmail on a phone cuts subjects past 37 characters.",
        source: "https://www.buzzstream.com/blog/email-subject-line-length/",
        checkedAt: "2026-12-07",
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
    version: 3,
    label: "Post",
    summary: "A public post or reply: X, Bluesky, Hacker News, LinkedIn or Reddit, or a short video's script. Short ones open ready to post.",
    aka: ["x", "twitter", "tweet", "bluesky", "bsky", "skeet", "hacker news", "hn", "linkedin", "reddit", "reply", "thread", "social", "video", "shorts", "reel", "tiktok", "script"],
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
        id: "linkedin_len",
        label: "Fits LinkedIn",
        measures: "body",
        max: 3000,
        unit: "chars",
        basis: "platform",
        hard: false,
        where: "LinkedIn",
        names: ["linkedin", "li"],
        hint: "LinkedIn takes up to 3,000 characters in a post.",
        source: LINKEDIN_HELP,
        checkedAt: WIDE_CHECKED,
      },
      {
        id: "linkedin_more",
        label: "Before “see more”",
        measures: "body",
        max: 210,
        unit: "chars",
        basis: "convention",
        hard: false,
        where: "LinkedIn, before see more",
        hint: "The feed folds a post behind “see more” after about 210 characters (about 140 on a phone): the opening carries it.",
        source: "https://medium.com/@artyom.shimanski/the-linkedin-see-more-cutoff-why-210-characters-decide-your-posts-fate-bc05bf211e0f",
        checkedAt: WIDE_CHECKED,
      },
      {
        id: "reddit_title",
        label: "Reddit title",
        measures: "title",
        max: 300,
        unit: "chars",
        basis: "platform",
        hard: false,
        where: "Reddit",
        names: ["reddit", "subreddit"],
        hint: "Reddit stops a title at 300 characters, and it can't be edited after posting. A subreddit can ask for less.",
        source: REDDIT_LIMITS,
        checkedAt: WIDE_CHECKED,
      },
      {
        id: "reddit_len",
        label: "Fits Reddit",
        measures: "body",
        max: 40000,
        unit: "chars",
        basis: "platform",
        hard: false,
        where: "Reddit",
        hint: "A text post takes up to 40,000 characters, markdown included.",
        source: REDDIT_LIMITS,
        checkedAt: WIDE_CHECKED,
      },
      {
        id: "script_words",
        label: "A minute spoken",
        measures: "title+body",
        max: 150,
        unit: "words",
        basis: "convention",
        hard: false,
        where: "Short video",
        names: ["video", "short", "shorts", "reel", "tiktok", "script"],
        hint: "Spoken at about 150 words a minute, this fits a minute. Shorts take up to three; the first seconds decide whether anyone stays.",
        source: SHORTS_HELP,
        checkedAt: WIDE_CHECKED,
      },
    ],
    delivery: [
      { label: "Open the thread to reply", link: null },
      { label: "Open X", link: "https://x.com/intent/post?text={text}", fitsLimit: "post_len", source: "https://docs.x.com/x-for-websites/post-button/guides/web-intent", checkedAt: CHECKED },
      { label: "Open Bluesky", link: "https://bsky.app/intent/compose?text={text}", fitsLimit: "bluesky_len", source: "https://docs.bsky.app/docs/advanced-guides/intent-links", checkedAt: CHECKED },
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
      // Only the ai-answer frame cuts by this one; a page's own checks don't read it (channels.ts).
      // Portent's 2020 measure of what Google shows: desktop peaks at 156 and falls off after 165.
      {
        id: "snippet_len",
        label: "Fits a snippet",
        measures: "body",
        max: 160,
        unit: "chars",
        basis: "convention",
        hard: false,
        where: "Search snippet",
        hint: "Search shows 150 to 160 characters of a description on a laptop, then cuts it.",
        source: "https://www.portent.com/blog/seo/how-often-google-ignores-our-meta-descriptions.htm",
        checkedAt: "2026-12-08",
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
      // Only the onboarding frame cuts by this one; a hero's own checks don't read it (channels.ts).
      {
        id: "checklist_items",
        label: "Checklist",
        measures: "bullets",
        max: 5,
        unit: "items",
        basis: "convention",
        hard: false,
        where: "Onboarding",
        hint: "People finish about five items of a checklist; past that, cut.",
        source: "https://chameleon.io/patterns/checklists",
        checkedAt: "2026-12-08",
      },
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

// Where Tract reads people from, for find runs and list fills (src/signal/sources.ts, reddit.ts).
// Read-only: Tract's own code calls these, never the agent's web fetch, and none of them can post.
// Each says what was seen when it was last checked live, so a source that stops answering is found.
export interface ListeningSource extends Sourced {
  id: "hn" | "github" | "bluesky" | "reddit" | "reddit-archive";
  label: string;
  // What's called, as a template.
  endpoint: string;
  // What it needs from the person: nothing, their `gh` sign-in, or an app they make.
  needs: string;
  // What the live check saw.
  seen: string;
}

const HEARD = "2026-12-07";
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
    endpoint: "https://arctic-shift.photon-reddit.com/api/posts/search?subreddit={sub}&title={words}&after={day}",
    needs: "nothing, but a subreddit: a search without one is refused (400)",
    seen: "Answered with posts from the last day; its title search times out under load, so Tract retries and falls back to PullPush.",
    source: "https://github.com/ArthurHeitmann/arctic_shift/blob/master/api/README.md",
    checkedAt: HEARD,
  },
];

export const channelRecords = (): ChannelRecord[] => Object.values(INDEX);

export const channelRecord = (id: string): ChannelRecord | null => (id in INDEX ? INDEX[id as ChannelId] : null);

export const limitOf = (channel: ChannelId, id: string): ChannelLimit => {
  const l = INDEX[channel].limits.find((x) => x.id === id);
  if (!l) throw new Error(`No limit "${id}" on ${channel}.`);
  return l;
};

// A limit's label as it reads for one count: a "Fits X" limit the words are over says "Doesn't fit X", and
// says only the count, since the label already names the place ("Doesn't fit X: 304/280").
export const limitLabel = (l: Pick<ChannelLimit, "label" | "max">, n: number): string => (n > l.max ? l.label.replace(/^Fits\b/, "Doesn't fit").replace(/\bfits\b/, "doesn't fit") : l.label);
export const limitSays = (l: Pick<ChannelLimit, "label" | "unit" | "max">, n: number): string => {
  const unit = /\bfits\b/i.test(l.label) || l.unit === "items" ? "" : ` ${l.unit === "graphemes" ? "chars" : l.unit}`;
  return `${limitLabel(l, n)}: ${n}/${l.max}${unit}`;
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
export const placesNamed = (channel: ChannelId, said: string[]): string[] => {
  const words = new Set(said.join(" ").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  return INDEX[channel].limits.flatMap((l) => (l.where && l.names?.some((n) => words.has(n)) ? [l.where] : []));
};

// ------------------------------------------------------------------ frames
// The real places copy is read in (docs/explorations/visual-canvas.md): a copy card is drawn inside one,
// cut where the place cuts it. Each cut names a limit above, so every number keeps its source and date.
// `onboarding` (the product's own first screen) and `ai-answer` (what an assistant says when asked about the
// product) are the product seam (docs/adr/0023): copy read inside the product, and copy read about it.
export const FRAMES = ["hero-desktop", "hero-mobile", "email-inbox", "email-open", "x-post", "bluesky-post", "linkedin-post", "reddit-post", "video-script", "listing", "search-result", "link-card", "onboarding", "ai-answer"] as const;
export type FrameId = (typeof FRAMES)[number];
export type FrameField = "title" | "subject" | "body" | "bullets" | "title+body";

export interface FrameSpec extends Partial<Sourced> {
  id: FrameId;
  channel: ChannelId;
  // How a person names it: "Homepage, laptop", "Gmail on a phone".
  label: string;
  fields: FrameField[];
  // Which indexed limit cuts which field.
  cuts: { field: FrameField; limit: string }[];
  // Judged by what shows without scrolling.
  fold: boolean;
  // The screen it's read on, in CSS px: the frame is laid out at this size and scaled onto the board, so
  // the fold and every cut fall where the real screen puts them. `source` and `checkedAt` cite it. Absent
  // where no page gives a number (a directory row, a search result, a link card): those draw at their
  // own cut widths below instead.
  viewport?: [number, number];
  // How much of the preheader an inbox row shows after the subject, in characters.
  preheader?: { chars: number } & Sourced;
  // The share of viewing time spent above the fold: why the fold line is drawn.
  aboveFold?: { share: number } & Sourced;
  // Where a search result cuts its title (and its line under it) on a laptop, in px.
  cutWidth?: { title: number; body: number } & Sourced;
  // A link card's picture, width over height.
  image?: { ratio: number } & Sourced;
}

// The screens frames are read on: the most common desktop and a common phone, by StatCounter's share.
// A homepage frame draws at the whole screen; the browser's own bars are not taken off, so the fold is
// drawn where the screen ends.
const FRAMES_CHECKED = "2026-12-07";
const LAPTOP = { viewport: [1920, 1080] as [number, number], source: "https://gs.statcounter.com/screen-resolution-stats/desktop/worldwide", checkedAt: FRAMES_CHECKED };
const PHONE = { viewport: [390, 844] as [number, number], source: "https://gs.statcounter.com/screen-resolution-stats/mobile/worldwide", checkedAt: FRAMES_CHECKED };
const ABOVE_FOLD = { aboveFold: { share: 0.57, source: "https://www.nngroup.com/articles/scrolling-and-attention/", checkedAt: FRAMES_CHECKED } };
// Gmail's app on an iPhone shows 39 characters of preheader (Apple Mail shows 99): the smaller one cuts.
const PREHEADER = { preheader: { chars: 39, source: "https://www.emailtooltester.com/en/blog/email-subject-lines-character-limit/", checkedAt: FRAMES_CHECKED } };

export const FRAME_SPECS: Record<FrameId, FrameSpec> = {
  "hero-desktop": { id: "hero-desktop", channel: "hero", label: "Homepage, laptop", fields: ["title", "body", "bullets"], cuts: [{ field: "title", limit: "headline_words" }, { field: "bullets", limit: "props" }, { field: "title+body", limit: "hero_words" }], fold: true, ...LAPTOP, ...ABOVE_FOLD },
  "hero-mobile": { id: "hero-mobile", channel: "hero", label: "Homepage, phone", fields: ["title", "body", "bullets"], cuts: [{ field: "title", limit: "headline_words" }, { field: "bullets", limit: "props" }, { field: "title+body", limit: "hero_words" }], fold: true, ...PHONE, ...ABOVE_FOLD },
  "email-inbox": { id: "email-inbox", channel: "email", label: "Inbox on a phone", fields: ["subject", "body"], cuts: [{ field: "subject", limit: "subject_len" }], fold: false, ...PHONE, ...PREHEADER },
  "email-open": { id: "email-open", channel: "email", label: "Email, opened", fields: ["subject", "body"], cuts: [{ field: "subject", limit: "subject_len" }, { field: "body", limit: "body_len" }], fold: false, ...PHONE },
  // A post with a link shows X's large-image card under it. X's card docs give its image as 2:1 (the page
  // answered 402 to an automated read on 2026-12-08; the ratio is from its published text).
  "x-post": { id: "x-post", channel: "post", label: "Post on X", fields: ["body"], cuts: [{ field: "body", limit: "post_len" }], fold: false, ...PHONE, image: { ratio: 2, source: "https://developer.x.com/en/docs/x-for-websites/cards/overview/summary-card-with-large-image", checkedAt: "2026-12-08" } },
  "bluesky-post": { id: "bluesky-post", channel: "post", label: "Post on Bluesky", fields: ["body"], cuts: [{ field: "body", limit: "bluesky_len" }], fold: false, ...PHONE },
  // LinkedIn's feed folds a post behind "see more" (linkedin_more): drawn where it falls, never a cut, since
  // a good post runs past it. The whole post is cut at 3,000.
  "linkedin-post": { id: "linkedin-post", channel: "post", label: "Post on LinkedIn", fields: ["body"], cuts: [{ field: "body", limit: "linkedin_len" }], fold: false, ...PHONE },
  // A text post in a subreddit: its title (the only part most people read in the list) and its words.
  "reddit-post": { id: "reddit-post", channel: "post", label: "Post on Reddit", fields: ["title", "body"], cuts: [{ field: "title", limit: "reddit_title" }, { field: "body", limit: "reddit_len" }], fold: false, ...PHONE },
  // A short video's script, drawn as a phone screen: the hook (the title), three beats (the bullets) and the
  // ask (the last line). Cut at about a minute spoken.
  "video-script": { id: "video-script", channel: "post", label: "Short video script", fields: ["title", "bullets", "body"], cuts: [{ field: "title+body", limit: "script_words" }], fold: false, ...PHONE },
  listing: { id: "listing", channel: "listing", label: "Directory listing", fields: ["title", "body"], cuts: [{ field: "body", limit: "listing_len" }], fold: false },
  "search-result": { id: "search-result", channel: "page", label: "Search result", fields: ["title", "body"], cuts: [{ field: "title", limit: "title_len" }], fold: false, cutWidth: { title: 600, body: 920, source: "https://martech.zone/serp-snippet-preview/", checkedAt: FRAMES_CHECKED } },
  "link-card": { id: "link-card", channel: "page", label: "Shared link", fields: ["title", "body"], cuts: [{ field: "title", limit: "title_len" }], fold: false, image: { ratio: 1.91, source: "https://developers.facebook.com/docs/sharing/webmasters/images/", checkedAt: FRAMES_CHECKED } },
  // The product's first screen after sign-up, as an app screen: a headline, one line, the first action and a
  // checklist (the bullets). Cut only where a source gives a number: the checklist at Chameleon's ~5 items.
  // No source gives a number for an onboarding headline's words (NN/g's onboarding articles give none,
  // checked 2026-12-08), so the headline isn't cut; the fold still shows what a laptop hides.
  onboarding: { id: "onboarding", channel: "hero", label: "First screen after sign-up", fields: ["title", "body", "bullets"], cuts: [{ field: "bullets", limit: "checklist_items" }], fold: true, ...LAPTOP, ...ABOVE_FOLD },
  // What an assistant (ChatGPT, Claude, Perplexity) says when asked for a tool like this one: the question, an
  // answer, and the product's words as the cited snippet with its source. No assistant publishes how much of
  // a cited page it quotes, and llmstxt.org asks only for "a short summary" with no number (checked
  // 2026-12-08). The one published number for a page's description read out of context is the search
  // snippet's, so the snippet is cut there, labelled as search's number, not an assistant's.
  "ai-answer": { id: "ai-answer", channel: "page", label: "An assistant's answer", fields: ["title", "body"], cuts: [{ field: "body", limit: "snippet_len" }], fold: false },
};

// The frame a piece of copy is drawn in when nobody chose one.
export const DEFAULT_FRAME: Record<ChannelId, FrameId> = { hero: "hero-desktop", email: "email-inbox", post: "x-post", page: "search-result", listing: "listing", note: "link-card" };
