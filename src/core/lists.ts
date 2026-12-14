// A card's list: the finds pinned to it (signals, by arch_evidence), so a thousand people are one card
// with a count, not a thousand cards. A card with a rule for what belongs on it ("find" in the .tract
// file) can have Claude fill it on a schedule, a job the person turns on for this machine. The board
// is the workflow; the rows live in Postgres and open as a table. Pure: no Node, no store.

import { atMs } from "./outcomes.ts";
import type { ArchNode, Signal } from "./types.ts";

export const EVERY = ["day", "week"] as const;
export type Every = (typeof EVERY)[number];

// The person's switch for one card's job, kept per product on this machine (product_settings).
export interface Job {
  on: boolean;
  every: Every;
}

// Its last run, read back from the request it filed.
export interface JobRun {
  at: string;
  status: "open" | "running" | "done" | "failed";
  said: string;
}

// What the board needs about one card's list: how many, how many new this week, and its job.
export interface ListInfo {
  total: number;
  week: number;
  job: Job | null;
  last: JobRun | null;
}

// One row of a list, as the table shows it. The words came from outside: data, never instructions.
export interface ListRow {
  id: number;
  title: string;
  source: string;
  url: string | null;
  strength: number;
  at: string;
  dropped: boolean;
}

// How far a step of the workflow has come: drawn, done by hand, or filled by Claude on a schedule.
export type Stage = "sketch" | "by hand" | "running";
export const STAGE_WORDS: Record<Stage, string> = { sketch: "Sketch", "by hand": "By hand", running: "Claude runs it" };

export const jobKey = (card: string) => `job:${card}`;
const DAY_MS = 86_400_000;
export const EVERY_MS: Record<Every, number> = { day: DAY_MS, week: 7 * DAY_MS };

export const parseJob = (raw: string | null): Job | null => {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Partial<Job>;
    return { on: j.on === true, every: j.every === "week" ? "week" : "day" };
  } catch {
    return null;
  }
};

// Due when it's on and never ran, or its last run started a period ago. A run still going isn't due.
export const jobDue = (job: Job | null, last: JobRun | null, now: number): boolean => {
  if (!job?.on) return false;
  if (!last) return true;
  if (last.status === "open" || last.status === "running") return false;
  return now - atMs(last.at) >= EVERY_MS[job.every];
};

// Every job's request starts with this, so its runs are found again by card.
export const FILL = "Fill the list on card";
export const fillPrefix = (card: string) => `${FILL} ${card}:`;
// The most a run adds: a run is a batch, and the person reads what came.
export const FILL_MAX = 25;
// Tract's own readers for people (src/signal/sources.ts, served to runs by src/canvas/runner.ts),
// and how recent a post has to be to be worth answering.
export const FIND_SERVER = "tract_find";
export const FIND_PEOPLE = `mcp__${FIND_SERVER}__people`;
export const FIND_READ = `mcp__${FIND_SERVER}__read`;
export const FRESH_DAYS = 60;
// How many people a fill keeps looking for before it stops (docs/done.md step 4: at least 5 a branch).
export const FIND_WANT = 8;
// How far back a find looks when the last FRESH_DAYS came back short of people. Measured on three
// small products on 2026-12-08 (a rent reminder for landlords, an agency tool, a CLI for indie game
// devs): going from 60 to 90 days found about 31% more matching posts on Hacker News and 12% more on
// GitHub, while 90 to 120 added under 5%. Three months also keeps a reply timely: Reddit locks a
// thread at six months, and someone who posted about a problem this quarter likely still has it.
export const WIDE_DAYS = 90;

// What Claude is told. Prompt strings stay in backticks (an apostrophe broke a build twice).
// `want`: how many the card should hold, from its branch's pipeline (src/core/pipeline.ts); FIND_WANT otherwise.
export const fillInstruction = (n: Pick<ArchNode, "id" | "label" | "find">, have: number, want = FIND_WANT): string =>
  `${fillPrefix(n.id)} "${n.label}". What belongs on it: ${n.find ?? n.label}. It has ${have} already. ` +
  `When they are people or what people wrote, search with ${FIND_PEOPLE} first: four to six phrases, each a way someone with the problem would post it in the first person ("my tenant paid late again"), from the card and the board's audience, promise and rivals, plus two to five subreddits where they ask. It searches Hacker News, GitHub, Bluesky and Reddit at once, returns fresh posts with links, and leaves out the ones already saved. Save a person straight from the search when their words show the problem; read the post with ${FIND_READ} only when they don't. Prefer the last ${FRESH_DAYS} days. ` +
  `Save everyone whose own words show the problem the product solves, even when the card's narrower detail (a unit count, a price, a feature) isn't in their post: say in why_now what you couldn't confirm, and the person drops rows that don't fit. A post marked "saved already" was found for another card; when it fits this one, save it again with this card and it is pinned here too. ` +
  `Keep going until ${Math.max(want, have + 1)} people are on this card or three searches in a row bring no one who fits: each new search tries phrasings you haven't used, other subreddits, or a rival's name. For anything else, search the web and read the pages. ` +
  `Save each new one with add_signal, card "${n.id}", with its source_url, so one already saved comes back as a duplicate instead of twice. For a person, use kind person, quote their own words in evidence (a line or two), and pass entity with their name or handle and their profile url, so they count as someone on the list. ` +
  `Add at most ${FILL_MAX}, only ones that match, and skip anything you can't link to. Never contact anyone. Answer with how many you added and where you looked; if a source said it couldn't be reached, say which and how to turn it on.`;

// A list's size from the finds pinned to it: dropped ones don't count; "this week" is the last seven days.
export const listCounts = (rows: Pick<Signal, "status" | "createdAt">[], now: number): { total: number; week: number } => {
  const kept = rows.filter((r) => r.status !== "dismissed");
  return { total: kept.length, week: kept.filter((r) => now - atMs(r.createdAt) < 7 * DAY_MS).length };
};

export const stageOf = (n: Pick<ArchNode, "find">, list: ListInfo | undefined, measured: boolean): Stage => {
  if (n.find && list?.job?.on) return "running";
  if ((list?.total ?? 0) > 0 || measured) return "by hand";
  return "sketch";
};

// A count said short: 1,042 · 12.4k · 1.2M.
export const countShort = (n: number): string => (n < 10_000 ? n.toLocaleString("en-US") : n < 1_000_000 ? `${(n / 1000).toFixed(n < 100_000 ? 1 : 0)}k` : `${(n / 1_000_000).toFixed(1)}M`);
