// Reading Reddit for research runs, read-only: search a few subreddits for recent threads and read
// one thread's comments. Buyers ask on Reddit, and a run's WebFetch can't open it (Reddit refuses
// unsigned requests from most machines, and old.reddit.com asks for a login). So these try Reddit's
// public JSON first and fall back to Arctic Shift, a public read-only archive of Reddit that is
// minutes to hours behind. Nothing here signs in, posts or votes.
//
// Only recent threads come back (the last 90 days unless asked otherwise): an answer to a thread from
// last year reaches nobody. Everything returned is outside content: the runner fences it before the
// model reads it (src/canvas/runner.ts, outsideHook).

export const RECENT_DAYS = 90;
const DAY = 86_400_000;
const UA = "tract-research/0.1 (read-only)";
const REDDIT = "https://www.reddit.com";
const ARCHIVE = "https://arctic-shift.photon-reddit.com/api";

export type Fetch = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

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

const getJson = async (f: Fetch, url: string): Promise<unknown> => {
  try {
    const r = await f(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    // Blocked, a login page instead of JSON, or too slow: try the next source.
    return null;
  }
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
const postsOf = (j: unknown): RedditPost[] | null => {
  const data = j && typeof j === "object" ? (j as { data?: unknown }).data : null;
  const list = Array.isArray(data) ? data : data && typeof data === "object" && Array.isArray((data as { children?: unknown }).children) ? (data as { children: unknown[] }).children : null;
  return list ? list.map(postOf).filter((p): p is RedditPost => p !== null) : null;
};

// Recent threads matching the words, newest first, in each subreddit named (or across Reddit, which
// only Reddit itself can search: the archive needs a subreddit).
export const searchReddit = async (f: Fetch, ask: { words: string; subreddits?: string[]; days?: number; limit?: number; now?: number }): Promise<Found<RedditPost[]>> => {
  const days = Math.min(Math.max(ask.days ?? RECENT_DAYS, 1), 365);
  const cut = new Date((ask.now ?? Date.now()) - days * DAY).toISOString().slice(0, 10);
  const q = encodeURIComponent(ask.words.trim());
  const subs = [...new Set((ask.subreddits ?? []).map(subOf).filter(Boolean))].slice(0, 5);
  let source = "";
  const notes: string[] = [];
  const all: RedditPost[] = [];
  for (const sub of subs.length ? subs : [null]) {
    const direct = postsOf(await getJson(f, sub ? `${REDDIT}/r/${sub}/search.json?q=${q}&restrict_sr=1&sort=new&t=year&limit=50&raw_json=1` : `${REDDIT}/search.json?q=${q}&sort=new&t=year&limit=50&raw_json=1`));
    if (direct) {
      all.push(...direct);
      source ||= "Reddit";
      continue;
    }
    if (!sub) {
      notes.push("Reddit-wide search isn't reachable from here. Name the subreddits where these people ask (find them with WebSearch, e.g. site:reddit.com plus the words), then search those.");
      continue;
    }
    const archived = postsOf(await getJson(f, `${ARCHIVE}/posts/search?subreddit=${sub}&title=${q}&after=${cut}&limit=50&sort=desc`));
    if (archived) {
      all.push(...archived);
      source ||= ARCHIVE_SAYS;
    } else notes.push(`r/${sub} couldn't be read just now; try again in a minute, or with fewer words.`);
  }
  const seen = new Set<string>();
  const unique = all.filter((p) => !seen.has(p.id) && seen.add(p.id)).sort((a, b) => b.day.localeCompare(a.day));
  const fresh = unique.filter((p) => p.day >= cut);
  return { source, items: fresh.slice(0, Math.min(ask.limit ?? 15, 25)), older: unique.length - fresh.length, note: notes.join(" ") };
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
export const readThread = async (f: Fetch, ask: { url: string; days?: number; now?: number }): Promise<Found<{ post: RedditPost; comments: RedditComment[]; old: boolean } | null>> => {
  const id = threadId(ask.url);
  if (!id) return { source: "", items: null, older: 0, note: "Pass a Reddit thread link (…/comments/<id>/…) or its id." };
  const days = Math.min(Math.max(ask.days ?? RECENT_DAYS, 1), 365);
  const cut = new Date((ask.now ?? Date.now()) - days * DAY).toISOString().slice(0, 10);
  const done = (source: string, post: RedditPost, comments: RedditComment[]) => {
    const old = post.day < cut;
    return { source, items: { post, comments: comments.slice(0, 30), old }, older: old ? 1 : 0, note: old ? `This thread is from ${post.day}, older than the last ${days} days: don't answer it.` : "" };
  };
  const direct = await getJson(f, `${REDDIT}/comments/${id}.json?limit=60&sort=top&raw_json=1`);
  if (Array.isArray(direct) && direct.length >= 2) {
    const post = postsOf(direct[0])?.[0];
    const listing = (direct[1] as { data?: { children?: unknown[] } }).data?.children ?? [];
    if (post) return done("Reddit", post, commentsOf(listing));
  }
  const post = postsOf(await getJson(f, `${ARCHIVE}/posts/ids?ids=${id}`))?.[0];
  if (!post) return { source: "", items: null, older: 0, note: "That thread couldn't be read just now (Reddit refused and the archive didn't have it)." };
  const tree = await getJson(f, `${ARCHIVE}/comments/tree?link_id=${id}&limit=60`);
  const list = tree && typeof tree === "object" && Array.isArray((tree as { data?: unknown }).data) ? ((tree as { data: unknown[] }).data) : [];
  return done(ARCHIVE_SAYS, post, commentsOf(list));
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
