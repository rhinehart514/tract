// Reading Reddit for research runs, read-only: search a few subreddits for recent threads and read
// one thread's comments. Buyers ask on Reddit, and a run's WebFetch can't open it (Reddit refuses
// unsigned requests from most machines, and old.reddit.com asks for a login). When the person set
// up a Reddit app (TRACT_REDDIT_ID and TRACT_REDDIT_SECRET), these sign in as that app, read-only
// (OAuth client credentials, no user), and search all of Reddit live. Without it they try Reddit's
// public JSON first, then Arctic Shift (a public read-only archive of Reddit, minutes to hours
// behind, whose searches time out often, so each is tried a few times), then PullPush (an older
// archive that answers steadily but can be weeks behind). Nothing here signs in, posts or votes.
//
// Only recent threads come back (the last 60 days unless asked otherwise): an answer to a thread from
// last year reaches nobody. Everything returned is outside content: the runner fences it before the
// model reads it (src/canvas/runner.ts, outsideHook).

import { FRESH_DAYS } from "../core/lists.ts";

export const RECENT_DAYS = FRESH_DAYS;
const DAY = 86_400_000;
const UA = "tract-research/0.1 (read-only)";
// Reddit asks API clients for "<platform>:<app id>:<version> (by /u/<name>)".
const appUa = (c: RedditApp): string => `node:tract-research:0.2 (read-only${c.user ? `; by /u/${c.user}` : ""})`;
const REDDIT = "https://www.reddit.com";
const OAUTH = "https://oauth.reddit.com";
const ARCHIVE = "https://arctic-shift.photon-reddit.com/api";
const PULLPUSH = "https://api.pullpush.io/reddit";

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status?: number; json(): Promise<unknown> }>;

// A Reddit app the person made (reddit.com/prefs/apps, type "script"): read-only, no user signs in.
export interface RedditApp {
  id: string;
  secret: string;
  // Their Reddit name, for the User-Agent Reddit asks for. Optional.
  user?: string;
}
export const REDDIT_SETUP = "To read Reddit live, make a free app at https://www.reddit.com/prefs/apps (type \"script\"), then set TRACT_REDDIT_ID and TRACT_REDDIT_SECRET (and TRACT_REDDIT_USER, your Reddit name) and restart Tract.";
export const redditAppFromEnv = (env: Record<string, string | undefined> = process.env): RedditApp | null => {
  const id = env.TRACT_REDDIT_ID?.trim();
  const secret = env.TRACT_REDDIT_SECRET?.trim();
  const user = env.TRACT_REDDIT_USER?.trim();
  return id && secret ? { id, secret, ...(user ? { user } : {}) } : null;
};

// An app-only token, kept until a minute before it runs out. null when Reddit refused the app.
const tokens = new Map<string, { token: string; until: number }>();
export const redditToken = async (f: Fetch, app: RedditApp, now = Date.now()): Promise<string | null> => {
  const had = tokens.get(app.id);
  if (had && had.until > now) return had.token;
  try {
    const r = await f(`${REDDIT}/api/v1/access_token`, {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`${app.id}:${app.secret}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded", "user-agent": appUa(app) },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof j.access_token !== "string") return null;
    tokens.set(app.id, { token: j.access_token, until: now + (typeof j.expires_in === "number" ? j.expires_in : 3600) * 1000 - 60_000 });
    return j.access_token;
  } catch {
    return null;
  }
};
export const forgetRedditTokens = (): void => tokens.clear();

// JSON from Reddit's API as the app, or null.
const oauthJson = async (f: Fetch, app: RedditApp, path: string): Promise<unknown> => {
  const token = await redditToken(f, app);
  if (!token) return null;
  try {
    const r = await f(`${OAUTH}${path}`, { headers: { authorization: `Bearer ${token}`, "user-agent": appUa(app), accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
};

export interface RedditPost {
  id: string;
  subreddit: string;
  title: string;
  author: string;
  url: string;
  day: string;
  score: number;
  comments: number;
  text: string;
}
export interface RedditComment {
  author: string;
  day: string;
  score: number;
  text: string;
  depth: number;
}
export interface Found<T> {
  // Where it came from, in words: Reddit itself, or the archive.
  source: string;
  items: T;
  // Threads left out for being older than the cut.
  older: number;
  note: string;
}

const ARCHIVE_SAYS = "Arctic Shift, a public archive of Reddit that can be a few hours behind";
const PULLPUSH_SAYS = "PullPush, a public archive of Reddit that can be weeks behind";

// How long to wait between tries of a busy archive (none in tests), and the person's Reddit app, if any.
export interface Pace {
  wait?: (ms: number) => Promise<void>;
  app?: RedditApp | null;
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// JSON from a URL, or null: blocked, a login page instead of JSON, too slow, or an archive's
// { data: null, error } when it's busy. Tried `tries` times, a little apart.
const getJson = async (f: Fetch, url: string, tries = 1, pace: Pace = {}): Promise<unknown> => {
  for (let i = 0; i < tries; i++) {
    if (i) await (pace.wait ?? sleep)(1200 * i);
    try {
      const r = await f(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (!r.ok) continue;
      const j = await r.json();
      if (j && typeof j === "object" && "data" in j && (j as { data: unknown }).data === null) continue;
      return j;
    } catch {
      // Try again, then the next source.
    }
  }
  return null;
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const dayOf = (utc: number): string => new Date(utc * 1000).toISOString().slice(0, 10);
const clip = (s: string, n: number): string => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).replace(/\s+\S*$/, "")}…`;
};
// A subreddit as Reddit spells it in a path: "r/pestcontrol", "/r/pestcontrol/" and "pestcontrol" are one.
export const subOf = (s: string): string => s.trim().replace(/^\/?r\//i, "").replace(/\/+$/, "").replace(/[^A-Za-z0-9_]/g, "");
// A thread's id from its link (".../comments/1ye2kqh/...") or as given.
export const threadId = (s: string): string | null => /\/comments\/([a-z0-9]+)/i.exec(s)?.[1] ?? (/^(?:t3_)?([a-z0-9]{4,10})$/i.exec(s.trim())?.[1] ?? null);

const postOf = (raw: unknown): RedditPost | null => {
  const d = (raw && typeof raw === "object" && "data" in raw && (raw as { kind?: unknown }).kind ? (raw as { data: unknown }).data : raw) as Record<string, unknown> | null;
  if (!d || typeof d !== "object" || !str(d.id) || !num(d.created_utc)) return null;
  const permalink = str(d.permalink) || `/r/${str(d.subreddit)}/comments/${str(d.id)}/`;
  return {
    id: str(d.id),
    subreddit: str(d.subreddit),
    title: clip(str(d.title), 200),
    author: str(d.author),
    url: `${REDDIT}${permalink.startsWith("/") ? "" : "/"}${permalink}`,
    day: dayOf(num(d.created_utc)),
    score: num(d.score),
    comments: num(d.num_comments),
    text: clip(str(d.selftext), 600),
  };
};
// Posts from a Reddit listing ({ data: { children } }) or the archive's ({ data: [...] }).
export const postsOf = (j: unknown): RedditPost[] | null => {
  const data = j && typeof j === "object" ? (j as { data?: unknown }).data : null;
  const list = Array.isArray(data) ? data : data && typeof data === "object" && Array.isArray((data as { children?: unknown }).children) ? (data as { children: unknown[] }).children : null;
  return list ? list.map(postOf).filter((p): p is RedditPost => p !== null) : null;
};

// The words that matter in a search, for matching a title or post by hand.
const LITTLE = new Set("the a an and or of to in on at for with my our your how do does is are can what why where when get got".split(" "));
const keyWords = (words: string): string[] => words.toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !LITTLE.has(w));
const says = (p: RedditPost, want: string[]): boolean => {
  const t = `${p.title} ${p.text}`.toLowerCase();
  return want.every((w) => t.includes(w.replace(/s$/, "")));
};

// One subreddit's matching threads since the cut, from the first source that answers.
const searchSub = async (f: Fetch, sub: string, q: string, words: string, cut: string, pace: Pace): Promise<{ posts: RedditPost[]; source: string } | null> => {
  if (pace.app) {
    const signed = postsOf(await oauthJson(f, pace.app, `/r/${sub}/search?q=${q}&restrict_sr=1&sort=new&t=year&limit=50&raw_json=1`));
    if (signed) return { posts: signed, source: "Reddit" };
  }
  const direct = postsOf(await getJson(f, `${REDDIT}/r/${sub}/search.json?q=${q}&restrict_sr=1&sort=new&t=year&limit=50&raw_json=1`));
  if (direct) return { posts: direct, source: "Reddit" };
  const titled = postsOf(await getJson(f, `${ARCHIVE}/posts/search?subreddit=${sub}&title=${q}&after=${cut}&limit=25`, 3, pace));
  if (titled?.length) return { posts: titled, source: ARCHIVE_SAYS };
  // The archive's newest posts in the subreddit, matched here: its title search is the part that times out.
  const want = keyWords(words);
  const recent = postsOf(await getJson(f, `${ARCHIVE}/posts/search?subreddit=${sub}&after=${cut}&limit=100&sort=desc`, 2, pace));
  const matched = recent?.filter((p) => says(p, want)) ?? [];
  if (matched.length) return { posts: matched, source: ARCHIVE_SAYS };
  const older = postsOf(await getJson(f, `${PULLPUSH}/search/submission/?q=${q}&subreddit=${sub}&after=${Math.floor(Date.parse(`${cut}T00:00:00Z`) / 1000)}&size=25&sort=desc&sort_type=created_utc`, 2, pace));
  if (older?.length) return { posts: older, source: PULLPUSH_SAYS };
  return titled || recent || older ? { posts: [], source: ARCHIVE_SAYS } : null;
};

// Recent threads matching the words, newest first, in each subreddit named (or across Reddit, which
// only Reddit itself can search: the archives need a subreddit).
export const searchReddit = async (f: Fetch, ask: { words: string; subreddits?: string[]; days?: number; limit?: number; now?: number }, pace: Pace = {}): Promise<Found<RedditPost[]>> => {
  const days = Math.min(Math.max(ask.days ?? RECENT_DAYS, 1), 365);
  const cut = new Date((ask.now ?? Date.now()) - days * DAY).toISOString().slice(0, 10);
  const q = encodeURIComponent(ask.words.trim());
  const subs = [...new Set((ask.subreddits ?? []).map(subOf).filter(Boolean))].slice(0, 5);
  const sources = new Set<string>();
  const notes: string[] = [];
  const all: RedditPost[] = [];
  if (!subs.length) {
    const signed = pace.app ? postsOf(await oauthJson(f, pace.app, `/search?q=${q}&sort=new&t=year&limit=50&raw_json=1`)) : null;
    const direct = signed ?? postsOf(await getJson(f, `${REDDIT}/search.json?q=${q}&sort=new&t=year&limit=50&raw_json=1`));
    if (direct) {
      all.push(...direct);
      sources.add("Reddit");
    } else notes.push(`Reddit-wide search isn't reachable from here. Name the subreddits where these people ask (find them with WebSearch, e.g. site:reddit.com plus the words), then search those.${pace.app ? " Reddit refused the app's sign-in: check TRACT_REDDIT_ID and TRACT_REDDIT_SECRET." : ` ${REDDIT_SETUP}`}`);
  }
  for (const sub of subs) {
    const got = await searchSub(f, sub, q, ask.words, cut, pace);
    if (!got) {
      notes.push(`r/${sub} couldn't be read just now; try again in a minute, or with fewer words.`);
      continue;
    }
    all.push(...got.posts);
    if (got.posts.length) sources.add(got.source);
  }
  const seen = new Set<string>();
  const unique = all.filter((p) => !seen.has(p.id) && seen.add(p.id)).sort((a, b) => b.day.localeCompare(a.day));
  const fresh = unique.filter((p) => p.day >= cut);
  return { source: [...sources].join("; ") || "Reddit", items: fresh.slice(0, Math.min(ask.limit ?? 15, 25)), older: unique.length - fresh.length, note: notes.join(" ") };
};

// Comments in a thread, flattened to two levels, without the moderator bot or deleted ones.
const commentsOf = (list: unknown[], depth = 0, out: RedditComment[] = []): RedditComment[] => {
  for (const raw of list) {
    const d = (raw && typeof raw === "object" && "data" in raw ? (raw as { data: unknown }).data : raw) as Record<string, unknown> | null;
    if (!d || typeof d !== "object") continue;
    const body = str(d.body);
    const author = str(d.author);
    if (body && author !== "AutoModerator" && body !== "[deleted]" && body !== "[removed]") out.push({ author, day: num(d.created_utc) ? dayOf(num(d.created_utc)) : "", score: num(d.score), text: clip(body, 500), depth });
    const replies = d.replies && typeof d.replies === "object" ? (d.replies as { data?: { children?: unknown[] } }).data?.children : Array.isArray(d.children) ? (d.children as unknown[]) : null;
    if (replies && depth < 2) commentsOf(replies, depth + 1, out);
  }
  return out;
};

// One thread: the post and its comments. A thread older than the cut comes back marked as old.
export const readThread = async (f: Fetch, ask: { url: string; days?: number; now?: number }, pace: Pace = {}): Promise<Found<{ post: RedditPost; comments: RedditComment[]; old: boolean } | null>> => {
  const id = threadId(ask.url);
  if (!id) return { source: "", items: null, older: 0, note: "Pass a Reddit thread link (…/comments/<id>/…) or its id." };
  const days = Math.min(Math.max(ask.days ?? RECENT_DAYS, 1), 365);
  const cut = new Date((ask.now ?? Date.now()) - days * DAY).toISOString().slice(0, 10);
  const done = (source: string, post: RedditPost, comments: RedditComment[]) => {
    const old = post.day < cut;
    return { source, items: { post, comments: comments.slice(0, 30), old }, older: old ? 1 : 0, note: old ? `This thread is from ${post.day}, older than the last ${days} days: don't answer it.` : "" };
  };
  const signed = pace.app ? await oauthJson(f, pace.app, `/comments/${id}?limit=60&sort=top&raw_json=1`) : null;
  const direct = Array.isArray(signed) ? signed : await getJson(f, `${REDDIT}/comments/${id}.json?limit=60&sort=top&raw_json=1`);
  if (Array.isArray(direct) && direct.length >= 2) {
    const post = postsOf(direct[0])?.[0];
    const listing = (direct[1] as { data?: { children?: unknown[] } }).data?.children ?? [];
    if (post) return done("Reddit", post, commentsOf(listing));
  }
  const listOf = (j: unknown): unknown[] => (j && typeof j === "object" && Array.isArray((j as { data?: unknown }).data) ? (j as { data: unknown[] }).data : []);
  const post = postsOf(await getJson(f, `${ARCHIVE}/posts/ids?ids=${id}`, 3, pace))?.[0];
  if (post) return done(ARCHIVE_SAYS, post, commentsOf(listOf(await getJson(f, `${ARCHIVE}/comments/tree?link_id=${id}&limit=60`, 3, pace))));
  const older = postsOf(await getJson(f, `${PULLPUSH}/search/submission/?ids=${id}`, 2, pace))?.[0];
  if (older) return done(PULLPUSH_SAYS, older, commentsOf(listOf(await getJson(f, `${PULLPUSH}/search/comment/?link_id=${id}&size=60`, 2, pace))));
  return { source: "", items: null, older: 0, note: "That thread couldn't be read just now (Reddit refused and neither archive had it). Try again in a minute."};
};

// What the agent reads: plain lines, newest first, each with the thread's reddit.com link.
export const searchWords = (r: Found<RedditPost[]>, ask: { words: string; subreddits?: string[]; days?: number }): string => {
  const where = ask.subreddits?.length ? ask.subreddits.map((s) => `r/${subOf(s)}`).join(", ") : "Reddit";
  const days = ask.days ?? RECENT_DAYS;
  const head = r.items.length ? `${r.items.length} thread${r.items.length === 1 ? "" : "s"} in ${where} from the last ${days} days matching “${ask.words}”, newest first (from ${r.source}).` : `No threads in ${where} from the last ${days} days match “${ask.words}”.`;
  const lines = r.items.map((p) => `- ${p.day} · r/${p.subreddit} · “${p.title}” by u/${p.author} · ${p.comments} comment${p.comments === 1 ? "" : "s"} · ${p.url}${p.text ? `\n  ${p.text}` : ""}`);
  const tail = [r.older ? `${r.older} older thread${r.older === 1 ? " was" : "s were"} left out.` : "", r.note].filter(Boolean);
  return [head, ...lines, ...tail].join("\n");
};

export const threadWords = (r: Found<{ post: RedditPost; comments: RedditComment[]; old: boolean } | null>): string => {
  if (!r.items) return r.note;
  const { post: p, comments } = r.items;
  return [
    `${p.day} · r/${p.subreddit} · “${p.title}” by u/${p.author} · ${p.url} (from ${r.source})`,
    ...(r.note ? [r.note] : []),
    p.text || "(no text, only a title)",
    comments.length ? `${comments.length} comment${comments.length === 1 ? "" : "s"}:` : "No comments yet.",
    ...comments.map((c) => `${"  ".repeat(c.depth)}- u/${c.author}${c.day ? ` (${c.day})` : ""}: ${c.text}`),
  ].join("\n");
};
