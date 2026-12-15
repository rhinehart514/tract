// The first touch (docs/done.md steps 5 and 7): a reply to someone nobody has told anything yet. It is a
// short quote of what they said, or a pointer to it, and one question: no link, no pitch, no ref. Into a
// community it also needs that community's self-promotion rule, read and quoted with the day; at most
// five go into one community a day, counted from what was delivered; none goes cold into the product's
// own repo; and a community that removed a post, flagged one or asked "is this a bot?" is paused until
// the person resumes it. Pure: the app, the server and the CLI read the same verdict.

import { sharesWords } from "./claimtext.ts";
import { COMMUNITY_RULES, type CommunityRule } from "./distribution.ts";
import { dayWords } from "./outcomes.ts";
import type { Check } from "./types.ts";

// At most this many first touches into one community a day.
export const FIRST_TOUCH_CAP = 5;
// Over this many words it isn't a short quote and a question any more.
export const FIRST_TOUCH_WORDS = 60;

// The checks no reason gets past: a person fixes the words or waits (the cap, a pause), never overrides.
// A branch's prediction comes before its first touch (step 3): nothing goes out that nothing can be checked against.
export const GUARDRAILS: ReadonlySet<string> = new Set(["community_rules", "first_touch_cap", "own_community", "community_paused", "branch_prediction"]);

export interface Community {
  // Stable id: "reddit.com/r/selfhosted", "github.com/acme/widget", "news.ycombinator.com".
  id: string;
  // What a person calls it: "r/selfhosted", "acme/widget's issues", "Hacker News".
  label: string;
  kind: "subreddit" | "github" | "forum" | "discord";
}

// Places where a reply goes to one person's own feed, not into a community with rules of its own.
const FEEDS = /(^|\.)(x\.com|twitter\.com|bsky\.app|linkedin\.com|threads\.net|facebook\.com|instagram\.com|mastodon\.social|mail\.google\.com|youtube\.com|medium\.com|substack\.com)$/;
const FORUMS: Record<string, string> = { "news.ycombinator.com": "Hacker News", "lobste.rs": "Lobsters", "www.indiehackers.com": "Indie Hackers", "indiehackers.com": "Indie Hackers", "dev.to": "DEV" };

// The community a find came from, by its link: a subreddit, a GitHub repo's issues or discussions, a
// Discord server, a forum. Null for a person's own feed (X, Bluesky), an email, or no link.
export const communityOf = (url: string | null | undefined): Community | null => {
  let u: URL;
  try {
    u = new URL(url ?? "");
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);
  if (/(^|\.)reddit\.com$/.test(host) || host === "redd.it") {
    const sub = parts[0]?.toLowerCase() === "r" ? parts[1] : undefined;
    return sub ? { id: `reddit.com/r/${sub.toLowerCase()}`, label: `r/${sub}`, kind: "subreddit" } : null;
  }
  if (host === "github.com") {
    const [owner, repo] = parts;
    return owner && repo ? { id: `github.com/${owner.toLowerCase()}/${repo.toLowerCase().replace(/\.git$/, "")}`, label: `${owner}/${repo}'s issues`, kind: "github" } : null;
  }
  if (host === "discord.com" || host === "discordapp.com") {
    const guild = parts[0] === "channels" ? parts[1] : undefined;
    return guild && guild !== "@me" ? { id: `discord.com/${guild}`, label: `the Discord server ${guild}`, kind: "discord" } : null;
  }
  if (FEEDS.test(host)) return null;
  const forum = FORUMS[host];
  if (forum) return { id: host.replace(/^www\./, ""), label: forum, kind: "forum" };
  // A Discourse or other forum: its own host, or a /t/ or /forum/ path.
  if (/^(forum|forums|community|discuss|discourse)\./.test(host) || parts[0] === "t" || parts[0] === "forum" || parts[0] === "forums") return { id: host.replace(/^www\./, ""), label: host.replace(/^www\./, ""), kind: "forum" };
  return null;
};

// The repo a git remote points at, as a community id: "git@github.com:acme/widget.git" and
// "https://github.com/acme/widget" are both "github.com/acme/widget". Null for anything else.
export const remoteCommunity = (remote: string | null | undefined): string | null => {
  const r = (remote ?? "").trim();
  const m = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https?:\/\/(?:[^@/]+@)?github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(r);
  return m?.[1] && m[2] ? `github.com/${m[1].toLowerCase()}/${m[2].toLowerCase()}` : null;
};

// ---- Who has been told ----

export interface TouchCopy {
  id: string;
  to: string | null;
  replies: number[];
  delivered: { on: string } | null;
  items: { to: string | null; delivered: { on: string } | null }[];
}
export interface TouchSignal {
  id: number;
  entityId: number | null;
  evidence: string;
  sourceUrl: string | null;
}

const address = (s: string | null | undefined): string | null => /[^\s<>@"]+@[^\s<>@"]+\.[^\s<>@"]+/.exec(s ?? "")?.[0].toLowerCase() ?? null;

// Who a piece of copy reaches: the people (or, with no person behind a find, the find itself) it answers,
// and whoever its address or its items' addresses name.
const reached = (c: Pick<TouchCopy, "to" | "replies">, signals: Map<number, TouchSignal>, byEmail: Map<string, number>, items: (string | null)[] = []): Set<string> => {
  const who = new Set<string>();
  for (const id of c.replies) {
    const s = signals.get(id);
    who.add(s?.entityId != null ? `e:${s.entityId}` : `s:${id}`);
  }
  for (const a of [c.to, ...items]) {
    const e = byEmail.get(address(a) ?? "");
    if (e !== undefined) who.add(`e:${e}`);
  }
  return who;
};

// Whether a reply is a first touch: it answers someone, and no other copy reached any of them before it
// (before it went, once it has). Copy that isn't a reply is never a first touch here.
export const isFirstTouch = (a: TouchCopy, copy: TouchCopy[], signals: TouchSignal[], people: { id: number; email: string | null }[] = []): boolean => {
  if (!a.replies.length) return false;
  const sig = new Map(signals.map((s) => [s.id, s]));
  const byEmail = new Map(people.flatMap((p) => (address(p.email) ? [[address(p.email) as string, p.id] as const] : [])));
  const mine = reached(a, sig, byEmail);
  const before = (on: string) => !a.delivered || on < a.delivered.on;
  for (const c of copy) {
    if (c.id === a.id) continue;
    const told = [...(c.delivered && before(c.delivered.on) ? reached(c, sig, byEmail) : []), ...c.items.flatMap((i) => (i.delivered && before(i.delivered.on) ? [...reached({ to: i.to, replies: [] }, sig, byEmail)] : []))];
    if (told.some((w) => mine.has(w))) return false;
  }
  return true;
};

// The community a reply goes into: where the first find it answers came from.
export const communityOfCopy = (a: Pick<TouchCopy, "replies">, signals: TouchSignal[]): Community | null => {
  for (const id of a.replies) {
    const c = communityOf(signals.find((s) => s.id === id)?.sourceUrl);
    if (c) return c;
  }
  return null;
};

// First touches delivered on one day, per community: replies that were first touches when they went.
// `day` reads a delivery's time as a local day (localDay). `except`: the copy being checked.
export const firstTouchesOn = (on: string, day: (iso: string) => string, copy: TouchCopy[], signals: TouchSignal[], people: { id: number; email: string | null }[] = [], except?: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const c of copy) {
    if (c.id === except || !c.delivered || day(c.delivered.on) !== on || !isFirstTouch(c, copy, signals, people)) continue;
    const at = communityOfCopy(c, signals);
    if (at) out[at.id] = (out[at.id] ?? 0) + 1;
  }
  return out;
};

// ---- Pauses ----

// Results a person records by hand that pause a community (src/core/outcomes.ts).
export const PAUSE_KINDS = ["removed", "flagged", "bot_question"] as const;
export type PauseKind = (typeof PAUSE_KINDS)[number];
export const PAUSE_WORDS: Record<PauseKind, string> = { removed: "a post was removed", flagged: "a post was flagged", bot_question: "someone asked “is this a bot?”" };
export const isPauseKind = (k: string): k is PauseKind => (PAUSE_KINDS as readonly string[]).includes(k);

export interface Pause {
  community: string;
  kind: PauseKind;
  // The day it happened, and when it was recorded (a resume after that lifts it).
  on: string;
  at: string;
}

// Each community's pause still in force: its latest pause recorded after its latest resume.
export const pausesInForce = (pauses: Pause[], resumes: { community: string; at: string }[]): Map<string, Pause> => {
  const resumed = new Map<string, string>();
  for (const r of resumes) if ((resumed.get(r.community) ?? "") < r.at) resumed.set(r.community, r.at);
  const out = new Map<string, Pause>();
  for (const p of pauses) {
    if (p.at <= (resumed.get(p.community) ?? "")) continue;
    const was = out.get(p.community);
    if (!was || was.at < p.at) out.set(p.community, p);
  }
  return out;
};

// ---- The checks ----

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;
const LINK = /https?:\/\/|\bwww\.|\b[a-z0-9-]+\.(com|io|dev|app|ai|co|net|org|so|sh)\b/i;
// Pointing at what they said without quoting it.
const POINTS = /\b(you (said|mentioned|wrote|asked|posted|described|noted)|your (post|comment|question|issue|thread|point)|you're (asking|saying)|when you say)\b/i;
// What a pitch sounds like: what you made, and asking them to try or buy it.
const PITCH = /\b((i|we)('ve| have)? (built|made|launched|created|shipped|wrote|written)|(i'm|i am|we're|we are) (building|making|launching)|check (it |this )?out|sign up|try (it|my|our|this)|free trial|(my|our) (tool|app|product|startup|platform|saas|service)|discount|promo code|pricing)\b/i;

// Why the words aren't a first touch yet, in plain words; empty when they are.
// The words outside quotes: what they said, quoted, may ask its own question or name a tool.
const unquoted = (s: string): string => s.replace(/“[^”]*”|"[^"\n]*"|^>.*$/gm, " ");

export const firstTouchFaults = (body: string, theirWords: string[], productNames: string[] = []): string[] => {
  const faults: string[] = [];
  const mine = unquoted(body);
  if (/[?&]ref=/i.test(body)) faults.push("it carries a ref");
  else if (LINK.test(mine)) faults.push("it has a link");
  const pitch = PITCH.exec(mine)?.[0] ?? productNames.map((n) => n.trim()).find((n) => n.length > 2 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(mine));
  if (pitch) faults.push(`it pitches (“${pitch}”)`);
  const asks = count(mine, /\?/g);
  if (asks === 0) faults.push("it asks nothing: end on one question");
  else if (asks > 1) faults.push(`it asks ${asks} questions: keep one`);
  const said = theirWords.filter((w) => w.trim());
  if (said.length && !sharesWords(body, said) && !POINTS.test(body)) faults.push("it doesn't quote or point to what they said");
  const words = count(body, /\S+/g);
  if (words > FIRST_TOUCH_WORDS) faults.push(`${words} words: a quote and a question fit in ${FIRST_TOUCH_WORDS}`);
  return faults;
};

// ---- Quoting them word for word ----

// A run of their words, as the reply quotes it and as they wrote it, from just before the first word
// that differs to just after the last. `theirs` is null when nothing they wrote is close.
export interface QuoteDiff {
  quoted: string;
  theirs: string | null;
}

const wordsOf = (s: string): string[] => s.split(/\s+/).filter((w) => keyOf(w));
const keyOf = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
// Words changed, added or dropped to turn one run into the other.
const edits = (a: string[], b: string[]): number => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (const [i, x] of a.entries()) {
    const row = [i + 1];
    for (let j = 0; j < b.length; j++) row.push(Math.min((prev[j + 1] ?? 0) + 1, (row[j] ?? 0) + 1, (prev[j] ?? 0) + (x === b[j] ? 0 : 1)));
    prev = row;
  }
  return prev[b.length] ?? 0;
};
// Quotes in the reply long enough to be their words ("the attic" is, "hi" isn't), trimmed of a cut
// at either end.
const quotesIn = (body: string): string[] =>
  [...body.matchAll(/[“"]([^”"\n]{6,})[”"]/g)].map((m) => (m[1] ?? "").replace(/^\s*(…|\.\.\.)\s*|\s*(…|\.\.\.)\s*$/g, "").trim()).filter((q) => wordsOf(q).length >= 2);

// The first quote in the reply that isn't a run of their exact words (cut only at its start or end),
// with the closest run of what they wrote. Null when every quote is theirs, or there is none.
export const quoteDiff = (body: string, theirWords: string[]): QuoteDiff | null => {
  const said = theirWords.filter((w) => w.trim());
  if (!said.length) return null;
  const flat = (s: string) => wordsOf(s).map(keyOf).join(" ");
  for (const q of quotesIn(body)) {
    if (said.some((t) => ` ${flat(t)} `.includes(` ${flat(q)} `))) continue;
    const qw = wordsOf(q);
    const qk = qw.map(keyOf);
    // The window of their words nearest the quote: fewest words changed, then closest in length.
    let best: { words: string[]; from: number; to: number; dist: number; skew: number } | null = null;
    for (const t of said) {
      const tw = wordsOf(t);
      const tk = tw.map(keyOf);
      for (let from = 0; from < tk.length; from++)
        for (let len = Math.max(1, qk.length - 3); len <= qk.length + 3 && from + len <= tk.length; len++) {
          const dist = edits(qk, tk.slice(from, from + len));
          const skew = Math.abs(len - qk.length);
          if (!best || dist < best.dist || (dist === best.dist && skew < best.skew)) best = { words: tw, from, to: from + len, dist, skew };
        }
    }
    // Most of it changed: it isn't a slip in quoting them, it's words they never wrote.
    if (!best || best.dist * 2 > qk.length) return { quoted: q, theirs: null };
    const tw = best.words.slice(best.from, best.to);
    const tk = tw.map(keyOf);
    let pre = 0;
    while (pre < qk.length && pre < tk.length && qk[pre] === tk[pre]) pre++;
    let suf = 0;
    while (suf < qk.length - pre && suf < tk.length - pre && qk[qk.length - 1 - suf] === tk[tk.length - 1 - suf]) suf++;
    // A word of context before what differs, and up to three after.
    const head = Math.max(0, pre - 1);
    const tail = Math.max(0, suf - 3);
    const cut = (w: string[], start: number, end: number, before: boolean, after: boolean) => `${before ? "…" : ""}${w.slice(start, w.length - end).join(" ").replace(/[.,;:!?]+$/, "")}${after ? "…" : ""}`;
    return {
      quoted: cut(qw, head, tail, head > 0, tail > 0),
      theirs: cut(tw, head, tail, head > 0 || best.from > 0, tail > 0 || best.to < best.words.length),
    };
  }
  return null;
};

// The reply with its first slipped quote put back in their exact words, or null when every quote is
// theirs, or one is too far from anything they wrote to be a slip. Their run replaces the quote between
// its marks; a capital it opened with stays.
export const quoteFix = (body: string, theirWords: string[]): string | null => {
  const said = theirWords.filter((w) => w.trim());
  if (!said.length) return null;
  const flat = (s: string) => wordsOf(s).map(keyOf).join(" ");
  for (const q of quotesIn(body)) {
    if (said.some((t) => ` ${flat(t)} `.includes(` ${flat(q)} `))) continue;
    const qk = wordsOf(q).map(keyOf);
    let best: { words: string[]; from: number; to: number; dist: number; skew: number } | null = null;
    for (const t of said) {
      const tw = wordsOf(t);
      const tk = tw.map(keyOf);
      for (let from = 0; from < tk.length; from++)
        for (let len = Math.max(1, qk.length - 3); len <= qk.length + 3 && from + len <= tk.length; len++) {
          const dist = edits(qk, tk.slice(from, from + len));
          const skew = Math.abs(len - qk.length);
          if (!best || dist < best.dist || (dist === best.dist && skew < best.skew)) best = { words: tw, from, to: from + len, dist, skew };
        }
    }
    if (!best || best.dist * 2 > qk.length) return null;
    let exact = best.words.slice(best.from, best.to).join(" ").replace(/[.,;:!?]+$/, "");
    if (/^\p{Lu}/u.test(q)) exact = exact.charAt(0).toUpperCase() + exact.slice(1);
    const at = body.indexOf(q);
    return at < 0 ? null : body.slice(0, at) + exact + body.slice(at + q.length);
  }
  return null;
};

// The note beside a reply whose quote isn't theirs word for word, in their words and yours.
export const quoteDiffWords = (d: QuoteDiff): string => (d.theirs ? `You quoted “${d.quoted}”. They wrote “${d.theirs}”.` : `You quoted “${d.quoted}”, which isn't in what they wrote.`);

export interface FirstTouchContext {
  body: string;
  // What the people it answers said.
  theirWords: string[];
  // The product's own names: saying them in a first touch is a pitch.
  productNames: string[];
  community: Community | null;
  // Rules recorded on this machine, newest first; the index's come after.
  rules: CommunityRule[];
  // First touches delivered today, by community id, not counting this one.
  today: Record<string, number>;
  // The product's own repo as a community id (from its git remote), when it has one.
  own: string | null;
  pauses: Map<string, Pause>;
  // The branch it goes out on, by name, when that branch has no prediction yet. Null on main, or with one.
  unpredicted?: string | null;
}

export const ruleFor = (community: string, recorded: CommunityRule[]): CommunityRule | null => recorded.find((r) => r.community === community) ?? COMMUNITY_RULES.find((r) => r.community === community) ?? null;

export const firstTouchChecks = (c: FirstTouchContext): Check[] => {
  const faults = firstTouchFaults(c.body, c.theirWords, c.productNames);
  // A quote that isn't their exact words is a warning, not a fault: the person fixes it or keeps it.
  const off = quoteDiff(c.body, c.theirWords);
  const said = [...faults, ...(off ? [`the quote isn't word for word. ${quoteDiffWords(off)}`] : [])];
  const checks: Check[] = [
    {
      id: "first_touch",
      label: "First touch: their words and one question",
      value: said.length ? said.join("; ") : "yes",
      ok: said.length === 0,
      hint: "Nobody has told them anything yet. Quote what they said, copied exactly, or point to it, and ask one question. The link and the pitch wait until they answer.",
      hard: faults.length > 0 || !off,
    },
  ];
  if (c.unpredicted)
    checks.push({ id: "branch_prediction", label: "The branch's prediction", value: `${c.unpredicted} has no prediction yet: write the prediction first`, ok: false, hint: "Say what you expect back before anyone hears from you: a number, a count of whom, a date. Then every reply is a check against it.", hard: true });
  const at = c.community;
  if (!at) return checks;
  const paused = c.pauses.get(at.id);
  if (paused)
    checks.push({ id: "community_paused", label: at.label, value: `Paused: ${PAUSE_WORDS[paused.kind]} on ${dayWords(paused.on)}`, ok: false, hint: "No first touch goes there until you resume it.", hard: true, community: at.id });
  if (c.own && c.own === at.id)
    checks.push({ id: "own_community", label: "Not in your own repo", value: `${at.label} are your own product's`, ok: false, hint: "People there came to your project already: answer them as its maintainer, not with a cold first touch.", hard: true, community: at.id });
  const rule = ruleFor(at.id, c.rules);
  checks.push(
    rule
      ? { id: "community_rules", label: `${at.label}'s rules`, value: `read ${dayWords(rule.checkedAt)}: “${rule.quote}”`, ok: true, hint: rule.source, hard: true, community: at.id }
      : { id: "community_rules", label: `${at.label}'s rules`, value: `Tract hasn't read ${at.label}'s rules yet`, ok: false, hint: "Ask Claude to read its rules on self-promotion and record them, then check again.", hard: true, community: at.id },
  );
  const n = c.today[at.id] ?? 0;
  if (n >= FIRST_TOUCH_CAP) checks.push({ id: "first_touch_cap", label: "First touches today", value: `${n} first touches in ${at.label} today; the next can go tomorrow`, ok: false, hint: `At most ${FIRST_TOUCH_CAP} a day into one community, so it doesn't read as a campaign.`, hard: true, community: at.id });
  return checks;
};
