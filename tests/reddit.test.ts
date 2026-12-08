// Research runs read Reddit read-only (docs/evaluation/round-2.md: two of three find runs found
// nobody because the agent couldn't open Reddit). Reddit itself first, then the public archive when
// Reddit refuses, and only threads from the last 60 days.

import { afterEach, describe, expect, it } from "vitest";
import { forgetRedditListings, readThread, recentPosts, searchReddit, searchWords, subOf, threadId, threadWords, type Fetch } from "../src/signal/reddit.ts";

const NOW = Date.parse("2026-12-06T12:00:00Z");
// No waiting between tries of a busy archive.
const fast = { wait: () => Promise.resolve() };
const utc = (day: string) => Date.parse(`${day}T12:00:00Z`) / 1000;
const post = (id: string, day: string, title: string, extra: Record<string, unknown> = {}) => ({ id, subreddit: "pestcontrol", title, author: `user_${id}`, permalink: `/r/pestcontrol/comments/${id}/x/`, created_utc: utc(day), score: 2, num_comments: 3, selftext: "Mice under the sink every night.", ...extra });

// A fake web: each URL prefix answers with JSON, or refuses (Reddit's 403).
const web = (routes: [string, unknown][]): { f: Fetch; asked: string[] } => {
  const asked: string[] = [];
  const f: Fetch = (url) => {
    asked.push(url);
    const hit = routes.find(([prefix]) => url.startsWith(prefix));
    return Promise.resolve(hit ? { ok: true, json: () => Promise.resolve(hit[1]) } : { ok: false, json: () => Promise.reject(new Error("blocked")) });
  };
  return { f, asked };
};

afterEach(() => forgetRedditListings());

describe("Reading Reddit", () => {
  it("reads Reddit's own JSON when it answers, newest first, and leaves out threads older than 60 days", async () => {
    const listing = { data: { children: [post("old1", "2026-07-01", "Mice in March"), post("new1", "2026-12-05", "Mice under the sink"), post("new2", "2026-11-20", "Gnawed pipes")].map((data) => ({ kind: "t3", data })) } };
    const { f, asked } = web([["https://www.reddit.com/r/pestcontrol/search.json", listing]]);
    const r = await searchReddit(f, { words: "mice sink", subreddits: ["r/pestcontrol"], now: NOW }, fast);
    expect(asked[0]).toBe("https://www.reddit.com/r/pestcontrol/search.json?q=mice%20sink&restrict_sr=1&sort=new&t=year&limit=50&raw_json=1");
    expect(r.source).toBe("Reddit");
    expect(r.items.map((p) => p.id)).toEqual(["new1", "new2"]);
    expect(r.older).toBe(1);
    const said = searchWords(r, { words: "mice sink", subreddits: ["pestcontrol"] });
    expect(said).toMatch(/^2 threads in r\/pestcontrol from the last 60 days/);
    expect(said).toContain("https://www.reddit.com/r/pestcontrol/comments/new1/x/");
    expect(said).toMatch(/1 older thread was left out/);
  });

  it("falls back to the archive when Reddit refuses, reading the subreddit's newest posts since the cut and matching the words here", async () => {
    const { f, asked } = web([["https://arctic-shift.photon-reddit.com/api/posts/search", { data: [post("a1", "2026-12-06", "Can't catch these mice!"), post("a2", "2026-12-05", "Ants again", { selftext: "" })] }]]);
    const r = await searchReddit(f, { words: "mice", subreddits: ["pestcontrol"], now: NOW }, fast);
    expect(asked[1]).toBe("https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=pestcontrol&after=2026-10-07&limit=100");
    // Its title search, the part that times out, isn't needed.
    expect(asked.some((u) => u.includes("&title="))).toBe(false);
    expect(r.items.map((p) => p.id)).toEqual(["a1"]);
    expect(r.source).toMatch(/Arctic Shift/);
    expect(r.items[0]).toMatchObject({ id: "a1", day: "2026-12-06", url: "https://www.reddit.com/r/pestcontrol/comments/a1/x/" });
  });

  it("when the archive's listing is busy, tries its title search, then the older archive", async () => {
    const busy = { data: null, error: "Timeout. Maybe slow down a bit" };
    const titled = web([
      ["https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=pestcontrol&after=", busy],
      ["https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=pestcontrol&title=", { data: [post("t1", "2026-12-04", "Mice behind the stove")] }],
    ]);
    const r = await searchReddit(titled.f, { words: "mice", subreddits: ["pestcontrol"], now: NOW }, fast);
    expect(titled.asked.filter((u) => u.includes("&after=") && !u.includes("&title=")).length).toBe(2);
    expect(r.items.map((p) => p.id)).toEqual(["t1"]);
    forgetRedditListings();
    const older = web([["https://api.pullpush.io/reddit/search/submission/", { data: [post("p1", "2026-10-12", "Mice in the attic")] }]]);
    const o = await searchReddit(older.f, { words: "mice", subreddits: ["pestcontrol"], now: NOW }, fast);
    expect(o.source).toMatch(/PullPush/);
    expect(o.items.map((p) => p.id)).toEqual(["p1"]);
  });

  it("pages a busy subreddit's listing back to the cut, keeps it ten minutes for the next search, and stops at its deadline", async () => {
    // Page one is 100 posts from Dec 5 and 6; page two, everything before the oldest of them.
    const page1 = Array.from({ length: 100 }, (_, i) => post(`a${i}`, i < 50 ? "2026-12-06" : "2026-12-05", `Post ${i}`, { created_utc: utc("2026-12-06") - i * 600 }));
    const oldest = utc("2026-12-06") - 99 * 600;
    const { f, asked } = web([
      [`https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=Landlord&after=2026-10-07&limit=100&before=${oldest}`, { data: [post("b1", "2026-11-20", "Tenant paid late again")] }],
      ["https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=Landlord&after=2026-10-07&limit=100", { data: page1 }],
    ]);
    const posts = await recentPosts(f, "Landlord", "2026-10-07", { ...fast, now: NOW });
    expect(posts).toHaveLength(101);
    expect(posts?.at(-1)?.id).toBe("b1");
    expect(asked).toHaveLength(2);
    // The next fill a few minutes later reads the same listing without asking again.
    expect(await recentPosts(f, "landlord", "2026-11-01", { ...fast, now: NOW + 5 * 60_000 })).toHaveLength(101);
    expect(asked).toHaveLength(2);
    // Three fills asking at once share one read.
    forgetRedditListings();
    const three = await Promise.all([1, 2, 3].map(() => recentPosts(f, "Landlord", "2026-10-07", { ...fast, now: NOW })));
    expect(three.map((p) => p?.length)).toEqual([101, 101, 101]);
    expect(asked).toHaveLength(4);
    // Past its deadline, nothing is asked.
    forgetRedditListings();
    expect(await recentPosts(f, "Landlord", "2026-10-07", { ...fast, now: NOW, until: Date.now() - 1 })).toBeNull();
    expect(asked).toHaveLength(4);
  });

  it("says plainly when nothing can be read, and asks for subreddits for a Reddit-wide search", async () => {
    const { f } = web([]);
    const all = await searchReddit(f, { words: "mice", now: NOW }, fast);
    expect(all.items).toEqual([]);
    expect(all.note).toMatch(/Name the subreddits/);
    const one = await searchReddit(f, { words: "mice", subreddits: ["pestcontrol"], now: NOW }, fast);
    expect(one.note).toMatch(/r\/pestcontrol couldn't be read just now/);
  });

  it("reads a thread and its comments without the moderator bot, from Reddit or the archive", async () => {
    const comments = [
      { kind: "t1", data: { author: "AutoModerator", body: "Rules.", created_utc: utc("2026-12-05"), score: 1 } },
      { kind: "t1", data: { author: "pro", body: "Check where the gas line enters.", created_utc: utc("2026-12-05"), score: 4, replies: { data: { children: [{ kind: "t1", data: { author: "op", body: "Thanks, will do.", created_utc: utc("2026-12-06"), score: 1 } }] } } } },
    ];
    const direct = web([["https://www.reddit.com/comments/th1x9.json", [{ data: { children: [{ kind: "t3", data: post("th1x9", "2026-12-05", "Mice under the sink") }] } }, { data: { children: comments } }]]]);
    const r = await readThread(direct.f, { url: "https://www.reddit.com/r/pestcontrol/comments/th1x9/mice_under_the_sink/", now: NOW }, fast);
    expect(r.items?.comments.map((c) => [c.author, c.depth])).toEqual([["pro", 0], ["op", 1]]);
    expect(threadWords(r)).toMatch(/- u\/pro \(2026-12-05\): Check where the gas line enters\.\n {2}- u\/op/);
    const archived = web([
      ["https://arctic-shift.photon-reddit.com/api/posts/ids", { data: [post("th1x9", "2026-12-05", "Mice under the sink")] }],
      ["https://arctic-shift.photon-reddit.com/api/comments/tree", { data: comments }],
    ]);
    const a = await readThread(archived.f, { url: "th1x9", now: NOW }, fast);
    expect(a.source).toMatch(/Arctic Shift/);
    expect(a.items?.comments).toHaveLength(2);
  });

  it("marks a thread older than the cut so nobody answers it", async () => {
    const { f } = web([["https://arctic-shift.photon-reddit.com/api/posts/ids", { data: [post("ol1d9", "2026-03-01", "Old mice")] }]]);
    const r = await readThread(f, { url: "ol1d9", now: NOW }, fast);
    expect(r.items?.old).toBe(true);
    expect(threadWords(r)).toMatch(/older than the last 60 days: don't answer it/);
  });

  it("knows a subreddit and a thread id however they're written", () => {
    expect(["pestcontrol", "r/pestcontrol", "/r/pestcontrol/"].map(subOf)).toEqual(["pestcontrol", "pestcontrol", "pestcontrol"]);
    expect(threadId("https://old.reddit.com/r/pestcontrol/comments/1ye2kqh/cant_catch/")).toBe("1ye2kqh");
    expect(threadId("t3_1ye2kqh")).toBe("1ye2kqh");
    expect(threadId("not a link")).toBeNull();
  });
});
