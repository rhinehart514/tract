// Where the people are, read by Tract itself: Hacker News (Algolia's public API), GitHub issues and
// discussions (through the person's own `gh`), Bluesky (its public AppView) and Reddit (reddit.ts).
// A find run's WebFetch can't open most of these (Reddit refuses it, Indie Hackers answers 403,
// Bluesky pages are scripts), so the run asks Tract instead, and gets fresh posts with a link, a
// day, an author and their words. Read-only: nothing here signs in as the person, posts, votes or
// replies. Every source is listed with the day it was checked in src/core/distribution.ts (LISTENING).
//
// What comes back is outside content: the runner fences it before the model reads it
// (src/canvas/runner.ts, outsideHook), and only words already public are kept, as finds, on this
// machine.

import { execFile } from "node:child_process";
import { clip } from "../core/text.ts";
import { readThread, RECENT_DAYS, recentPosts, REDDIT_SETUP, searchReddit, subOf, threadWords, WIDE_DAYS, type Fetch, type Pace, type RedditApp } from "./reddit.ts";

export const SOURCES = ["hn", "github", "bluesky", "reddit"] as const;
export type Source = (typeof SOURCES)[number];
export const SOURCE_NAMES: Record<Source, string> = { hn: "Hacker News", github: "GitHub", bluesky: "Bluesky", reddit: "Reddit" };

const DAY = 86_400_000;
const UA = "tract-research/0.2 (read-only)";
const HN = "https://hn.algolia.com/api/v1";
// api.bsky.app answers searches without an account; public.api.bsky.app refuses them (403, checked 2026-12-07).
const BSKY = ["https://api.bsky.app/xrpc", "https://public.api.bsky.app/xrpc"];

// One post someone wrote: a story, a comment, an issue, a discussion or a skeet.
export interface Post {
  source: Source;
  // Where in the source: "Hacker News", "owner/repo", "r/sub", "Bluesky".
  place: string;
  kind: "post" | "comment" | "issue" | "discussion";
  url: string;
  day: string;
  author: string;
  // The thread's title (for a comment, the story it's under).
  title: string;
  text: string;
  replies: number;
  // Already saved as a find for this product (on this card or another).
  saved?: boolean;
}

// `gh` with arguments: its output, or null when it isn't installed, isn't signed in, or failed.
export type Gh = (args: string[]) => Promise<string | null>;
export const ghCli: Gh = (args) =>
  new Promise((done) => {
    execFile(process.env.TRACT_GH?.trim() || "gh", args, { timeout: 25_000, maxBuffer: 4_000_000, env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" } }, (err, out) => done(err ? null : out));
  });

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
// HN's text is HTML: paragraphs become spaces, entities their characters, tags go.
export const plain = (html: string): string =>
  html
    .replace(/<p>/gi, " ")
    .replace(/<[^<>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m);
const dayOf = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : "");
// Accounts that aren't a person: GitHub apps and bots, deleted users.
const BOT = /\[bot\]$|^(?:github-actions|dependabot|renovate|ghost|automoderator)$/i;
const person = (name: string): boolean => Boolean(name) && !BOT.test(name) && name !== "[deleted]";

// ---- Parsers: a source's JSON to posts. Pure, tested against recorded answers. ----

// Algolia's HN search: stories and comments.
export const hnPosts = (j: unknown): Post[] =>
  arr(obj(j).hits).flatMap((raw): Post[] => {
    const h = obj(raw);
    const author = str(h.author);
    const id = str(h.objectID);
    const comment = arr(h._tags).includes("comment");
    const text = plain(str(comment ? h.comment_text : h.story_text));
    const title = str(h.title) || str(h.story_title);
    const day = num(h.created_at_i) ? new Date(num(h.created_at_i) * 1000).toISOString().slice(0, 10) : dayOf(str(h.created_at));
    if (!id || !day || !person(author) || (!text && !title)) return [];
    return [{ source: "hn", place: "Hacker News", kind: comment ? "comment" : "post", url: `https://news.ycombinator.com/item?id=${id}`, day, author, title: clip(title, 200), text: clip(text, 700), replies: comment ? arr(h.children).length : num(h.num_comments) }];
  });

// GitHub's GraphQL search, issues and discussions under any alias.
export const githubPosts = (j: unknown): Post[] =>
  Object.values(obj(obj(j).data)).flatMap((conn) =>
    arr(obj(conn).nodes).flatMap((raw): Post[] => {
      const n = obj(raw);
      const author = str(obj(n.author).login);
      const url = str(n.url);
      const day = dayOf(str(n.createdAt));
      if (!url || !day || !person(author)) return [];
      return [{ source: "github", place: str(obj(n.repository).nameWithOwner) || "GitHub", kind: str(n.__typename) === "Discussion" || url.includes("/discussions/") ? "discussion" : "issue", url, day, author, title: clip(str(n.title), 200), text: clip(str(n.bodyText), 700), replies: num(obj(n.comments).totalCount) }];
    }),
  );

// A Bluesky post's web link from its at:// URI and the author's handle.
export const bskyUrl = (uri: string, handle: string): string => {
  const rkey = /\/app\.bsky\.feed\.post\/([^/]+)$/.exec(uri)?.[1];
  return rkey ? `https://bsky.app/profile/${handle || uri.split("/")[2]}/post/${rkey}` : "";
};
const bskyPost = (raw: unknown): Post | null => {
  const p = obj(raw);
  const a = obj(p.author);
  const rec = obj(p.record);
  const handle = str(a.handle);
  const url = bskyUrl(str(p.uri), handle);
  const day = dayOf(str(rec.createdAt) || str(p.indexedAt));
  const text = str(rec.text);
  if (!url || !day || !handle || !text) return null;
  return { source: "bluesky", place: "Bluesky", kind: "post", url, day, author: handle, title: clip(text, 100), text: clip(text, 700), replies: num(p.replyCount) };
};
// app.bsky.feed.searchPosts.
export const blueskyPosts = (j: unknown): Post[] => arr(obj(j).posts).flatMap((p) => bskyPost(p) ?? []);

// ---- Searching one source ----

export interface Searched {
  source: Source;
  posts: Post[];
  // Why nothing came back, or how it was read, in a line; "" when it simply answered.
  note: string;
  // false when the source couldn't be reached at all.
  reached: boolean;
}

const getJson = async (f: Fetch, url: string): Promise<unknown> => {
  try {
    const r = await f(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
};

export const searchHn = async (f: Fetch, words: string, since: number): Promise<Searched> => {
  // Ranked by relevance within the window (by date alone, any long comment holding the words comes
  // first): stories whose title says it, then comments that say it, without typo matches.
  const window = `created_at_i>${Math.floor(since / 1000)}`;
  const stories = new URLSearchParams({ query: words, tags: "story", numericFilters: window, restrictSearchableAttributes: "title", hitsPerPage: "15" });
  const comments = new URLSearchParams({ query: words, tags: "comment", numericFilters: window, typoTolerance: "false", hitsPerPage: "15" });
  const [a, b] = await Promise.all([getJson(f, `${HN}/search?${stories.toString()}`), getJson(f, `${HN}/search?${comments.toString()}`)]);
  if (!a && !b) return { source: "hn", posts: [], note: "Hacker News search didn't answer just now.", reached: false };
  return { source: "hn", posts: [...hnPosts(a), ...hnPosts(b)], note: "", reached: true };
};

export const searchBluesky = async (f: Fetch, words: string, since: number): Promise<Searched> => {
  const q = new URLSearchParams({ q: words, sort: "top", since: new Date(since).toISOString(), limit: "30" });
  for (const base of BSKY) {
    const j = await getJson(f, `${base}/app.bsky.feed.searchPosts?${q.toString()}`);
    if (j) return { source: "bluesky", posts: blueskyPosts(j), note: "", reached: true };
  }
  return { source: "bluesky", posts: [], note: "Bluesky search didn't answer just now.", reached: false };
};

const GH_FIELDS = "url title createdAt author { login } bodyText repository { nameWithOwner } comments { totalCount }";
const GH_SEARCH = `query($issues: String!, $discussions: String!) { issues: search(query: $issues, type: ISSUE, first: 25) { nodes { __typename ... on Issue { ${GH_FIELDS} } } } discussions: search(query: $discussions, type: DISCUSSION, first: 25) { nodes { __typename ... on Discussion { ${GH_FIELDS} } } } }`;
export const searchGithub = async (gh: Gh, words: string, since: number): Promise<Searched> => {
  const day = new Date(since).toISOString().slice(0, 10);
  const out = await gh(["api", "graphql", "-f", `query=${GH_SEARCH}`, "-f", `issues=${words} in:title is:issue created:>=${day}`, "-f", `discussions=${words} in:title created:>=${day}`]);
  if (out === null) return { source: "github", posts: [], note: "GitHub skipped: `gh` isn't installed or signed in here (run `gh auth login` to add it).", reached: false };
  try {
    return { source: "github", posts: githubPosts(JSON.parse(out)), note: "", reached: true };
  } catch {
    return { source: "github", posts: [], note: "GitHub's answer couldn't be read.", reached: false };
  }
};

// ---- Finding people across every source ----

export interface FindAsk {
  // Short phrases the way these people write them ("no users for my side project"). Up to six:
  // each is searched on every source at once.
  phrases: string[];
  // Products they'd pick instead: people talking about them.
  rivals?: string[];
  // Where on Reddit they ask; without a Reddit app, Reddit is only searched there.
  subreddits?: string[];
  sources?: Source[];
  // A window asked for: searched as given, never widened.
  days?: number;
  limit?: number;
  // How many fresh posts are enough. Fewer, and the search runs again over the last WIDE_DAYS.
  target?: number;
}

export interface FindDeps {
  fetch: Fetch;
  gh?: Gh | null;
  // The person's Reddit app, if they made one.
  reddit?: RedditApp | null;
  // Links already saved as finds for this product: kept, marked and ranked last, because a person
  // another branch saved may belong on this one too.
  known?: Set<string>;
  now?: number;
  pace?: Pace;
}

export interface Found {
  posts: Post[];
  // Per source: how many came back and anything the person should hear.
  bySource: { source: Source; found: number; note: string; reached: boolean }[];
  older: number;
  known: number;
  // Posts the search engine matched on too few of the words.
  loose: number;
  days: number;
  // The fresh window came back short, so older posts (up to `days`) were searched too.
  widened: boolean;
}

// A link as one thing: no trailing slash, no tracking, lower-case host.
export const sameLink = (url: string): string => {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^utm_|^ref$|^context$/.test(k)) u.searchParams.delete(k);
    return `${u.protocol}//${u.host.toLowerCase().replace(/^(www|old|new)\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return url.trim();
  }
};

export const MAX_PHRASES = 6;
// Fresh posts a search wants before it stops looking further back.
export const FIND_TARGET = 12;
// The Reddit leg's share of a search: the archive is slow, and the other sources shouldn't wait on it.
const REDDIT_MS = 45_000;

// How well a post says what was searched: the share of a phrase's words it holds, best phrase wins.
// Search engines match loosely (Bluesky and Algolia return posts holding one word of three), so a
// post that holds less than two thirds of every phrase, or no rival's name, is left out.
const LITTLE = new Set("the a an and or but so of to in on at for with from about into out my our your how do does did is are was can what why where when who will not no any all just have has had you they them this that it its".split(" "));
// "shipped" and "shipping" both hold "ship"; "users" holds "user".
const stem = (w: string): string => {
  const s = w.replace(/(?:ing|ed|es|s)$/, "").replace(/([b-df-hj-np-tv-z])\1$/, "$1");
  return s.length >= 3 && s !== w ? s : w;
};
const keyWords = (phrase: string): string[] => [...new Set(phrase.toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !LITTLE.has(w)).map(stem))];
// A word at the start of a word: "app" in "apps" but not in "happy" or "approach".
const holds = (text: string, w: string): boolean => new RegExp(`(?:^|[^a-z0-9])${w.replace(/[^a-z0-9']/g, "")}${w.length <= 4 ? "(?:s|es|ed|ing|ped|ping|er|ers)?(?![a-z0-9])" : ""}`).test(text);
// A rival named in a post, as a whole word. A name that is also a plain word ("Avail", "Butler")
// counts only written as the name is, next to a word of the problem: "to no avail" isn't the product.
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// "TurboTenant", "ManageWP", "itch.io", "Notion AI": a name no sentence uses by accident.
const distinct = (name: string): boolean => /[A-Z0-9.]/.test(name.slice(1)) || /\s/.test(name.trim());
const names = (rival: string, text: string, words: string[]): boolean => {
  const name = rival.trim();
  if (!name) return false;
  const at = new RegExp(`(?:^|[^A-Za-z0-9])${escape(name)}(?![A-Za-z0-9])`, distinct(name) ? "i" : "");
  return at.test(text) && (distinct(name) || words.some((w) => holds(text.toLowerCase(), w)));
};
export const coverage = (p: Pick<Post, "title" | "text">, phrases: string[], rivals: string[] = []): number => {
  const original = `${p.title} ${p.text}`;
  const t = original.toLowerCase();
  const problem = [...new Set(phrases.flatMap(keyWords))];
  const named = rivals.some((r) => names(r, original, problem)) ? 1 : 0;
  const best = phrases.reduce((m, ph) => {
    const want = keyWords(ph);
    if (!want.length) return m;
    const have = want.filter((w) => holds(t, w)).length;
    return Math.max(m, want.length > 1 && have < 2 ? 0 : have / want.length);
  }, 0);
  return Math.max(best, named);
};

// Someone speaking for themselves ("my tenant", "I can't") over a company announcing something.
const FIRST_PERSON = /(?:^|[^a-z'])(?:i|i'm|i've|i'd|im|my|me|we|we're|our|us)(?![a-z'])/;
const PROMO = /(?:#\w+.*){3,}|\b(?:dm (?:me|to|for)|link in bio|sign up (?:today|now|free)|free trial|book a (?:demo|call)|we're hiring|giveaway|use code|% off)\b/i;
export const voice = (p: Pick<Post, "title" | "text">): number => {
  const t = `${p.title} ${p.text}`;
  return (FIRST_PERSON.test(t.toLowerCase()) ? 0.25 : 0) + (/\?/.test(t) ? 0.1 : 0) - (PROMO.test(t) ? 0.5 : 0);
};
const ENOUGH = 0.66;
// Each search's best first: the first of every list, then the second of every list.
const interleave = <T>(lists: T[][]): T[] => Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => (i < l.length ? [l[i] as T] : []))).flat();
const MAX_RIVALS = 3;

export const findPeople = async (ask: FindAsk, deps: FindDeps): Promise<Found> => {
  const now = deps.now ?? Date.now();
  const asked = ask.days === undefined ? null : Math.min(Math.max(ask.days, 1), 365);
  const fresh = asked ?? RECENT_DAYS;
  const wide = Math.max(fresh, asked ?? WIDE_DAYS);
  const cutOf = (days: number) => new Date(now - days * DAY).toISOString().slice(0, 10);
  const want = new Set<Source>(ask.sources?.length ? ask.sources : SOURCES);
  const phrases = [...new Set(ask.phrases.map((p) => p.trim()).filter(Boolean))].slice(0, MAX_PHRASES);
  const rivals = [...new Set((ask.rivals ?? []).map((p) => p.trim()).filter(Boolean))].slice(0, MAX_RIVALS);
  const words = [...phrases, ...rivals];
  const subs = [...new Set((ask.subreddits ?? []).map(subOf).filter(Boolean))].slice(0, 5);
  const target = Math.min(Math.max(ask.target ?? FIND_TARGET, 1), 40);

  const each = async (source: Source, run: (w: string) => Promise<Searched>, list = words): Promise<Searched> => {
    const all = await Promise.all(list.map(run));
    const reached = all.some((s) => s.reached);
    return { source, posts: interleave(all.map((s) => s.posts)), note: reached ? "" : (all[0]?.note ?? ""), reached };
  };
  const asPost = (p: { subreddit: string; url: string; day: string; author: string; title: string; text: string; comments: number }): Post => ({ source: "reddit", place: `r/${p.subreddit}`, kind: "post", url: p.url, day: p.day, author: p.author, title: p.title, text: p.text, replies: p.comments });
  // Reddit, read once over the wide window: the person's app searches it live; without one, each
  // subreddit's newest posts come from the archive, one listing at a time, matched here.
  const reddit = async (): Promise<Searched> => {
    if (deps.reddit) {
      const all = await Promise.all(words.slice(0, MAX_PHRASES).map((w) => searchReddit(deps.fetch, { words: w, ...(subs.length ? { subreddits: subs } : {}), days: wide, now, limit: 25 }, { ...deps.pace, app: deps.reddit ?? null })));
      const unread = all.every((r) => !r.items.length && r.note);
      return { source: "reddit", posts: interleave(all.map((r) => r.items)).map(asPost), note: unread ? `Reddit couldn't be reached just now (${[...new Set(all.map((r) => r.note))].join(" ")}).` : "", reached: !unread };
    }
    if (!subs.length) return { source: "reddit", posts: [], note: `Reddit skipped: without a Reddit app it can only be read in named subreddits; pass subreddits. ${REDDIT_SETUP}`, reached: false };
    const end = Date.now() + REDDIT_MS;
    const read: { sub: string; posts: Post[] | null }[] = [];
    // Each subreddit gets a fair share of what's left, so a busy one can't starve the rest.
    for (const [i, sub] of subs.entries()) {
      const until = Date.now() + (end - Date.now()) / (subs.length - i);
      read.push({ sub, posts: (await recentPosts(deps.fetch, sub, cutOf(wide), { ...deps.pace, until, now }))?.map(asPost) ?? null });
    }
    const missed = read.filter((r) => r.posts === null).map((r) => `r/${r.sub}`);
    if (missed.length === read.length) return { source: "reddit", posts: [], note: `Reddit couldn't be read just now: Reddit refuses this machine without an app, and the archive didn't answer for ${missed.join(", ")}. ${REDDIT_SETUP}`, reached: false };
    const note = `Reddit itself refuses this machine without an app, so these came from Arctic Shift, a public archive minutes behind Reddit${missed.length ? `; ${missed.join(", ")} didn't answer` : ""}. ${REDDIT_SETUP}`;
    return { source: "reddit", posts: interleave(read.map((r) => r.posts ?? [])), note, reached: true };
  };
  // Hacker News, Bluesky and GitHub since a day: every phrase on every source at once.
  const search = (days: number): Promise<Searched>[] => {
    const since = now - days * DAY;
    const runs: Promise<Searched>[] = [];
    if (want.has("hn")) runs.push(each("hn", (w) => searchHn(deps.fetch, w, since)));
    if (want.has("bluesky")) runs.push(each("bluesky", (w) => searchBluesky(deps.fetch, w, since)));
    if (want.has("github")) runs.push(deps.gh ? each("github", (w) => searchGithub(deps.gh as Gh, w, since), phrases.length ? phrases : words) : Promise.resolve({ source: "github", posts: [], note: "GitHub skipped: `gh` isn't available.", reached: false }));
    return runs;
  };

  // One post once (the same thread found by two phrases counts as a stronger match), recent only.
  // One already saved stays, marked: three branch fills run at once, and a person one of them saved
  // may fit the others too.
  const seen = new Map<string, { post: Post; hits: number; rank: number; score: number }>();
  let older = 0;
  let known = 0;
  let loose = 0;
  const take = (got: Searched[], cut: string) => {
    for (const s of got)
      for (const [rank, p] of s.posts.entries()) {
        const key = sameLink(p.url);
        const had = seen.get(key);
        if (had) {
          if (had.hits > 0) had.hits++;
          continue;
        }
        const fit = coverage(p, phrases, rivals);
        const score = fit + voice(p);
        if (fit < ENOUGH) loose++;
        else if (p.day < cut) older++;
        else {
          const saved = deps.known?.has(key) ?? false;
          if (saved) known++;
          seen.set(key, { post: saved ? { ...p, saved } : p, hits: 1, rank, score });
          continue;
        }
        seen.set(key, { post: p, hits: -1, rank, score });
      }
  };
  const freshCut = cutOf(fresh);
  const kept = () => [...seen.values()].filter((x) => x.hits > 0);
  const unsaved = () => kept().filter((x) => !x.post.saved);
  const [redditRun, ...first] = [want.has("reddit") ? reddit() : null, ...search(fresh)];
  const got = await Promise.all(first);
  const redditGot = redditRun ? await redditRun : null;
  // Reddit was read over the wide window: its older posts wait for the second pass.
  take([...got, ...(redditGot ? [{ ...redditGot, posts: redditGot.posts.filter((p) => p.day >= freshCut) }] : [])], freshCut);
  let widened = false;
  if (wide > fresh && unsaved().length < target) {
    widened = true;
    const wideCut = cutOf(wide);
    const again = await Promise.all(search(wide));
    // Posts already left out as older are counted again below, from the wider window.
    older = 0;
    for (const [k, v] of [...seen.entries()]) if (v.hits < 0 && v.post.day < freshCut) seen.delete(k);
    known = kept().filter((x) => x.post.saved).length;
    take([...again, ...(redditGot ? [{ ...redditGot, posts: redditGot.posts.filter((p) => p.day < freshCut) }] : [])], wideCut);
    for (const s of again) {
      const was = got.find((g) => g.source === s.source);
      if (was && !was.reached && s.reached) Object.assign(was, s);
    }
  }
  // Fresh first, then the best match: one found by several phrases, said in the first person.
  const ranked = kept().sort((a, b) => Number(!b.post.saved) - Number(!a.post.saved) || Number(b.post.day >= freshCut) - Number(a.post.day >= freshCut) || b.score + b.hits / 4 - (a.score + a.hits / 4) || a.rank - b.rank);
  // Take turns across sources, so one loud source doesn't crowd out the others.
  const queues = new Map<Source, Post[]>();
  for (const { post } of ranked) queues.set(post.source, [...(queues.get(post.source) ?? []), post]);
  const limit = Math.min(Math.max(ask.limit ?? 24, 1), 40);
  const posts: Post[] = [];
  while (posts.length < limit && [...queues.values()].some((q) => q.length)) for (const q of queues.values()) if (q.length && posts.length < limit) posts.push(q.shift() as Post);
  posts.sort((a, b) => b.day.localeCompare(a.day));
  const all = [...got, ...(redditGot ? [redditGot] : [])];
  const order = SOURCES.filter((x) => all.some((s) => s.source === x));
  const bySource = order.map((x) => {
    const s = all.find((g) => g.source === x) as Searched;
    return { source: x, found: posts.filter((p) => p.source === x).length, note: s.note, reached: s.reached };
  });
  return { posts, bySource, older, known, loose, days: widened ? wide : fresh, widened };
};

// What the agent reads: a line per source, then each post, newest first, with its link.
export const foundWords = (r: Found, ask: Pick<FindAsk, "phrases" | "rivals">): string => {
  const asked = [...ask.phrases, ...(ask.rivals ?? [])].map((w) => `“${w}”`).join(", ");
  const head = r.posts.length ? `${r.posts.length} post${r.posts.length === 1 ? "" : "s"} from the last ${r.days} days matching ${asked}, newest first.` : `No posts from the last ${r.days} days match ${asked}. Try other words: the way these people would say it, not the product's own words.`;
  const wider = r.widened ? [`Few fresh posts matched, so this looked back ${r.days} days. Answer an older one only if its thread is still open.`] : [];
  const more = r.posts.filter((p) => !p.saved).length < FIND_TARGET ? [`Thin: search again with other phrases (first person, the words someone with the problem would post: "my tenant still hasn't paid"), other subreddits, or a rival's name.`] : [];
  const sources = r.bySource.map((s) => `- ${SOURCE_NAMES[s.source]}: ${s.found} kept${s.note ? `. ${s.note}` : ""}`);
  const left = [r.older ? `${r.older} older post${r.older === 1 ? " was" : "s were"} left out.` : "", r.known ? `${r.known} marked "saved already" ${r.known === 1 ? "is" : "are"} a find for this product, maybe on another branch's card: if one fits this card too, add_signal it with this card and it gets pinned here.` : "", r.loose ? `${r.loose} that held too few of the words ${r.loose === 1 ? "was" : "were"} left out.` : ""].filter(Boolean);
  const lines = r.posts.map((p) => {
    const what = p.kind === "comment" ? `comment on “${p.title}”` : `“${p.title}”`;
    const body = p.text && p.text !== p.title ? `\n  ${p.text}` : "";
    return `- ${p.day} · ${p.place} · ${what} by ${p.author} · ${p.replies} repl${p.replies === 1 ? "y" : "ies"} · ${p.url}${p.saved ? " · saved already" : ""}${body}`;
  });
  return [head, ...wider, "Sources:", ...sources, ...left, ...lines, ...more].join("\n");
};

// ---- Reading one thread, wherever it is ----

const hnItemLines = (n: Record<string, unknown>, depth: number, out: string[]): void => {
  for (const raw of arr(n.children).slice(0, 12)) {
    const c = obj(raw);
    const text = plain(str(c.text));
    if (text && person(str(c.author))) out.push(`${"  ".repeat(depth)}- ${str(c.author)} (${dayOf(str(c.created_at))}): ${clip(text, 500)}`);
    if (depth < 1) hnItemLines(c, depth + 1, out);
  }
};
// An HN item from Algolia's items API: the post or comment, the story it's under, and replies.
export const hnThreadWords = (item: unknown, story: unknown): string => {
  const i = obj(item);
  const s = obj(story);
  const title = str(i.title) || str(s.title);
  const replies: string[] = [];
  hnItemLines(i, 0, replies);
  return [
    `${dayOf(str(i.created_at))} · Hacker News · ${i.type === "comment" ? `comment on “${title}”` : `“${title}”`} by ${str(i.author)} · https://news.ycombinator.com/item?id=${num(i.id)}`,
    plain(str(i.text)) || "(no text, only a title)",
    replies.length ? `${replies.length} repl${replies.length === 1 ? "y" : "ies"}:` : "No replies yet.",
    ...replies,
  ].join("\n");
};

const bskyThreadLines = (t: Record<string, unknown>, depth: number, out: string[]): void => {
  for (const raw of arr(t.replies).slice(0, 12)) {
    const r = obj(raw);
    const p = bskyPost(r.post);
    if (p) out.push(`${"  ".repeat(depth)}- ${p.author} (${p.day}): ${clip(p.text, 400)}`);
    if (depth < 1) bskyThreadLines(r, depth + 1, out);
  }
};
export const bskyThreadWords = (j: unknown): string => {
  const t = obj(obj(j).thread);
  const p = bskyPost(t.post);
  if (!p) return "That Bluesky post couldn't be read.";
  const replies: string[] = [];
  bskyThreadLines(t, 0, replies);
  return [`${p.day} · Bluesky · ${p.author} · ${p.url}`, p.text, replies.length ? `${replies.length} repl${replies.length === 1 ? "y" : "ies"}:` : "No replies yet.", ...replies].join("\n");
};

const GH_THREAD = (kind: "issue" | "discussion") =>
  `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { item: ${kind === "issue" ? "issue" : "discussion"}(number: $number) { url title createdAt author { login } bodyText comments(first: 20) { totalCount nodes { author { login } createdAt bodyText } } } } }`;
export const githubThreadWords = (j: unknown): string => {
  const n = obj(obj(obj(obj(j).data).repository).item);
  if (!str(n.url)) return "That GitHub thread couldn't be read.";
  const comments = arr(obj(n.comments).nodes)
    .map(obj)
    .filter((c) => person(str(obj(c.author).login)))
    .map((c) => `- ${str(obj(c.author).login)} (${dayOf(str(c.createdAt))}): ${clip(str(c.bodyText), 500)}`);
  return [`${dayOf(str(n.createdAt))} · GitHub · “${str(n.title)}” by ${str(obj(n.author).login)} · ${str(n.url)}`, clip(str(n.bodyText), 1500) || "(no text)", comments.length ? `${comments.length} comment${comments.length === 1 ? "" : "s"}:` : "No comments yet.", ...comments].join("\n");
};

// Everything written in a GitHub issue, uncut, for checking whether words are in it: through GitHub's public
// address, so it needs no account, and through `gh` when that has run out. Null when neither can.
export const githubWhole = async (url: string, deps: Pick<FindDeps, "fetch" | "gh">): Promise<string | null> => {
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)/.exec(url);
  if (!m) return null;
  const path = `repos/${m[1]}/${m[2]}/issues/${m[3]}`;
  const read = async (at: string): Promise<unknown> => {
    const open = await getJson(deps.fetch, `https://api.github.com/${at}`);
    if (open) return open;
    const out = deps.gh ? await deps.gh(["api", at]) : null;
    try {
      return out === null ? null : JSON.parse(out);
    } catch {
      return null;
    }
  };
  const issue = obj(await read(path));
  if (!str(issue.title)) return null;
  const all = num(issue.comments);
  const got = all ? await read(`${path}/comments?per_page=100`) : [];
  const comments = arr(got).map(obj);
  // GitHub counts hidden comments it doesn't hand over, so fewer than a full page is all of them.
  const rest = !Array.isArray(got) || (all > 100 && comments.length >= 100);
  return [`${str(issue.title)} by ${str(obj(issue.user).login)}`, str(issue.body), ...comments.map((c) => `${str(obj(c.user).login)}: ${str(c.body)}`), ...(rest ? ["The rest couldn't be read."] : [])].join("\n");
};

// Reads one thread from any of the sources by its link. Reddit goes through reddit.ts.
export const readPost = async (url: string, deps: FindDeps): Promise<string> => {
  const u = url.trim();
  if (/reddit\.com|^(?:t3_)?[a-z0-9]{4,10}$/i.test(u)) return threadWords(await readThread(deps.fetch, { url: u, ...(deps.now ? { now: deps.now } : {}) }, { ...deps.pace, app: deps.reddit ?? null }));
  const hn = /news\.ycombinator\.com\/item\?id=(\d+)/.exec(u)?.[1];
  if (hn) {
    const item = await getJson(deps.fetch, `${HN}/items/${hn}`);
    if (!item) return "That Hacker News item couldn't be read just now.";
    const sid = num(obj(item).story_id);
    const story = sid && sid !== Number(hn) ? await getJson(deps.fetch, `${HN}/items/${sid}`) : null;
    return hnThreadWords(item, story);
  }
  const bs = /bsky\.app\/profile\/([^/]+)\/post\/([^/?#]+)/.exec(u);
  if (bs) {
    const uri = `at://${bs[1]}/app.bsky.feed.post/${bs[2]}`;
    for (const base of BSKY) {
      const j = await getJson(deps.fetch, `${base}/app.bsky.feed.getPostThread?uri=${encodeURIComponent(uri)}&depth=2`);
      if (j) return bskyThreadWords(j);
    }
    return "That Bluesky post couldn't be read just now.";
  }
  const gh = /github\.com\/([^/]+)\/([^/]+)\/(issues|discussions)\/(\d+)/.exec(u);
  if (gh) {
    if (!deps.gh) return "GitHub threads need `gh` signed in on this machine; open the link with WebFetch instead.";
    const out = await deps.gh(["api", "graphql", "-f", `query=${GH_THREAD(gh[3] === "issues" ? "issue" : "discussion")}`, "-f", `owner=${gh[1]}`, "-f", `name=${gh[2]}`, "-F", `number=${gh[4]}`]);
    if (out === null) return "That GitHub thread couldn't be read (`gh` refused). Open it with WebFetch instead.";
    try {
      return githubThreadWords(JSON.parse(out));
    } catch {
      return "That GitHub thread couldn't be read.";
    }
  }
  return "Pass a link to a Reddit thread, a Hacker News item, a Bluesky post or a GitHub issue or discussion. For any other page, use WebFetch.";
};
