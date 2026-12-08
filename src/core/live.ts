// Results come back on their own (docs/explorations/next-results-and-first-board.md, part 1). Pure: when a
// piece of copy went live, how often its results are read, when a race is called, which post or channel
// brought sign-ups, and progress on the bet across the portfolio. The server, the schedule, the morning
// digest and the app all read the same answers through these.
//
// Going live: a person presses "It's live" (the stamp, src/canvas/live.ts), a pull request Tract opened
// for the copy merges, or a post or email is marked as sent. Whichever came first is when its results
// start counting. Tract never puts anything out itself.

import type { FrameId } from "./distribution.ts";
import { atMs, dayWords, kindWords, totalsOf, type Outcome, type OutcomeKind, type Totals } from "./outcomes.ts";
import { chanceBest, LEAD_AT, roughly, visitsNeeded, type RaceView } from "./race.ts";
import { tagUrl } from "./ref.ts";
import type { Asset, AssetKind, GateItem } from "./types.ts";

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

// ------------------------------------------------------------------ going live

// A person's "It's live", or a shipped pull request waiting to merge (since null until it does).
export interface LiveStamp {
  asset: string;
  since: string | null;
  by: "you" | "merged";
  // The pull request a ship opened for it: it goes live by itself when that merges.
  pr: string | null;
}

// When a piece of copy went live, or null while it hasn't. The earliest word wins: a stamp, a merged
// pull request Tract opened for it, or a post or email marked as sent.
export const liveSince = (a: Pick<Asset, "delivered" | "pr">, stamp?: Pick<LiveStamp, "since"> | null): string | null => {
  const merged = a.pr?.state === "merged" ? (a.pr.ended ?? null) : null;
  const all = [stamp?.since ?? null, merged, a.delivered?.on ?? null].filter((x): x is string => Boolean(x));
  return all.sort()[0] ?? null;
};

// "Live since today", "Live since yesterday", "Live since Tuesday" (within the week), else "Live since Dec 2".
export const liveWords = (since: string, now: number): string => {
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const d = Math.round((Date.parse(day(now)) - Date.parse(since.slice(0, 10))) / DAY_MS);
  if (d <= 0) return "Live since today";
  if (d === 1) return "Live since yesterday";
  if (d < 7) return `Live since ${new Date(`${since.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}`;
  return `Live since ${dayWords(since)}`;
};

// Where a piece of copy goes, in a person's words: by the frame its card draws it in, else by its kind.
const FRAME_PLACE: Partial<Record<FrameId, string>> = {
  "hero-desktop": "The homepage",
  "hero-mobile": "The homepage, on a phone",
  "email-inbox": "An email",
  "email-open": "An email",
  "x-post": "A post on X",
  "bluesky-post": "A post on Bluesky",
  "linkedin-post": "A post on LinkedIn",
  "reddit-post": "A post on Reddit",
  "video-script": "A short video",
  listing: "A directory listing",
  "search-result": "A page in search results",
  "link-card": "A shared link",
  onboarding: "The first screen after sign-up",
  "ai-answer": "An AI answer",
};
export const whereItGoes = (kind: AssetKind, frame?: FrameId | null): string => (frame && FRAME_PLACE[frame]) || (kind === "hero" ? "The homepage" : kind === "post" ? "A post" : kind === "email" ? "An email" : kind === "pricing" ? "The pricing page" : kind === "changelog" ? "The changelog" : "A page");

// The links in copy, each with its ref on it (core/ref.ts tagUrl: ?ref=, or client_reference_id on a Stripe
// Payment Link): what a person copies to put the words out.
export const linksIn = (body: string): string[] => [...new Set([...body.matchAll(/https?:\/\/[^\s)>\]<"'`]+/g)].map((m) => m[0].replace(/[.,;:!?]+$/, "")))];
export const taggedLinks = (body: string, ref: string): string[] => linksIn(body).map((u) => tagUrl(u, ref));

// ------------------------------------------------------------------ how often results are read

// For the first hour after anything goes live, results are read every few minutes, so the first visit
// shows the same hour (docs/explorations/go-wide.md, 2); then every hour for the first two days; then
// once a day. The daily spend limit stays: every read is still held to it (src/canvas/schedule.ts pullNow).
export const FAST_HOURS = 48;
export const FIRST_HOUR_MS = HOUR_MS;
export const FIRST_HOUR_EVERY_MS = 5 * 60_000;
// A little slack so a tick that lands a few seconds early still reads.
const SLACK_MS = 5 * 60_000;
const FIRST_SLACK_MS = 30_000;

export type Cadence = "minutes" | "hour" | "day";
// The newest live time among a product's copy, in ms, or null when nothing is live.
export const newestLive = (sinces: (string | null | undefined)[]): number | null => {
  const ms = sinces.flatMap((s) => (s ? [atMs(s)] : [])).filter((t) => !Number.isNaN(t));
  return ms.length ? Math.max(...ms) : null;
};
export const cadenceOf = (lastLive: number | null, now: number): Cadence => {
  if (lastLive === null || now < lastLive) return "day";
  const since = now - lastLive;
  return since < FIRST_HOUR_MS ? "minutes" : since < FAST_HOURS * HOUR_MS ? "hour" : "day";
};
// Due when nothing was ever tried, or the last try (worked or not) is five minutes old in the first hour
// after something went live, an hour old in the first two days, else a day old. `slow`: the first hour's
// reads already spent half the day's limit, so the rest of the hour reads hourly.
export const readDue = (lastAt: string | null, now: number, lastLive: number | null = null, slow = false): boolean => {
  if (!lastAt) return true;
  const since = now - atMs(lastAt);
  const c = cadenceOf(lastLive, now);
  if (c === "minutes" && !slow) return since >= FIRST_HOUR_EVERY_MS - FIRST_SLACK_MS;
  return c === "day" ? since >= DAY_MS : since >= HOUR_MS - SLACK_MS;
};
// How often the reads run now, in a person's words ("every 5 minutes for the first hour").
export const cadenceWords = (c: Cadence): string => (c === "minutes" ? `every ${FIRST_HOUR_EVERY_MS / 60_000} minutes for the first hour` : c === "hour" ? "every hour for two days" : "once a day");

// ------------------------------------------------------------------ the call, when it's made

// After this many days live without a clear winner, home asks anyway.
export const DECIDE_AFTER_DAYS = 14;
// "Not yet" puts the call away for this many days.
export const LATER_DAYS = 7;

export interface KeepCall {
  race: string;
  name: string;
  arm: string;
  // Why it's asked: one version is clearly ahead, or the race has run long enough.
  why: "leads" | "time";
  // How many times the other's sign-ups per visit, when both have a rate to compare.
  ratio: number | null;
  title: string;
  sub: string;
}

const times = (r: number): string => (r >= 10 ? `${Math.round(r)}×` : `${(Math.round(r * 10) / 10).toFixed(1)}×`);
const thousands = (n: number) => n.toLocaleString("en-US");

// The race's call, when one is due: one version 95% likely the better one, or DECIDE_AFTER_DAYS since its
// copy went live with no clear winner. Null before anything in it is live.
export const keepCallOf = (race: RaceView, liveFrom: string | null, now: number): KeepCall | null => {
  if (!liveFrom || race.arms.length < 2) return null;
  const days = Math.floor((now - Date.parse(liveFrom)) / DAY_MS);
  const leads = race.verdict.says === "leads";
  if (!leads && days < DECIDE_AFTER_DAYS) return null;
  const ranked = [...race.arms].sort((a, b) => b.best - a.best || (b.rate ?? 0) - (a.rate ?? 0));
  const top = ranked[0];
  const next = ranked[1];
  if (!top || !next) return null;
  const success = race.success[0] ?? "signup";
  const word = kindWords(success, 2).replace(/^2 /, "");
  const ratio = top.rate !== null && next.rate !== null && next.rate > 0 ? top.rate / next.rate : null;
  const vs = `${top.arm} ${kindWords(success, top.n)} from ${thousands(top.of)} visits, ${next.arm} ${kindWords(success, next.n)} from ${thousands(next.of)}.`;
  if (leads) {
    const headline = ratio !== null ? `${top.arm} got ${times(ratio)} the ${word} per visit.` : `${top.arm} got ${kindWords(success, top.n)}, ${next.arm} none.`;
    return { race: race.race, name: race.name, arm: top.arm, why: "leads", ratio, title: `${headline} Keep ${top.arm}?`, sub: `${Math.min(99, Math.floor(top.best * 100))}% likely the better one. ${vs}` };
  }
  const more = visitsNeeded(top, next);
  return {
    race: race.race,
    name: race.name,
    arm: top.arm,
    why: "time",
    ratio,
    title: `${days} days and no clear winner. Keep ${top.arm}?`,
    sub: `${vs} ${more !== null ? `Calling it would take about ${roughly(more)} more visits.` : "Too few visits to call."} Keeping one ends the race; the other's copy comes off the board.`,
  };
};

// The decision on home and in the product's Inbox, person-only: Keep runs the race's Keep, Not yet waits.
export const keepItem = (c: KeepCall): GateItem => ({ id: `keep-${c.race}`, kind: "keep", title: c.title, sub: c.sub, ref: { card: c.race, race: c.race, arm: c.arm } });

// ------------------------------------------------------------------ which post or channel brought sign-ups

// Headline races between two versions rarely finish on small traffic: moving 2% to 3% takes about 7,600
// visits (.product/audit/market.md). Posts and channels differ far more (often 10×), so the main
// comparison is across the copy that went out: by channel, then by post. Same beta-binomial model.

export interface ChannelIn {
  asset: string;
  title: string;
  kind: AssetKind;
  frame?: FrameId | null;
  live: boolean;
}
export interface ChannelRow {
  channel: string;
  label: string;
  copy: { asset: string; title: string; n: number; of: number }[];
  // Successes (sign-ups by default) and visits, summed over its copy.
  n: number;
  of: number;
  rate: number | null;
  // The chance its sign-ups per visit are the best of the channels.
  best: number;
}
export interface ChannelComparison {
  rows: ChannelRow[];
  success: OutcomeKind;
  // One plain line: "Posts on X brought 31 sign-ups, 10× the email's 3 · X ahead, 98%".
  says: string | null;
  leader: string | null;
}

// A copy's channel: by the frame its card draws it in (posts on X and on Bluesky are different channels),
// else by its kind.
const FRAME_CHANNEL: Record<FrameId, string> = {
  "hero-desktop": "Homepage",
  "hero-mobile": "Homepage",
  "email-inbox": "Email",
  "email-open": "Email",
  "x-post": "Posts on X",
  "bluesky-post": "Posts on Bluesky",
  "linkedin-post": "Posts on LinkedIn",
  "reddit-post": "Posts on Reddit",
  "video-script": "Short videos",
  listing: "Listings",
  "search-result": "Pages",
  "link-card": "Shared links",
  onboarding: "Onboarding",
  "ai-answer": "AI answers",
};
const KIND_CHANNEL: Record<AssetKind, string> = { hero: "Homepage", pricing: "Pricing", page: "Pages", post: "Posts", email: "Email", changelog: "Changelog" };
export const channelOf = (c: Pick<ChannelIn, "kind" | "frame">): { channel: string; label: string } => {
  const label = c.frame ? FRAME_CHANNEL[c.frame] : KIND_CHANNEL[c.kind];
  return { channel: label.toLowerCase(), label };
};

// `group`: what a piece of copy counts toward, its channel by default; the kinds of customer group by the
// frame each piece sits in (core/wide.ts compareCustomers).
export const compareChannels = (copy: ChannelIn[], results: Record<string, Totals>, success: OutcomeKind = "signup", group: (c: ChannelIn) => { channel: string; label: string } = channelOf): ChannelComparison => {
  const by = new Map<string, ChannelRow>();
  for (const c of copy) {
    const t = results[c.asset];
    if (!c.live && !t) continue;
    const { channel, label } = group(c);
    const row = by.get(channel) ?? { channel, label, copy: [], n: 0, of: 0, rate: null, best: 0 };
    const n = t?.n[success] ?? 0;
    const of = t?.n.visit ?? 0;
    row.copy.push({ asset: c.asset, title: c.title, n, of });
    row.n += n;
    row.of += of;
    by.set(channel, row);
  }
  const rows = [...by.values()].map((r) => ({ ...r, rate: r.of > 0 ? r.n / r.of : null, copy: r.copy.sort((a, b) => b.n - a.n || b.of - a.of) }));
  // Only channels with visits have a rate to compare; one with sign-ups but no visits still ranks by count.
  const rated = rows.filter((r) => r.of > 0);
  const best = chanceBest(rated.map((r) => ({ n: Math.min(r.n, r.of), of: r.of })));
  rated.forEach((r, i) => (r.best = best[i] ?? 0));
  rows.sort((a, b) => b.n - a.n || b.of - a.of);
  const [top, next] = rows;
  const word = kindWords(success, 2).replace(/^2 /, "");
  // Quiet until something came back; then honest that nothing brought any yet.
  if (!top || !top.n) return { rows, success, says: rows.some((r) => r.of > 0) ? `Nothing has brought ${word} yet` : null, leader: null };
  const vs = next ? (next.n ? `, ${times(top.n / next.n)} ${next.label.toLowerCase()}'s ${next.n}` : `; ${next.label.toLowerCase()} none yet`) : "";
  const lead = rated.length > 1 && top.best > LEAD_AT ? top : null;
  const more = rated.length > 1 && !lead && next ? visitsNeeded(top, next) : null;
  const call = rated.length < 2 ? "" : lead ? ` · ${lead.label} ahead, ${Math.min(99, Math.floor(lead.best * 100))}%` : more !== null && more > 0 ? ` · too few visits to call: about ${roughly(more)} more needed` : "";
  return { rows, success, says: `${top.label} brought ${kindWords(success, top.n)}${vs}${call}`, leader: lead?.channel ?? null };
};

// ------------------------------------------------------------------ progress on the bet

// "1 of 3 products has results tied to its links."
export const progressWords = (withResults: number, of: number): string => `${withResults} of ${of} ${of === 1 ? "product" : "products"} ${withResults === 1 ? "has results tied to its links" : "have results tied to their links"}`;
// What came back in the last seven days, in one line ("31 visits · 4 sign-ups this week"), or null.
export const weekLine = (outcomes: Pick<Outcome, "kind" | "value" | "currency" | "observedAt" | "asset">[], now: number): string | null => {
  const from = new Date(now - 7 * DAY_MS).toISOString().slice(0, 10);
  const week = outcomes.filter((o) => o.asset && o.observedAt.slice(0, 10) >= from);
  const t = totalsOf(week);
  if (!t.outcomes) return null;
  const parts: string[] = [];
  for (const k of Object.keys(t.n) as OutcomeKind[]) {
    if (k === "payment" && Object.keys(t.money).length) continue;
    if (t.n[k]) parts.push(kindWords(k, t.n[k]));
  }
  for (const [cur, v] of Object.entries(t.money)) parts.push(`${cur === "USD" ? "$" : ""}${v.toLocaleString("en-US")}${cur === "USD" ? "" : ` ${cur}`}`);
  return `${parts.join(" · ")} this week`;
};

// ------------------------------------------------------------------ the scoreboard

// Whether this is working, in one line (docs/explorations/go-wide.md, item 8): new revenue traced to links
// this month, and how much of it each hour of the person's approving earned. The hours come from the yes
// log (src/truth/yeses.ts): a yes takes about a minute, and yeses closer than ten minutes apart are one
// sitting, timed from its first to its last.
export const YES_MINUTES = 1;
export const SITTING_GAP_MINUTES = 10;

export const approvingMinutes = (ats: string[]): number => {
  const ts = ats.map((a) => Date.parse(a)).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b);
  let minutes = 0;
  let start: number | null = null;
  let last: number | null = null;
  for (const t of ts) {
    if (last !== null && t - last <= SITTING_GAP_MINUTES * 60_000) {
      last = t;
      continue;
    }
    if (start !== null && last !== null) minutes += (last - start) / 60_000 + YES_MINUTES;
    start = t;
    last = t;
  }
  if (start !== null && last !== null) minutes += (last - start) / 60_000 + YES_MINUTES;
  return minutes;
};

export interface Scoreboard {
  month: string;
  // Money by currency, from payments that came back by ref this month.
  revenue: Record<string, number>;
  minutes: number;
  // Revenue in its main currency per hour of approving, or null with no revenue or no time.
  perHour: number | null;
  says: string;
  sub: string;
}

const money = (cur: string, v: number): string => (cur === "USD" ? `$${Math.round(v).toLocaleString("en-US")}` : `${Math.round(v).toLocaleString("en-US")} ${cur}`);
const timeWords = (m: number): string => {
  if (m < 60) return `${Math.max(1, Math.round(m))} ${Math.round(m) <= 1 ? "minute" : "minutes"}`;
  const h = Math.round(m / 6) / 10;
  return `${h.toLocaleString("en-US")} ${h === 1 ? "hour" : "hours"}`;
};

// Every product's results and yeses, this month: revenue is payments with an amount that came back by
// ref; the time is the person's own yeses (said in the app or at a terminal), not Tract's.
export const scoreboardOf = (outcomes: Pick<Outcome, "kind" | "value" | "currency" | "observedAt" | "asset">[], yeses: { at: string; by: string }[], now: number): Scoreboard => {
  const month = new Date(now).toISOString().slice(0, 7);
  const traced = outcomes.filter((o) => o.asset && o.observedAt.slice(0, 7) === month);
  const revenue = totalsOf(traced.filter((o) => o.kind === "payment")).money;
  const minutes = approvingMinutes(yeses.filter((y) => (y.by === "app" || y.by === "terminal") && y.at.slice(0, 7) === month).map((y) => y.at));
  const [cur, v] = Object.entries(revenue).sort((a, b) => (a[0] === "USD" ? -1 : b[0] === "USD" ? 1 : b[1] - a[1]))[0] ?? ["USD", 0];
  const perHour = v > 0 && minutes > 0 ? v / (minutes / 60) : null;
  const monthName = new Date(now).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  const says = v > 0 ? `${money(cur, v)} traced to your links in ${monthName}` : `No revenue traced to your links yet in ${monthName}`;
  const sub =
    perHour !== null
      ? `${money(cur, perHour)} for every hour you spent approving (${timeWords(minutes)})`
      : minutes > 0
        ? `You spent ${timeWords(minutes)} approving this month`
        : "Nothing approved yet this month";
  return { month, revenue, minutes, perHour, says, sub };
};
