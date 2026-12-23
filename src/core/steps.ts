// A branch as the four steps a person takes it through: predict, find people, send, result. Each step
// says one short fact, whether it's done, and which one needs doing now, so a branch reads left to
// right without knowing Tract's words. Derived from the branch, its copy and its searches; nothing
// here is stored.
//
// Pure: no Node imports (docs/adr/0017).

import { betWritten } from "./betsentence.ts";
import { mainOf, type Branch } from "./branches.ts";
import { shortDay } from "./dates.ts";
import type { Asset, GtmCheck } from "./types.ts";

export type StepId = "predict" | "find" | "send" | "result";
export interface BranchStep {
  id: StepId;
  label: string;
  // Where it stands, in a few words. Before it starts: who does it or when it happens.
  fact: string;
  done: boolean;
}

// One piece of copy on a branch and what it needs. `fix`: a check stops it. `read`: an agent's words
// wait for your yes. `ready`: approved, yours to send. `draft`: nobody has to do anything yet.
export interface BranchCopy {
  id: string;
  title: string;
  state: "fix" | "read" | "ready" | "draft" | "sent";
  // Why it can't go out, for `fix`; the day it went out, for `sent`.
  note: string;
  // The words as they'd read, the newest version waiting for you first, and who they go to: the finds
  // it answers, and an email's address.
  words: string;
  replies: number[];
  to: string | null;
  // One message filled in for many people: read and approved in its own panel, not here.
  many: boolean;
}
const NEEDS: BranchCopy["state"][] = ["fix", "read", "ready", "draft", "sent"];
const needsYou = (c: BranchCopy): boolean => c.state === "fix" || c.state === "read" || c.state === "ready";
// Words written to someone that nobody approved yet: a check you have to read past stopped the yes, or
// you're still writing. Not counted as waiting on you, but the branch stays on Send until it's settled.
export const unfinished = (c: BranchCopy): boolean => c.state === "draft" && c.replies.length > 0 && c.words.trim() !== "";

type CopyIn = Pick<Asset, "id" | "gtm" | "title" | "suggested" | "approved" | "delivered" | "published" | "hash" | "shown" | "replies" | "to"> & { items: Pick<Asset["items"][number], "delivered">[] };

// Every branch's copy, by branch id, what needs you first.
export const copyByBranch = (checks: Pick<GtmCheck, "level" | "asset" | "detail">[], assets: CopyIn[], pages: { id: string }[]): Record<string, BranchCopy[]> => {
  const main = mainOf(pages);
  const red = new Map<string, string>();
  for (const c of checks) if (c.level === "fail" && c.asset && !red.has(c.asset)) red.set(c.asset, (c.detail.split(": ").slice(-1)[0] ?? c.detail).split(";")[0]?.trim() ?? "");
  const out: Record<string, BranchCopy[]> = {};
  for (const a of assets) {
    const page = a.gtm && pages.some((p) => p.id === a.gtm) ? a.gtm : main;
    const why = red.get(a.id);
    const sentOn = a.delivered?.on ?? (a.published?.hash === a.hash ? a.published.on : null) ?? null;
    const gone = a.items.filter((i) => i.delivered).length;
    const allGone = a.items.length > 0 && gone === a.items.length;
    // New words for a page already published wait for your yes, so they come before "sent".
    const state: BranchCopy["state"] = why !== undefined ? "fix" : a.delivered || allGone ? "sent" : a.suggested && !a.suggested.stale ? "read" : sentOn ? "sent" : a.approved ? "ready" : "draft";
    const note = state === "fix" ? (why ?? "") : state === "sent" && sentOn ? shortDay(sentOn) : a.items.length ? `${gone} of ${a.items.length} sent` : "";
    (out[page] ??= []).push({ id: a.id, title: (state === "read" && (a.suggested?.shown?.title ?? a.suggested?.title)?.trim()) || a.title.trim() || a.suggested?.title.trim() || "Untitled", state, note, words: (state === "read" || !a.shown.body.trim() ? (a.suggested?.shown?.body ?? a.suggested?.body) : null) ?? a.shown.body, replies: a.replies, to: a.to, many: a.items.length > 0 });
  }
  for (const list of Object.values(out)) list.sort((a, b) => NEEDS.indexOf(a.state) - NEEDS.indexOf(b.state));
  return out;
};

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

// The four steps and the one to do now. Null: it's settled (killed or merged), nothing to do.
export const stepsOf = (b: Branch, copy: BranchCopy[] = [], looking?: "open" | "running"): { steps: BranchStep[]; now: StepId | null } => {
  const p = b.prediction;
  const written = betWritten(p && { says: p.says, test: { pass: p.pass, by: p.by } });
  const people = Math.max(b.people, b.found);
  const sent = b.since !== null || copy.some((c) => c.state === "sent");
  const mine = copy.filter(needsYou);
  const half = copy.filter(unfinished).length;
  const settled = b.status === "killed" || b.status === "merged";
  const steps: BranchStep[] = [
    { id: "predict", label: "Predict", done: written, fact: written && p ? `${p.pass} by ${shortDay(p.by)}` : p ? "Half written" : "You say what you expect" },
    { id: "find", label: "Find people", done: people > 0, fact: looking === "running" ? "Looking now" : people ? `${count(people, "person", "people")} found` : looking ? "Waiting for an agent" : "Your agent finds them" },
    { id: "send", label: "Send", done: sent, fact: mine.length ? `${count(mine.length, "draft needs", "drafts need")} you` : half ? `${count(half, "draft", "drafts")} to finish` : b.stages.told ? `${count(b.stages.told, "person", "people")} told` : sent ? `${copy.filter((c) => c.state === "sent").length || 1} out` : "You approve each one" },
    { id: "result", label: "Result", done: b.verdict.tone === "ahead" || settled, fact: sent || b.n > 0 ? (p?.of ? `${b.n} of ${p.of}` : count(b.n, "result", "results")) : written && p ? `Scored ${shortDay(p.by)}` : "Scored on its date" },
  ];
  const now: StepId | null = settled ? null : b.recommend ? "result" : !written ? "predict" : !people && !sent ? "find" : mine.length || half || !sent ? "send" : "result";
  return { steps, now };
};
