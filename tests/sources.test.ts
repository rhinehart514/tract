// Tract reads people itself (src/signal/sources.ts): find runs in round 2 found nobody because the
// agent's own fetch couldn't open Reddit or Indie Hackers. Each parser is checked against an answer
// recorded from the live API on 2026-12-07, with the people and their words replaced. No network.

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { findServer } from "../src/canvas/runner.ts";
import { LISTENING } from "../src/core/distribution.ts";
import { FRESH_DAYS, fillInstruction } from "../src/core/lists.ts";
import { forgetRedditTokens, readThread, redditAppFromEnv, searchReddit, type Fetch } from "../src/signal/reddit.ts";
import { blueskyPosts, bskyUrl, coverage, findPeople, foundWords, githubPosts, hnPosts, plain, readPost, sameLink, type Gh } from "../src/signal/sources.ts";

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/sources/${name}.json`, import.meta.url), "utf8"));
const NOW = Date.parse("2026-12-07T15:00:00Z");
const fast = { wait: () => Promise.resolve() };

// A fake web: each URL prefix answers with JSON, anything else refuses. Keeps what was asked.
const web = (routes: [string, unknown][]): { f: Fetch; asked: { url: string; init?: Parameters<Fetch>[1] }[] } => {
  const asked: { url: string; init?: Parameters<Fetch>[1] }[] = [];
  const f: Fetch = (url, init) => {
    asked.push({ url, ...(init ? { init } : {}) });
    const hit = routes.find(([prefix]) => url.startsWith(prefix));
    return Promise.resolve(hit ? { ok: true, status: 200, json: () => Promise.resolve(hit[1]) } : { ok: false, status: 403, json: () => Promise.reject(new Error("blocked")) });
  };
  return { f, asked };
};
const ghFrom = (answer: unknown): { gh: Gh; asked: string[][] } => {
  const asked: string[][] = [];
  return { gh: (args) => (asked.push(args), Promise.resolve(answer === null ? null : JSON.stringify(answer))), asked };
};

afterEach(() => forgetRedditTokens());

describe("Parsing what each source returns", () => {
  it("reads Hacker News stories and comments, with the link, day, author and plain words, and skips posts with no author", () => {
    const posts = hnPosts(fixture("hn-search"));
    expect(posts).toHaveLength(3);
    expect(posts[0]).toMatchObject({ source: "hn", kind: "comment", url: "https://news.ycombinator.com/item?id=50788771", day: "2026-12-06", author: "hn_person_1", title: "Show HN: A board for a product's go-to-market", replies: 2 });
    expect(posts[2]).toMatchObject({ kind: "post", title: "Ask HN: How did you find your first ten users?", text: "I've tried posting on Reddit & HN, nothing stuck. Any advice?" });
    expect(plain("<p>a &amp; b&#x27;s &lt;c&gt; &#8212; <i>d</i>")).toBe(" a & b's <c> — d");
  });

  it("reads GitHub issues and discussions, and leaves out bots", () => {
    const posts = githubPosts(fixture("github-search"));
    expect(posts.map((p) => p.kind)).toEqual(["issue", "issue", "discussion", "discussion"]);
    expect(posts.map((p) => p.author)).not.toContain("renovate[bot]");
    expect(posts[2]).toMatchObject({ source: "github", place: "example/repo3", url: "https://github.com/example/repo3/discussions/21", title: "How are you getting users?" });
    expect(posts[0]?.day).toMatch(/^2026-1[0-2]-\d\d$/);
  });

  it("reads Bluesky posts and builds their web link from the at:// URI", () => {
    const posts = blueskyPosts(fixture("bluesky-search"));
    expect(posts).toHaveLength(3);
    expect(posts[0]).toMatchObject({ source: "bluesky", author: "person1.bsky.social", day: "2026-12-04", replies: 9 });
    expect(posts[0]?.url).toMatch(/^https:\/\/bsky\.app\/profile\/person1\.bsky\.social\/post\/[a-z0-9]+$/);
    expect(bskyUrl("at://did:plc:x/app.bsky.feed.post/abc", "")).toBe("https://bsky.app/profile/did:plc:x/post/abc");
  });

  it("keeps a post only when it holds most of a phrase's words, or names a rival", () => {
    const post = { title: "Ask HN: How did you find your first ten users?", text: "" };
    expect(coverage(post, ["first users"])).toBe(1);
    expect(coverage(post, ["marketing first launch"])).toBe(0);
    expect(coverage({ title: "Switched off Linear last week", text: "" }, ["issue tracker pricing"], ["Linear"])).toBe(1);
    expect(coverage({ title: "Building in public, week 3", text: "nobody signs up" }, ["building in public struggling"])).toBeCloseTo(2 / 3);
  });

  it("treats one link with or without tracking, www or a trailing slash as the same", () => {
    expect(sameLink("https://www.reddit.com/r/SaaS/comments/abc/x/?utm_source=share")).toBe(sameLink("https://reddit.com/r/SaaS/comments/abc/x"));
    expect(sameLink("https://news.ycombinator.com/item?id=1")).not.toBe(sameLink("https://news.ycombinator.com/item?id=2"));
  });
});

describe("Finding people across the sources", () => {
  const routes = (): [string, unknown][] => [
    ["https://hn.algolia.com/api/v1/search?", fixture("hn-search")],
    ["https://api.bsky.app/xrpc/app.bsky.feed.searchPosts", fixture("bluesky-search")],
    ["https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=SaaS&title=", { data: [{ id: "r1", subreddit: "SaaS", title: "No users after launch", author: "reddit_person", permalink: "/r/SaaS/comments/r1/no_users/", created_utc: NOW / 1000 - 86_400, num_comments: 4, selftext: "Built it, nobody came." }] }],
  ];

  it("searches every source with fresh-only windows, leaves out old and already-saved posts, and says where each came from", async () => {
    const { f, asked } = web(routes());
    const { gh, asked: ghAsked } = ghFrom(fixture("github-search"));
    const known = new Set([sameLink("https://news.ycombinator.com/item?id=50788571")]);
    const phrases = ["first users", "distribution", "getting users", "no users"];
    const r = await findPeople({ phrases, subreddits: ["r/SaaS"] }, { fetch: f, gh, known, now: NOW, pace: fast });
    // The window is the last 60 days, in each source's own terms.
    const since = Math.floor((NOW - FRESH_DAYS * 86_400_000) / 1000);
    expect(asked.some((a) => a.url.includes(`numericFilters=created_at_i%3E${since}`) && a.url.includes("tags=story") && a.url.includes("restrictSearchableAttributes=title"))).toBe(true);
    expect(asked.some((a) => a.url.includes("searchPosts?q=first+users&sort=top&since=2026-10-08T15%3A00%3A00.000Z"))).toBe(true);
    expect(ghAsked[0]).toContain("issues=first users in:title is:issue created:>=2026-10-08");
    // The HN comment already saved is left out; GitHub's issue from before the window too, if any.
    expect(r.posts.map((p) => p.url)).not.toContain("https://news.ycombinator.com/item?id=50788571");
    expect(r.known).toBeGreaterThanOrEqual(1);
    expect(r.posts.every((p) => p.day >= "2026-10-08")).toBe(true);
    expect(new Set(r.posts.map((p) => p.source))).toEqual(new Set(["hn", "bluesky", "github", "reddit"]));
    // Newest first, each with a link.
    expect([...r.posts].sort((a, b) => b.day.localeCompare(a.day))).toEqual(r.posts);
    const said = foundWords(r, { phrases });
    expect(said).toMatch(/^\d+ posts from the last 60 days matching “first users”, “distribution”/);
    expect(said).toContain("https://www.reddit.com/r/SaaS/comments/r1/no_users/");
    // Reddit refused, so the archive answered: the person hears how to read Reddit live.
    expect(said).toMatch(/Reddit: 1 kept\. Reddit itself refused this machine, so these came from Arctic Shift[^\n]*TRACT_REDDIT_ID/);
  });

  it("skips GitHub quietly when gh isn't signed in, and Reddit with no subreddits and no app, saying how to turn each on", async () => {
    const { f } = web(routes());
    const r = await findPeople({ phrases: ["first users"] }, { fetch: f, gh: ghFrom(null).gh, now: NOW, pace: fast });
    const said = foundWords(r, { phrases: ["first users"] });
    expect(said).toMatch(/GitHub: 0 kept\. GitHub skipped: `gh` isn't installed or signed in/);
    expect(said).toMatch(/Reddit: 0 kept\. Reddit skipped[^\n]*reddit\.com\/prefs\/apps/);
    expect(r.posts.length).toBeGreaterThan(0);
  });

  it("reads Reddit live through the person's app when they made one: a token, then oauth.reddit.com, with a proper User-Agent", async () => {
    const listing = { kind: "Listing", data: { children: [{ kind: "t3", data: { id: "o1", subreddit: "SaaS", title: "How do I get users?", author: "asker", permalink: "/r/SaaS/comments/o1/how/", created_utc: NOW / 1000 - 3600, num_comments: 2, selftext: "Help" } }] } };
    const { f, asked } = web([
      ["https://www.reddit.com/api/v1/access_token", { access_token: "tok", token_type: "bearer", expires_in: 86400, scope: "*" }],
      ["https://oauth.reddit.com/search?", listing],
    ]);
    const app = redditAppFromEnv({ TRACT_REDDIT_ID: "id1", TRACT_REDDIT_SECRET: "s3", TRACT_REDDIT_USER: "founder" });
    expect(app).toEqual({ id: "id1", secret: "s3", user: "founder" });
    expect(redditAppFromEnv({ TRACT_REDDIT_ID: "id1" })).toBeNull();
    const r = await findPeople({ phrases: ["get users"], sources: ["reddit"] }, { fetch: f, reddit: app, now: NOW, pace: fast });
    expect(r.posts[0]).toMatchObject({ source: "reddit", url: "https://www.reddit.com/r/SaaS/comments/o1/how/", author: "asker" });
    expect(r.bySource[0]?.note).toBe("");
    const token = asked.find((a) => a.url.endsWith("/access_token"));
    expect(token?.init).toMatchObject({ method: "POST", body: "grant_type=client_credentials" });
    expect(token?.init?.headers?.authorization).toBe(`Basic ${btoa("id1:s3")}`);
    const search = asked.find((a) => a.url.startsWith("https://oauth.reddit.com/"));
    expect(search?.init?.headers).toMatchObject({ authorization: "Bearer tok", "user-agent": "node:tract-research:0.2 (read-only; by /u/founder)" });
    // A thread read goes through the app too.
    const thread = web([
      ["https://www.reddit.com/api/v1/access_token", { access_token: "tok2", expires_in: 3600 }],
      ["https://oauth.reddit.com/comments/o1", [listing, { data: { children: [{ kind: "t1", data: { author: "helper", body: "Post in r/indiehackers", created_utc: NOW / 1000, score: 3 } }] } }]],
    ]);
    forgetRedditTokens();
    const t = await readThread(thread.f, { url: "https://www.reddit.com/r/SaaS/comments/o1/how/", now: NOW }, { app });
    expect(t.items?.comments[0]?.author).toBe("helper");
  });

  it("says plainly when Reddit refuses the app's sign-in", async () => {
    const { f } = web([]);
    const r = await searchReddit(f, { words: "get users", now: NOW }, { ...fast, app: { id: "x", secret: "y" } });
    expect(r.note).toMatch(/Reddit refused the app's sign-in: check TRACT_REDDIT_ID and TRACT_REDDIT_SECRET/);
  });
});

describe("Reading one thread wherever it is", () => {
  it("reads a Hacker News comment with the story it's under and its replies", async () => {
    const { f } = web([
      ["https://hn.algolia.com/api/v1/items/50788771", fixture("hn-item")],
      ["https://hn.algolia.com/api/v1/items/50759372", { id: 50759372, type: "story", title: "Show HN: A board for a product's go-to-market", author: "hn_person_0", created_at: "2026-12-05T10:00:00.000Z", children: [] }],
    ]);
    const said = await readPost("https://news.ycombinator.com/item?id=50788771", { fetch: f });
    expect(said).toMatch(/^2026-12-06 · Hacker News · comment on “Show HN: A board for a product's go-to-market” by hn_person_10/);
    expect(said).toContain("- hn_person_11 (2026-12-06): Shipping is easy now");
  });

  it("reads a Bluesky post by its web link, and a GitHub issue through gh", async () => {
    const post = (fixture("bluesky-search") as { posts: unknown[] }).posts[0];
    const { f, asked } = web([["https://api.bsky.app/xrpc/app.bsky.feed.getPostThread", { thread: { post, replies: [{ post: (fixture("bluesky-search") as { posts: unknown[] }).posts[1], replies: [] }] } }]]);
    const url = blueskyPosts(fixture("bluesky-search"))[0]?.url ?? "";
    const said = await readPost(url, { fetch: f });
    expect(asked[0]?.url).toContain(encodeURIComponent("at://person1.bsky.social/app.bsky.feed.post/"));
    expect(said).toMatch(/· Bluesky · person1\.bsky\.social ·/);
    expect(said).toContain("1 reply:");
    const { gh, asked: ghAsked } = ghFrom({ data: { repository: { item: { url: "https://github.com/example/repo1/issues/7", title: "Docs: how do new users find this?", createdAt: "2026-12-01T00:00:00Z", author: { login: "gh-person-1" }, bodyText: "Where do I start?", comments: { totalCount: 1, nodes: [{ author: { login: "github-actions" }, createdAt: "2026-12-01T00:00:00Z", bodyText: "Stale" }] } } } } });
    const issue = await readPost("https://github.com/example/repo1/issues/7", { fetch: f, gh });
    expect(ghAsked[0]).toEqual(expect.arrayContaining(["owner=example", "name=repo1", "number=7"]));
    expect(issue).toMatch(/^2026-12-01 · GitHub · “Docs: how do new users find this\?” by gh-person-1/);
    expect(issue).toContain("No comments yet.");
    expect(await readPost("https://www.indiehackers.com/post/x", { fetch: f })).toMatch(/use WebFetch/);
  });
});

describe("Wiring", () => {
  it("serves people and read to a run, read-only, leaving out what's already saved on each call", async () => {
    const { f } = web([["https://hn.algolia.com/api/v1/search?", fixture("hn-search")]]);
    let calls = 0;
    const server = findServer(() => {
      calls++;
      return Promise.resolve({ fetch: f, gh: null, now: NOW, known: new Set([sameLink("https://news.ycombinator.com/item?id=50793808")]) });
    });
    const tools = (server.instance as unknown as { _registeredTools: Record<string, { handler: (a: unknown, extra: unknown) => Promise<{ content: { text: string }[] }>; annotations?: { readOnlyHint?: boolean } }> })._registeredTools;
    expect(Object.keys(tools)).toEqual(["people", "read"]);
    expect(Object.values(tools).every((t) => t.annotations?.readOnlyHint)).toBe(true);
    const out = await tools.people?.handler({ phrases: ["first users"], sources: ["hn"] }, {});
    // One fits; one is already saved; one holds "first" but not "users" and is left out as loose.
    expect(out?.content[0]?.text).toMatch(/^1 post from the last 60 days/);
    expect(out?.content[0]?.text).toMatch(/1 already saved as finds was left out\.\n1 that held too few of the words was left out/);
    expect(calls).toBe(1);
  });

  it("tells a list fill to search people with Tract's own readers first", () => {
    const say = fillInstruction({ id: "builders", label: "Solo builders", find: "solo developers asking how to get users" }, 3);
    expect(say).toContain("mcp__tract_find__people");
    expect(say).toContain("last 60 days");
  });

  it("lists every source it reads with where it was checked and when", () => {
    expect(LISTENING.map((s) => s.id)).toEqual(["hn", "github", "bluesky", "reddit", "reddit-archive"]);
    for (const s of LISTENING) {
      expect(s.source).toMatch(/^https:\/\//);
      expect(s.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
