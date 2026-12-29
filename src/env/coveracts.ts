// The person's moves that only the old board had: merging a version, standing behind a fact or taking
// it out, resuming a community, a rule about words, calling and counting a version's bet, building what
// people asked for, and marking one of a batch as sent. Each waits for a signed yes, every time.

import { z } from "zod";
import { localDay, realDay } from "../core/dates.ts";
import { branchOf } from "../core/decide.ts";
import { RULE_KINDS, type GateItem, type Stage, type StrategyRule } from "../core/types.ts";
import { partsOfAddress } from "../protocol/client.ts";
import type { Can } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { canDo, type Act, type Doing } from "./acts.ts";

// An act offered with what's known already filled in. `fixed` can't be anything else; `typed` starts
// from these words and is the person's to change; `pick` is chosen from a few.
export const prefill = (act: string, fixed: Record<string, string | number>, typed: Record<string, string> = {}, pick: Record<string, string[]> = {}): Can => {
  const can = canDo(act);
  const s = can.input as { properties?: Record<string, Record<string, unknown>>; required?: string[] } | undefined;
  const properties = { ...(s?.properties ?? {}) };
  for (const [k, v] of Object.entries(fixed)) properties[k] = { ...properties[k], enum: [v], default: v };
  for (const [k, v] of Object.entries(typed)) properties[k] = { ...properties[k], default: v };
  for (const [k, v] of Object.entries(pick)) properties[k] = { ...properties[k], enum: v, ...(v.length === 1 ? { default: v[0] } : {}) };
  return { ...can, input: { ...s, properties, required: [...new Set([...(s?.required ?? []), ...Object.keys(fixed)])] } };
};

// The waiting item an act was asked on, so it can be finished right where it waits.
export const waitingOn = async (d: Doing): Promise<GateItem | null> => {
  const p = partsOfAddress(d.on ?? "");
  return p.kind === "waiting" ? ((await d.gtm.waiting(d.space)).find((t) => t.id === p.id) ?? null) : null;
};

// Which version an act is about: the version itself, or the one a waiting prediction or call names.
export const pageOn = async (d: Doing): Promise<string> => {
  const p = partsOfAddress(d.on ?? "");
  if (p.kind === "version" && p.id) return p.id;
  const t = await waitingOn(d);
  if (t && (t.kind === "bet" || t.kind === "call" || t.kind === "count")) return branchOf(t) ?? (await d.gtm.truth.pages(d.space)).page;
  throw new GtmError("Say which version, in `on`.", 400, "invalid");
};

// A version's bet is written while its page is the open one; the person's open page is put back.
const writeBetOn = async (d: Doing, page: string, change: (was: NonNullable<Awaited<ReturnType<Doing["gtm"]["truth"]["offer"]>>["bet"]>) => object): Promise<string> => {
  const open = (await d.gtm.truth.pages(d.space)).page;
  if (page !== open) await d.gtm.truth.openPage(d.space, page);
  try {
    const was = (await d.gtm.truth.offer(d.space)).bet;
    if (!was) throw new GtmError("It has no prediction yet. Write that first.", 409, "no_bet");
    await d.gtm.truth.setBet(d.space, { ...was, ...change(was) });
  } finally {
    if (page !== open) await d.gtm.truth.openPage(d.space, open);
  }
  return (await d.gtm.truth.pages(d.space)).pages.find((p) => p.id === page)?.name ?? page;
};
const versionNamed = async (d: Doing, page: string) => {
  const b = (await d.gtm.branches(d.space)).find((x) => x.id === page);
  if (!b) throw new GtmError(`There's no version ${page}.`, 404, "not_found");
  return b;
};

const claimOn = async (d: Doing, says: unknown): Promise<string> => {
  const p = partsOfAddress(d.on ?? "");
  const id = p.kind === "fact" ? p.id : ((await waitingOn(d))?.ref?.claim ?? "");
  const o = await d.gtm.truth.offer(d.space);
  const f = [...o.claims, ...o.held].find((x) => x.id === id);
  if (!f) throw new GtmError("Say which fact, in `on`.", 404, "not_found");
  // What a person reads is what they're saying yes to.
  if (f.text !== says) throw new GtmError(`That isn't what the fact says now: “${f.text}”`, 409, "changed");
  return f.id;
};

const RULE_WORDS = (kind: string, value: string): string => {
  if (kind === "avoid") return `Never say “${value}”.`;
  if (kind === "replace") {
    const [from, to] = value.split("->").map((x) => x.trim());
    return `Say “${to ?? ""}”, not “${from ?? ""}”.`;
  }
  if (kind === "max_words") return `At most ${value} words.`;
  if (kind === "max_items") return `At most ${value} items.`;
  return value;
};

const Says = z.strictObject({ says: z.string().min(1).max(2000).describe("The fact's words, as they stand") });
const MergeIn = z.strictObject({ name: z.string().min(1).max(80).describe("The version's name, as it stands"), why: z.string().trim().max(300).default("") });
const RuleIn = z.strictObject({ kind: z.enum(RULE_KINDS), value: z.string().trim().min(1).max(300).describe("The words. For a swap: old -> new"), scope: z.string().regex(/^(global|channel:[a-z0-9-]+|audience:[a-z0-9-]+)$/).default("global") });
const CallIn = z.strictObject({ stage: z.enum(["scaling", "holding", "killed"]).describe("scaling: keep and grow it. holding: keep it. killed: stop."), why: z.string().trim().min(1).max(300) });
const CountIn = z.strictObject({ n: z.number().int().min(0).max(1_000_000).describe("How many so far"), on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(realDay, "not a real day") });
const Community = z.strictObject({ community: z.string().min(3).max(300) });
const Theme = z.strictObject({ theme: z.string().trim().min(1).max(80) });
const Item = z.strictObject({ item: z.string().min(1).max(200) });

const paused = async (d: Doing, community: unknown) => {
  const p = (await d.gtm.pausedCommunities(d.space)).find((x) => x.community === community || x.label === community);
  if (!p) throw new GtmError(`${String(community)} isn't paused.`, 404, "not_paused");
  return p;
};
const mergeable = async (i: Record<string, unknown>, d: Doing) => {
  const b = await versionNamed(d, await pageOn(d));
  if (b.name !== i.name) throw new GtmError(`That version is called “${b.name}”.`, 409, "changed");
  if (!b.mergeable) throw new GtmError(b.main ? "Main can't be merged into itself." : b.merged ? `“${b.name}” is already merged.` : `Nobody has paid on “${b.name}” yet. A version merges on a payment.`, 422, "not_mergeable");
  return b;
};

export const COVER_ACTS: Record<string, Act> = {
  merge: {
    label: "Merge it into main",
    covers: ["post branches/:page/merge"],
    input: MergeIn,
    where: "a version",
    ahead: false,
    then: "Its promise, price, offer line and first group of buyers become the product's.",
    undo: "The product file's git history has it as it was.",
    shows: (i) => ((m) => `Merge “${m.name}” into main: its promise, price, offer line and first group of buyers become the product's.${m.why ? `\n\nWhy: ${m.why}` : ""}`)(MergeIn.parse(i)),
    check: async (i, d) => { await mergeable(i, d); },
    async run(i, d) {
      const b = await mergeable(i, d);
      await d.gtm.mergeBranch(d.space, b.id, MergeIn.parse(i).why);
      return `“${b.name}” is part of main now.`;
    },
  },
  "confirm-fact": {
    label: "Say it's true",
    covers: ["post claims/:claim/confirm"],
    input: Says,
    where: "a fact",
    ahead: false,
    then: "It stands as true on your word, and copy can name it.",
    undo: "Drop the fact, or change its words.",
    shows: (i) => `This is true: “${String(i.says)}”`,
    check: async (i, d) => { await claimOn(d, i.says); },
    run: async (i, d) => (await d.gtm.confirmClaim(d.space, await claimOn(d, i.says)), "Confirmed."),
  },
  "drop-fact": {
    label: "Drop this fact",
    covers: ["delete claims/:claim"],
    input: Says,
    where: "a fact",
    ahead: false,
    then: "It leaves the product's file, and copy can't name it.",
    undo: "The product file's git history has it.",
    shows: (i) => `Drop this fact: “${String(i.says)}”`,
    check: async (i, d) => { await claimOn(d, i.says); },
    run: async (i, d) => (await d.gtm.dropClaim(d.space, await claimOn(d, i.says)), "Dropped."),
  },
  resume: {
    label: "Write there again",
    covers: ["post communities/resume"],
    input: Community,
    where: "a product",
    ahead: false,
    then: "First messages can go to this community again.",
    undo: null,
    shows: (i) => `First messages may go to ${String(i.community)} again, though it paused them.`,
    check: async (i, d) => { await paused(d, i.community); },
    async run(i, d) {
      const p = await paused(d, i.community);
      await d.gtm.resumeCommunity(d.space, p.community);
      return `${p.label} is open again.`;
    },
  },
  rule: {
    label: "Make a rule about words",
    covers: ["post rules"],
    input: RuleIn,
    where: "a product",
    ahead: false,
    then: "Every piece of copy is checked against it from now on.",
    undo: "Take it out of the product's file.",
    shows: (i) => ((r) => `A rule every piece of copy follows${r.scope === "global" ? "" : ` (${r.scope.replace(":", ": ")})`}: ${RULE_WORDS(r.kind, r.value)}`)(RuleIn.parse(i)),
    async run(i, d) {
      const r = RuleIn.parse(i);
      await d.gtm.truth.commitRule(d.space, { scope: r.scope as StrategyRule["scope"], kind: r.kind, value: r.value });
      return "It's a rule now.";
    },
  },
  call: {
    label: "Keep it or kill it",
    input: CallIn,
    where: "a version",
    ahead: false,
    then: "The call is kept on the version's bet, with its day and why.",
    undo: "Call it again.",
    shows: (i) => ((c) => `${c.stage === "killed" ? "Kill it" : c.stage === "scaling" ? "Keep it and grow it" : "Keep it"}.\n\nWhy: ${c.why}`)(CallIn.parse(i)),
    check: async (_, d) => { await versionNamed(d, await pageOn(d)); },
    async run(i, d) {
      const c = CallIn.parse(i);
      const name = await writeBetOn(d, await pageOn(d), (was) => ({ stage: c.stage as Stage, log: [...was.log, { on: localDay(), stage: c.stage as Stage, why: c.why }] }));
      return `Called on “${name}”.`;
    },
  },
  count: {
    label: "Count it by hand",
    input: CountIn,
    where: "a version",
    ahead: false,
    then: "It's what the version's bet stands at.",
    undo: "Count again.",
    shows: (i) => ((c) => `Counted so far: ${c.n}, on ${c.on}.`)(CountIn.parse(i)),
    check: async (_, d) => { await versionNamed(d, await pageOn(d)); },
    async run(i, d) {
      const c = CountIn.parse(i);
      const name = await writeBetOn(d, await pageOn(d), () => ({ count: { n: c.n, on: c.on } }));
      return `Counted on “${name}”.`;
    },
  },
  "build-ask": {
    label: "Build what they asked for",
    covers: ["post asks/build"],
    input: Theme,
    where: "a product",
    ahead: false,
    then: "An agent makes the change and opens a pull request. Once merged, “it shipped” is drafted to the people who asked.",
    undo: "Close the pull request.",
    shows: (i) => `Build what people asked for: ${String(i.theme)}.`,
    check: async (i, d) => {
      const key = String(i.theme).toLowerCase();
      if (!(await d.gtm.asks(d.space)).some((t) => t.theme.toLowerCase() === key)) throw new GtmError(`Nobody asked for "${String(i.theme)}" yet.`, 404, "unknown_ask");
    },
    run: async (i, d) => (await d.gtm.buildAsk(d.space, String(i.theme), d.runner), "Started. It ends in a pull request, and merging that is yours."),
  },
  "mark-sent": {
    label: "I sent this one",
    covers: ["post assets/:asset/delivered"],
    input: Item,
    where: "words that go out",
    ahead: false,
    then: "It's marked sent. Cofork sends nothing itself.",
    undo: null,
    shows: (i) => `Mark ${String(i.item)} as sent: you already sent it yourself.`,
    async run(i, d) {
      const p = partsOfAddress(d.on ?? "");
      const asset = p.kind === "copy" ? p.id : (await waitingOn(d))?.ref?.asset;
      if (!asset) throw new GtmError("Say which words, in `on`.", 400, "invalid");
      await d.gtm.assets.deliver(d.space, asset, "copied", String(i.item));
      return "Marked as sent.";
    },
  },
};
