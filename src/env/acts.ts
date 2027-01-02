// What can be asked for without a pack. Most wait for a person's yes, whoever asks; the app's own
// Send is the asking and the yes in one gesture, by the person whose key signs it. A few that only
// add a draft happen when they're said. A person can allow one ahead, within limits (docs/adr/0037).

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { doing, type AgentRunner } from "../canvas/runner.ts";
import { fillBranches } from "../canvas/schedule.ts";
import { fullDay, localDay, realDay, shortDay } from "../core/dates.ts";
import { EVERY } from "../core/lists.ts";
import { kindWords, moneyWords, MONEY_KINDS, OUTCOME_KINDS, totalsLine } from "../core/outcomes.ts";
import { ASSET_KINDS, STAGES } from "../core/types.ts";
import { FIELD_ID, kindWhy } from "./recordrules.ts";
import { partsOfAddress } from "../protocol/client.ts";
import type { Address, Can, Pack, Who } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { BindingSchema } from "../truth/files.ts";
import { installHook } from "../truth/start.ts";
import { BROUGHT_ACTS } from "./brought.ts";
import { CAPABILITY_ACTS } from "./capabilities.ts";
import { CAPTAIN_ACTS } from "./captainacts.ts";
import { FOUND_ACTS } from "./found.ts";
import { COVER_ACTS, pageOn, waitingOn } from "./coveracts.ts";
import { itemOfRef } from "./flowstore.ts";
import { FLOW_ACTS, putAwayAct } from "./flows.ts";
import { bringBackOnlyStopped, FORK_ACTS, heldWhileAside } from "./forkacts.ts";
import { PLAY_ACTS } from "./carry.ts";
import { GROWTH_ACTS } from "./growth.ts";
import { DIRECTION_ACTS } from "./direction.ts";
import { HANDOVER_ACTS } from "./handover.ts";
import { AUTHORITY_ACTS, authorities, callOffUnder, markOf } from "./authority.ts";
import { dayIsSpent, IDEA_ACTS } from "./ideas.ts";
import { LIVE_ACTS } from "./live.ts";
import { EACH_ACTS } from "./bulk.ts";
import { OBJECTIVE_ACTS } from "./objectives.ts";
import { ON_PART_ACTS } from "./onpart.ts";
import { SHOW_AS_ACTS } from "./showas.ts";
import { PEOPLE_ACTS } from "./peopleacts.ts";
import { PORTFOLIO_ACTS } from "./portfolio.ts";
import { RESEARCH_ACTS } from "./research.ts";
import { packActWords, type GrantedPack } from "./said.ts";
import { RUN_ACTS } from "./runs.ts";
import { BUSINESS_ACTS } from "./business.ts";
import { INTENT_ACTS } from "./intent.ts";
import { WAKE_ACTS } from "./wakes.ts";
import { WORKSPACE_ACTS } from "./workspaces.ts";
import { addressOf } from "../protocol/client.ts";

const PackId = z.string().max(100).regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "A pack's id is a domain its maker holds: citewatch.example");
const Id = z.string().max(160).regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+\/[a-z0-9-]+$/, "Start it with the pack's id and a slash: citewatch.example/citations");
const Few = z.string().trim().min(1).max(60);
const Sentence = z.string().trim().min(1).max(300);
const FieldId = z.string().regex(FIELD_ID, "a field is one lowercase word, with _ between words: last_move");
const Formula = z.string().trim().min(1).max(500);
const KindIn = z.strictObject({
  id: Id,
  one: Few,
  many: Few,
  says: Sentence,
  fields: z.array(z.strictObject({
    id: FieldId, label: Few, is: z.enum(["text", "number", "day", "yes", "choice", "link"]), unit: z.string().trim().min(1).max(20).optional(),
    options: z.array(FieldId).min(2).max(30).optional().describe("For a choice"),
    of: z.string().min(1).max(160).optional().describe("For a link: the kind it leads to, like sealing.example/company or idea"),
    only: z.literal(true).optional().describe("For a link: only one record may hold the same one at a time"),
    private: z.literal(true).optional().describe("About a person: shown only to whoever may see people"),
  })).min(1).max(40),
  values: z.array(z.strictObject({ id: FieldId, label: Few, is: Formula.describe("Arithmetic over the fields: today - last_move"), unit: z.string().trim().min(1).max(20).optional() })).max(20).optional(),
  states: z.array(z.strictObject({ id: FieldId, label: Few, tone: z.enum(["good", "bad", "wait", "quiet"]), if: Formula.optional(), ends: z.literal(true).optional() })).min(1).max(20).optional().describe("The first whose `if` holds. A rule over a field nobody has read leaves it unknown"),
});
export const PackIn = z
  .strictObject({
    id: PackId,
    version: z.string().min(1).max(30),
    name: Few,
    says: Sentence,
    metrics: z.array(z.strictObject({ id: Id, one: Few, many: Few, good: z.enum(["up", "down", "neither"]), adds: z.enum(["sum", "latest"]) })).max(20).optional(),
    acts: z.array(z.strictObject({ id: Id, label: Few, input: z.record(z.string(), z.unknown()).optional(), then: Sentence, undo: Sentence.nullable(), spends: z.boolean().optional(), on: Id.optional().describe("One of its kinds, when it's done to one of those") })).max(20).optional(),
    channels: z.array(z.strictObject({ id: Id, label: Few, says: Sentence.optional(), aka: z.array(Few).max(20).optional(), act: Id.optional() })).max(20).optional(),
    kinds: z.array(KindIn).max(20).optional().describe("Kinds of record it teaches. With nothing else in the pack, it needs no yes"),
  })
  .superRefine((p, c) => {
    for (const x of [...(p.metrics ?? []), ...(p.acts ?? []), ...(p.channels ?? []), ...(p.kinds ?? [])]) if (!x.id.startsWith(`${p.id}/`)) c.addIssue({ code: "custom", message: `${x.id} has to start with ${p.id}/` });
    for (const x of p.channels ?? []) if (x.act && !p.acts?.some((a) => a.id === x.act)) c.addIssue({ code: "custom", message: `${x.act} isn't one of this pack's acts` });
    for (const a of p.acts ?? []) if (a.on && !p.kinds?.some((k) => k.id === a.on)) c.addIssue({ code: "custom", message: `${a.on} isn't one of this pack's kinds` });
    for (const k of p.kinds ?? []) {
      const why = kindWhy(k);
      if (why) c.addIssue({ code: "custom", message: why });
      for (const f of k.fields) if (f.of?.startsWith(`${p.id}/`) && !p.kinds?.some((x) => x.id === f.of)) c.addIssue({ code: "custom", message: `${k.id}: ${f.id} leads to ${f.of}, which isn't one of this pack's kinds` });
    }
    if (new Set(p.kinds?.map((k) => k.id)).size !== (p.kinds?.length ?? 0)) c.addIssue({ code: "custom", message: "two kinds have the same id" });
  }) satisfies z.ZodType<Pack>;

export interface Doing {
  gtm: Gtm;
  runner: AgentRunner | null;
  space: string;
  on: Address | null;
  by: Who;
  why: string;
  // Whose it is (Speaker.key), whether that's a person signed in, and whether they may see people here.
  key: string;
  person: boolean;
  people: boolean;
  // Whether the person signed this very ask with their own key, and its number once it's kept.
  signed: boolean;
  seq: number | null;
  // The products they may read, and whose people they may see; null is all of them.
  reads: string[] | null;
  sees: string[] | null;
}
export interface Act {
  label: string;
  input: z.ZodType<Record<string, unknown>>;
  // Another way agents say the same input, put as `input` has it (./meant.ts).
  reads?(input: Record<string, unknown>): Record<string, unknown>;
  // What a form asks for, when that's more than every use of it needs.
  form?: z.ZodType<Record<string, unknown>>;
  // A sentence for the person: what a yes starts.
  then: string;
  undo: string | null;
  // `packs`: so a pack's act is said by its own name, never by its id.
  // `space` and `on`: where it was asked and of what, for a plan that has to say so.
  shows(input: Record<string, unknown>, by: Who, packs: GrantedPack[], space?: string, on?: Address): string;
  // "nothing": it's done when it's said. Left out: it waits for a yes.
  needs?: "nothing" | ((input: Record<string, unknown>) => "nothing" | "yes");
  // False when no standing yes can cover it: a person reads each one.
  ahead?: false;
  // It waits on something outside (a server, a program), so it runs without holding everyone else up.
  reaches?: true;
  // Where it's offered, in words, for whoever asks what there is.
  where: string;
  // The app's own routes it does the same as (evals/checks/reach.ts).
  covers?: string[];
  // Why it can't be done, said when it's asked for and not after a person has read it.
  check?(input: Record<string, unknown>, d: Doing): Promise<void>;
  // What a yes does, and the line it leaves.
  run(input: Record<string, unknown>, d: Doing): Promise<string>;
}

const Ask = z.strictObject({ ask: z.string().trim().min(1).max(1800).describe("What you want done, in your own words") });
const Code = z.strictObject({ title: z.string().trim().min(1).max(120), change: z.string().trim().min(1).max(4000).describe("What to change, and where"), why: z.string().trim().max(1000).default("") });
const AddPack = z.strictObject({ pack: PackIn, judge: z.boolean().default(false).describe("Whether its numbers may say if a change worked") });
const DropPack = z.strictObject({ id: PackId });
// Only what a record looks like: nothing counts, runs or reaches anyone because of it.
const kindsOnly = (i: Record<string, unknown>): boolean => ((r) => r.success && !r.data.judge && Boolean(r.data.pack.kinds?.length) && !r.data.pack.metrics?.length && !r.data.pack.acts?.length && !r.data.pack.channels?.length)(AddPack.safeParse(i));

const Nothing = z.strictObject({});
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day is YYYY-MM-DD").refine(realDay, "not a real day");
const SignalId = z.number().int().positive();
const Branch = z
  .strictObject({
    name: z.string().trim().min(1).max(60),
    buyer: z.string().trim().min(3).max(120).optional().describe("Different people"),
    promise: z.string().trim().min(10).max(200).optional().describe("A different promise"),
    price: z.string().trim().min(1).max(80).optional().describe("A different price"),
    find: z.string().trim().min(10).max(300).describe("Who to look for, in the words they'd use"),
  })
  .refine((b) => [b.buyer, b.promise, b.price].filter(Boolean).length === 1, "Change one thing, so the two compare: a buyer, a promise or a price");
const Predict = z.strictObject({ says: z.string().trim().min(1).max(300).describe("What you expect").meta({ title: "What you expect" }), pass: z.string().trim().min(1).max(200).describe("What has to happen: 3 pay").meta({ title: "What has to happen" }), by: Day.meta({ title: "By when" }) });
const DraftIn = z.strictObject({ id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/, "Use lowercase-with-dashes").describe("Its name, which rides on its links: what comes back counts by it"), kind: z.enum(ASSET_KINDS), title: z.string().trim().max(300).default(""), body: z.string().trim().min(1).max(20_000) });
const BetIn = z
  .strictObject({
    stage: z.enum(STAGES).optional(),
    says: z.string().trim().min(1).max(300).optional(),
    primary: z.string().trim().min(1).max(300).optional().describe("The number that decides it"),
    pass: z.string().trim().max(200).optional(),
    by: Day.optional(),
    count: z.strictObject({ n: z.number().int().min(0).max(1_000_000), on: Day }).optional(),
    checkpoints: z.array(z.strictObject({ by: Day, atLeast: z.number().int().min(0).max(1_000_000) })).max(12).optional(),
    binding: BindingSchema.nullable().optional().describe("What counts toward the number, how, and from where"),
    why: z.string().trim().max(300).default(""),
  })
  .refine((b) => Object.entries(b).some(([k, v]) => k !== "why" && v !== undefined), "Say what changes");
const Plain = (max: number) => z.string().trim().min(1).max(max).refine((s) => !/[^\s@]+@[^\s@]+\.[^\s@]+/.test(s), "Never an email address");
export const ResultIn = z.strictObject({
  ref: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/).describe("The name of the words it came from, as it rides on their links"),
  kind: z.enum(OUTCOME_KINDS),
  value: z.number().positive().default(1).describe("How many, or how much money"),
  currency: z.string().regex(/^[A-Za-z]{3}$/).optional(),
  on: z.string().regex(/^\d{4}-\d{2}-\d{2}/).max(40).describe("When it happened"),
  source: Plain(60).describe("The tool or person that saw it"),
  source_ref: Plain(200).optional().describe("That tool's own id for it"),
  key: Plain(200).optional(),
  event: z.string().max(80).optional(),
  person: z.number().int().positive().optional().describe("The number Tract gave whoever it was"),
});
const outcomeOf = (r: z.infer<typeof ResultIn>, d: Pick<Doing, "space" | "by">) => ({ product: d.space, ref: r.ref, kind: r.kind, value: r.value, currency: r.currency ?? null, observedAt: r.on, source: r.source, sourceRef: r.source_ref ?? null, key: r.key ?? null, event: r.event ?? null, createdBy: d.by.name });
const ActId = z.string().trim().min(1).max(160);
// One line, and nothing that reorders it, so it can't pose as part of the plan a person reads.
const OneLine = (max: number) => z.string().max(max).regex(/^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]*$/u, "One line, please.");
export const AllowIn = z.strictObject({ act: ActId.describe("What may happen without asking"), times: z.number().int().min(1).max(1000), per: z.enum(["day", "week"]), until: Day.describe("The last day it holds"), only: z.record(OneLine(60), OneLine(300)).optional().describe("Only when these parts of the ask are exactly this. What's connected needs its capability and tool named: { capability, tool }") });

const onlyOn = (d: Doing, kind: string, what: string): string => {
  const p = partsOfAddress(d.on ?? "");
  if (p.kind !== kind || !p.id) throw new GtmError(`Say which ${what}, in \`on\`: ${addressOf(d.space, kind, "…")}.`, 400, "invalid");
  return p.id;
};
const versionOn = async (d: Doing) => {
  // Also asked right on a waiting prediction or call (./coveracts.ts).
  const id = partsOfAddress(d.on ?? "").kind === "waiting" ? await pageOn(d) : onlyOn(d, "version", "version");
  const b = (await d.gtm.branches(d.space)).find((x) => x.id === id);
  if (!b) throw new GtmError(`There's no version ${id}.`, 404, "not_found");
  return b;
};
const copyOn = async (d: Doing) => {
  const waits = (await waitingOn(d))?.ref?.asset;
  const id = waits ?? onlyOn(d, "copy", "words");
  const a = (await d.gtm.assets.list(d.space)).find((x) => x.id === id);
  if (!a) throw new GtmError(`There are no words called ${id}.`, 404, "not_found");
  return a;
};
// Another product's find or change is as good as not there.
const findsIn = async (d: Doing, ids: number[]): Promise<void> => {
  for (const id of ids) if ((await d.gtm.signal.signal(id).catch(() => null))?.product !== d.space) throw new GtmError(`There's no find ${id} in ${d.space}.`, 404, "not_found");
};
const changeIn = async (d: Doing, id: number) => {
  const c = await d.gtm.changes.get(id).catch(() => null);
  if (c?.product !== d.space) throw new GtmError(`There's no change ${id} in ${d.space}.`, 404, "not_found");
  return c;
};
const noted = async (d: Doing, page: string, kind: "page" | "bet" | "copy", said: string, cards: string[] = []): Promise<void> => {
  await d.gtm.activity.record(d.space, { page: page || (await d.gtm.truth.pages(d.space)).page, who: d.by.is === "person" ? "you" : d.by.name, kind, said, cards });
};

// An input that was checked to be text.
const words = (v: unknown): string => (typeof v === "string" ? v : "");
export const ACTS: Record<string, Act> = {
  // ---- what it could do next (./ideas.ts)
  ...IDEA_ACTS,
  // ---- objectives, and many at once (./objectives.ts, ./bulk.ts)
  ...OBJECTIVE_ACTS,
  // ---- which part of the product an agent is on (./onpart.ts)
  ...ON_PART_ACTS,
  ...SHOW_AS_ACTS,
  ...EACH_ACTS,
  // ---- what's been looked into, shared by everyone (./research.ts)
  ...RESEARCH_ACTS,
  // ---- what each idea has to show, and what it may use (./portfolio.ts)
  ...PORTFOLIO_ACTS,
  // ---- somebody who turned out not to count (./peopleacts.ts)
  ...PEOPLE_ACTS,
  // ---- a goal agents work on by themselves, inside limits (./handover.ts)
  ...HANDOVER_ACTS,
  // ---- the one agent that watches a whole product (./captain.ts)
  ...CAPTAIN_ACTS,
  ...DIRECTION_ACTS,
  // ---- what should happen when something happens, and whose turn it is (./flows.ts, ./wakes.ts)
  ...FLOW_ACTS,
  // ---- loops that learn from each other (./growth.ts)
  ...GROWTH_ACTS,
  "put-away": putAwayAct(IDEA_ACTS["put-away"] as Act),
  // ---- an approach's life, and plays (./forkacts.ts, ./carry.ts)
  ...FORK_ACTS,
  ...PLAY_ACTS,
  ...heldWhileAside({ try: IDEA_ACTS.try as Act, challenge: IDEA_ACTS.challenge as Act, explore: IDEA_ACTS.explore as Act }),
  "bring-back": bringBackOnlyStopped(IDEA_ACTS["bring-back"] as Act),
  // ---- how the business makes money, and what would have to be true (./system.ts)
  ...BUSINESS_ACTS,
  // ---- an intent kept as its own workspace (./intent.ts)
  ...INTENT_ACTS,
  ...WAKE_ACTS,
  // ---- what's on screen, and work handed to an agent from it (./workspaces.ts, ./runs.ts)
  ...WORKSPACE_ACTS,
  ...RUN_ACTS,
  // ---- anything from outside, to work with (./brought.ts)
  ...BROUGHT_ACTS,
  ...LIVE_ACTS,
  // ---- what agents can use, and bringing a business in (./capabilities.ts)
  ...CAPABILITY_ACTS,
  ...FOUND_ACTS,
  // ---- what only the old board could do (./coveracts.ts)
  ...COVER_ACTS,

  work: {
    label: "Ask an agent",
    input: Ask,
    then: "An agent on your machine starts on it, within the day's budget, or the next one that connects does. What it wants to change comes back to you.",
    undo: "Stop it any time.",
    where: "a product, or anything in it",
    shows: (i) => Ask.parse(i).ask,
    async run(i, d) {
      const { ask } = Ask.parse(i);
      const told = [ask, ...(d.on && d.on !== d.space ? [`This is about ${d.on}: look there first.`] : []), "The tract tool `look` has what Tract knows."].join("\n\n");
      const r = await d.gtm.requests.file(d.space, [], told.slice(0, 2000), ask.slice(0, 300));
      if (!d.runner) return `Saved as ${addressOf(d.space, "work", String(r.id))}. No agent can start from here, so the next one that connects picks it up.`;
      const spent = await dayIsSpent(d, addressOf(d.space, "work", String(r.id)));
      if (spent) return spent;
      await d.runner.run(r, await d.gtm.truth.repoOf(d.space));
      return `${d.runner.name} started: ${addressOf(d.space, "work", String(r.id))}.`;
    },
  },
  stop: {
    label: "Stop it",
    input: z.strictObject({}),
    then: "The agent on this stops where it is.",
    undo: "Ask again.",
    where: "a piece of work",
    shows: () => "The agent on this stops where it is.",
    async run(_, d) {
      const id = Number(partsOfAddress(d.on ?? "").id);
      const r = Number.isInteger(id) && id > 0 ? await d.gtm.requests.get(id) : null;
      if (!r || r.product !== d.space) throw new GtmError("Say which piece of work, in `on`.", 404, "not_found");
      d.runner?.stop(id);
      await d.gtm.requests.cancel(id);
      return "Stopped.";
    },
  },
  code: {
    label: "Change the product's code",
    input: Code,
    then: "An agent makes the change in a copy of the repo and opens a pull request. Merging it is yours.",
    undo: "Close the pull request.",
    where: "a product, or a page of it",
    shows: (i) => ((c) => [c.title, c.change, ...(c.why ? [`Why: ${c.why}`] : [])].join("\n\n"))(Code.parse(i)),
    async run(i, d) {
      const c = Code.parse(i);
      const made = await d.gtm.changes.propose(d.space, { ...c, why: c.why || d.why, by: d.by.name });
      if (!doing(d.runner, "change")) return `Kept with the changes to start, as change ${made.id}. No agent can start from here.`;
      await d.gtm.changes.start(made.id, d.runner);
      return `Started, as change ${made.id}. It ends in a pull request, and merging that is yours.`;
    },
  },
  pack: {
    label: "Add a pack",
    input: AddPack,
    then: "Its numbers, actions and kinds of record show everywhere Tract is used, or in the one product it's added to.",
    undo: "Drop the pack: its numbers stop counting at once.",
    where: "~, or a product when it only brings kinds of record",
    ahead: false,
    needs: (i) => (kindsOnly(i) ? "nothing" : "yes"),
    async check(i, d) {
      const { pack: p } = AddPack.parse(i);
      if (d.space !== "~" && (p.metrics?.length || p.acts?.length || p.channels?.length || !p.kinds?.length)) throw new GtmError('Only kinds of record are added to one product. Ask for a pack with numbers, acts or channels in the space "~".', 400, "invalid");
      const had = (await d.gtm.statements.granted()).filter((g) => g.pack.id === p.id && (g.space === d.space || g.space === "~" || d.space === "~"));
      if (!kindsOnly(i)) return;
      // With no yes to ask for, it can't take the place of something a person agreed to or somebody else made.
      if (had.some((g) => g.key !== d.key)) throw new GtmError(`${p.id} is somebody else's pack. Use an id of your own.`, 403, "not_allowed");
      if (had.some((g) => g.judge || g.pack.metrics?.length || g.pack.acts?.length || g.pack.channels?.length)) throw new GtmError(`${p.id} has more in it that a person said yes to, and this would take its place. Ask for the whole pack again, with these kinds in it.`, 403, "not_allowed");
      if (had.some((g) => g.space !== d.space)) throw new GtmError(`${p.id} is already here ${d.space === "~" ? "for one product" : "for every product"}. Add to it there${d.space === "~" ? "" : ", in ~"}.`, 400, "invalid");
    },
    shows(i) {
      const { pack: p, judge } = AddPack.parse(i);
      const counts = (p.metrics ?? []).filter((m) => m.adds === "sum" && m.good === "up");
      return [
        `Add ${p.name} (${p.id}, ${p.version}). ${p.says}`,
        p.metrics?.length ? `It counts ${p.metrics.map((m) => m.many).join(", ")}.` : "",
        judge && counts.length ? `Its ${counts.map((m) => m.many).join(" and ")} will be used to say whether a change worked, so say yes only if you trust whoever files them.` : p.metrics?.length ? "Its numbers are shown, and never used to say whether a change worked." : "",
        p.channels?.length ? `Agents are told they can reach people through ${p.channels.map((x) => x.label).join(", ")}.` : "",
        ...(p.kinds ?? []).map((k) => `It keeps ${k.many.toLowerCase()}: ${k.says}`),
        judge && p.kinds?.length ? "What it reads for those counts as verified, so say yes only if you trust whoever reads it." : "",
        ...(p.acts ?? []).map((a) => `It can be asked to: ${a.label}. ${a.then}${a.spends ? " It spends real money, and each time says the most it may cost." : ""}`),
        "None of its code runs inside Tract.",
      ].filter(Boolean).join("\n\n");
    },
    async run(i, d) {
      const { pack: p } = AddPack.parse(i);
      return `${p.name} is in.${p.kinds?.length ? ` ${d.space === "~" ? "Every product" : d.space} now keeps ${p.kinds.map((k) => `${k.many.toLowerCase()} (${k.id})`).join(", ")}. Add to one with saw and \`record\`; look at kind "kind" for how.` : ""}`;
    },
  },
  "drop-pack": { label: "Drop a pack", input: DropPack, then: "Its numbers stop counting and its actions go. What was said stays on record.", undo: "Add it again.", where: "~", ahead: false, shows: (i) => `Drop ${DropPack.parse(i).id}.`, run: async (i) => `${DropPack.parse(i).id} is out.` },

  // ---- what's being tried

  branch: {
    label: "Try something different",
    input: Branch,
    where: "a product",
    needs: "nothing",
    then: "A version of its own starts beside main, with one thing changed, and Tract looks for people for it each day, within the day's budget. Nobody is contacted.",
    undo: "Drop the version.",
    shows: (i) => ((b) => `Try “${b.name}”: ${[b.buyer && `for ${b.buyer}`, b.promise && `promising ${b.promise}`, b.price && `at ${b.price}`].filter(Boolean).join(", ")}.\n\nLook for: ${b.find}`)(Branch.parse(i)),
    async run(i, d) {
      const draft = Branch.parse(i);
      const b = await d.gtm.truth.startBranch(d.space, draft);
      await noted(d, b.page, "page", `Branched “${draft.name}” from main: its own ${b.changes}`);
      await d.gtm.setJob(d.space, b.card, { on: true, every: "day" });
      return `“${draft.name}” started beside main: ${addressOf(d.space, "version", b.page)}.`;
    },
  },
  predict: {
    label: "Write its prediction",
    input: Predict,
    where: "a version",
    ahead: false,
    covers: ["put branches/:page/prediction"],
    then: "It's what this version is held to: Tract says how it's going against it.",
    undo: "Write another. The first one stays in the file's history.",
    shows: (i) => ((p) => `${p.says}\n\nIt passes at ${p.pass}, by ${fullDay(p.by)}.`)(Predict.parse(i)),
    check: async (_, d) => { await versionOn(d); },
    async run(i, d) {
      const p = Predict.parse(i);
      const b = await versionOn(d);
      await d.gtm.truth.writePrediction(d.space, b.id, { says: p.says, test: { by: p.by, pass: p.pass } });
      await noted(d, b.id, "bet", "Wrote the prediction");
      return `“${b.name}” is held to that now.`;
    },
  },
  rename: {
    label: "Rename it",
    input: z.strictObject({ name: z.string().trim().min(1).max(80) }),
    needs: "nothing",
    where: "a version",
    covers: ["patch pages/:page"],
    then: "The version goes by the new name.",
    undo: "Rename it back.",
    shows: (i) => `Call it “${String(i.name)}”.`,
    check: async (_, d) => { await versionOn(d); },
    async run(i, d) {
      const b = await versionOn(d);
      await d.gtm.truth.renamePage(d.space, b.id, String(i.name));
      return `“${b.name}” is “${String(i.name)}” now.`;
    },
  },
  "drop-version": {
    label: "Drop this version",
    input: Nothing,
    where: "a version",
    covers: ["delete pages/:page"],
    then: "Its cards, its offer and its prediction go. What came back stays on record.",
    undo: "The product file's git history has it.",
    shows: () => "Drop this version: its cards, its offer and its prediction.",
    check: async (_, d) => {
      if ((await versionOn(d)).main) throw new GtmError("Main can't be dropped.", 422, "invalid");
    },
    async run(_, d) {
      const b = await versionOn(d);
      if (b.main) throw new GtmError("Main can't be dropped.", 422, "invalid");
      await d.gtm.truth.removePage(d.space, b.id);
      return `“${b.name}” is gone.`;
    },
  },
  bet: {
    label: "Change the bet",
    input: BetIn,
    where: "a product",
    ahead: false,
    covers: ["put bet"],
    then: "What isn't named stays as it is. A call on the bet is kept with its reason.",
    undo: "Change it back.",
    shows(i) {
      const b = BetIn.parse(i);
      return [b.stage && `Call it: ${b.stage}.`, b.says && `The bet: ${b.says}`, b.primary && `What counts it: ${b.primary}`, (b.pass ?? b.by) && `It passes${b.pass ? ` at ${b.pass}` : ""}${b.by ? ` by ${b.by}` : ""}.`, b.count && `Counted so far: ${b.count.n}, on ${b.count.on}.`, b.checkpoints && `On the way: ${b.checkpoints.map((c) => `${c.atLeast} by ${c.by}`).join(", ") || "no checks"}.`, b.binding !== undefined && (b.binding ? `Counted from: ${JSON.stringify(b.binding)}` : "Counted from its own words again."), b.why && `Why: ${b.why}`].filter(Boolean).join("\n\n");
    },
    async run(i, d) {
      const b = BetIn.parse(i);
      const was = (await d.gtm.truth.offer(d.space)).bet;
      const stage = b.stage ?? was?.stage ?? "testing";
      const test = b.pass !== undefined || b.by !== undefined ? { by: b.by ?? was?.test?.by ?? "", pass: b.pass ?? was?.test?.pass ?? "" } : (was?.test ?? null);
      const checkpoints = b.checkpoints ?? was?.checkpoints;
      const log = [...(was?.log ?? []), ...(b.stage && b.stage !== was?.stage ? [{ on: localDay(), stage: b.stage, why: b.why }] : [])];
      await d.gtm.truth.setBet(d.space, { stage, says: b.says ?? was?.says ?? "", primary: b.primary ?? was?.primary ?? "", test, log, count: b.count ?? was?.count ?? null, checkpoints: checkpoints?.length ? checkpoints : undefined, binding: b.binding === undefined ? (was?.binding ?? null) : b.binding });
      await noted(d, "", "bet", b.stage && b.stage !== was?.stage ? `Called the bet: ${b.stage}` : "Changed the bet");
      return "The bet is changed.";
    },
  },

  // ---- words that go out

  draft: {
    label: "Draft words that go out",
    input: DraftIn,
    where: "a version, or a product",
    needs: "nothing",
    then: "It waits beside the rest of the copy, as yours, until a person takes it. Nothing goes out.",
    undo: "Suggest other words, or drop it.",
    shows: (i) => ((w) => [w.title, w.body].filter(Boolean).join("\n\n"))(DraftIn.parse(i)),
    async run(i, d) {
      const w = DraftIn.parse(i);
      const b = partsOfAddress(d.on ?? "").kind === "version" ? await versionOn(d) : null;
      const a = await d.gtm.assets.suggest(d.space, w.id, { kind: w.kind, card: b?.finding?.card ?? null, ...(b ? { gtm: b.id } : {}), title: w.title, body: w.body, why: d.why, by: d.by.name });
      await noted(d, b?.id ?? "", "copy", `Suggested words for ${w.title ? `“${w.title}”` : w.id}`, a.card ? [a.card] : []);
      return `Drafted: ${addressOf(d.space, "copy", w.id)}. A person has to take the words before they're used.`;
    },
  },
  publish: {
    label: "Put it out",
    input: z.strictObject({ how: z.enum(["file", "pull-request", "gmail-draft", "sent"]).describe("file: write it where it publishes. pull-request: the same, as a pull request. gmail-draft: put it in the person's drafts. sent: they already sent it themselves."), replace: z.boolean().default(false).describe("With file: write over what's there") }),
    where: "words that go out",
    covers: ["post assets/:asset/publish", "post assets/:asset/pull-request", "post assets/:asset/gmail", "post assets/:asset/delivered"],
    then: "Only words a person has approved, exactly as they approved them. Tract never sends anything itself.",
    undo: null,
    shows: (i) => ({ file: `Write these words where they publish${i.replace ? ", over what's there" : ""}.`, "pull-request": "Open a pull request with these words. Merging it is yours.", "gmail-draft": "Put this in your Gmail drafts. Sending it is yours.", sent: "Mark this as sent: you already sent it yourself." })[i.how as "file"],
    check: async (_, d) => {
      const a = await copyOn(d);
      if (!a.approved) throw new GtmError("Nobody has approved these words yet, so they can't go out.", 422, "not_allowed");
    },
    async run(i, d) {
      const { id } = await copyOn(d);
      if (i.how === "file") return await d.gtm.assets.publish(d.space, id, i.replace === true), "Published.";
      if (i.how === "pull-request") return await d.gtm.assets.publishPullRequest(d.space, id), "A pull request is open. Merging it is yours.";
      if (i.how === "sent") return await d.gtm.assets.deliver(d.space, id, "copied"), "Marked as sent.";
      if (!d.runner || !doing(d.runner, "mail")) throw new GtmError("Gmail drafts need Tract's app running with Claude Code on this computer.", 409, "no_runner");
      const r = await d.gtm.assets.mail(d.space, id);
      if (r.status === "open") await d.runner.mail(r, await d.gtm.truth.repoOf(d.space));
      return "On its way to your Gmail drafts.";
    },
  },
  "drop-copy": {
    label: "Drop these words",
    input: Nothing,
    where: "words that go out",
    covers: ["delete assets/:asset"],
    then: "The words go from the product's file. What came back for them stays on record.",
    undo: "The product file's git history has them.",
    shows: () => "Drop these words from the product's file.",
    check: async (_, d) => { await copyOn(d); },
    run: async (_, d) => (await d.gtm.assets.remove(d.space, (await copyOn(d)).id), "Gone."),
  },

  // ---- what came back

  result: {
    label: "Write down what came back",
    input: ResultIn,
    where: "a product",
    ahead: false,
    needs: (i) => (MONEY_KINDS.includes(ResultIn.parse(i).kind) ? "yes" : "nothing"),
    then: "It counts on the words it came from. Money counts only once a person, or the tool that took it, says it happened.",
    undo: null,
    shows(i) {
      const r = ResultIn.parse(i);
      const what = r.currency ? `${moneyWords(r.currency, r.value)} ${r.kind}` : kindWords(r.kind, r.value);
      return [`${what} on ${fullDay(r.on)}, for ${itemOfRef(r.ref) === null ? `“${r.ref}”` : "something a flow sent"}.`, r.source_ref ? `${r.source} is said to show it, as ${r.source_ref}. Look it up there before you say yes.` : `It's said to be from ${r.source}, with nothing to look it up by.`, ...(r.person ? ["It's tied to someone in your people."] : [])].join("\n\n");
    },
    async check(i, d) {
      const r = ResultIn.parse(i);
      await d.gtm.checkOutcome(outcomeOf(r, d));
      if (r.person && !(await d.gtm.signal.entity(r.person))) throw new GtmError(`There's no person ${r.person} here.`, 404, "not_found");
    },
    async run(i, d) {
      const r = ResultIn.parse(i);
      const o = await d.gtm.recordOutcome(outcomeOf(r, d));
      if (r.person) await d.gtm.outcomes.tie(o.outcome.id, r.person);
      if (o.duplicate) return "It was already counted.";
      const id = o.outcome.asset;
      if (id) {
        const [a, all] = await Promise.all([d.gtm.assets.list(d.space).then((x) => x.find((y) => y.id === id)), d.gtm.results(d.space)]);
        const t = all.byAsset[id];
        await d.gtm.activity.record(d.space, { page: (await d.gtm.truth.pages(d.space)).page, who: r.source, kind: "number", said: `${a?.title.trim() ? `“${a.title.trim()}”` : id}: ${(t && totalsLine(t)) || "1 result"}`, cards: a?.card ? [a.card] : [] });
      }
      const item = itemOfRef(r.ref);
      if (item !== null) {
        const who = (await d.gtm.flows.item(item))?.walker.facts.who;
        return `Counted${typeof who === "string" && d.people ? ` for ${who}` : ""}.`;
      }
      return `Counted${id ? ` on ${addressOf(d.space, "copy", id)}` : `, though no words are called ${r.ref} yet`}.`;
    },
  },
  "drop-quote": {
    label: "Take a quote off a card",
    input: z.strictObject({ signal: SignalId, card: z.string().trim().min(1).max(80) }),
    needs: "nothing",
    where: "a product",
    covers: ["delete said/:id"],
    then: "The card stops resting on it. What was said stays with the finds.",
    undo: "Link it to the card again.",
    shows: (i) => `Take what was said in find ${String(i.signal)} off the card ${words(i.card)}.`,
    check: async (i, d) => { await findsIn(d, [Number(i.signal)]); },
    run: async (i, d) => (await d.gtm.truth.unlinkEvidence(d.space, words(i.card), Number(i.signal)), "Taken off."),
  },
  "dismiss-finds": {
    label: "Set finds aside",
    input: z.strictObject({ signals: z.array(SignalId).min(1).max(500), reason: z.string().trim().min(1).max(100) }),
    needs: "nothing",
    where: "a product",
    covers: ["post /api/signals/dismiss"],
    then: "They leave the lists, and Tract learns what doesn't fit from the reason.",
    undo: "Open them again.",
    shows: (i) => `Set aside ${(i.signals as number[]).length === 1 ? `find ${String((i.signals as number[])[0])}` : `${(i.signals as number[]).length} finds (${(i.signals as number[]).join(", ")})`}: ${String(i.reason)}.`,
    check: async (i, d) => { await findsIn(d, i.signals as number[]); },
    async run(i, d) {
      await findsIn(d, i.signals as number[]);
      return `${(await d.gtm.signal.dismiss(i.signals as number[], String(i.reason))).length} set aside.`;
    },
  },
  "reopen-find": {
    label: "Bring a find back",
    input: z.strictObject({ signal: SignalId }),
    needs: "nothing",
    where: "a product",
    covers: ["post /api/signals/:id/reopen"],
    then: "It's in the lists again.",
    undo: "Set it aside.",
    shows: (i) => `Bring find ${String(i.signal)} back.`,
    check: async (i, d) => { await findsIn(d, [Number(i.signal)]); },
    async run(i, d) {
      await findsIn(d, [Number(i.signal)]);
      await d.gtm.signal.reopen(Number(i.signal));
      return "It's back.";
    },
  },

  // ---- work, and what surrounds it

  find: {
    label: "Find people for it",
    input: z.strictObject({ card: z.string().trim().min(1).max(80).optional().describe("One card's list. Left out: every version that has nobody yet") }),
    where: "a product",
    covers: ["post lists/:card/fill", "post branches/fill"],
    then: "An agent reads public posts and saves who fits, within the day's budget. Nobody is contacted.",
    undo: "Stop it any time.",
    shows: (i) => (i.card ? `Find people for the card ${words(i.card)}.` : "Find people for every version that has nobody yet."),
    async run(i, d) {
      const repo = await d.gtm.truth.repoOf(d.space);
      if (i.card) {
        const r = await d.gtm.fillRequest(d.space, words(i.card));
        if (r.status === "open" && d.runner) await d.runner.run(r, repo);
        return d.runner ? `Looking: ${addressOf(d.space, "work", String(r.id))}.` : `Saved as ${addressOf(d.space, "work", String(r.id))}. No agent can start from here, so the next one that connects picks it up.`;
      }
      if (!d.runner) throw new GtmError("No agent can start from here. Name one card, and the next agent that connects picks it up.", 409, "no_runner");
      const n = (await fillBranches(d.gtm, d.runner, d.space)).filter((f) => f.did === "filling").length;
      return n ? `Looking for people for ${n} of them.` : "Every version has people, or today's budget is spent.";
    },
  },
  keep: {
    label: "Keep a list filled",
    input: z.strictObject({ card: z.string().trim().min(1).max(80), every: z.enum(EVERY).nullable().describe("null stops it") }),
    where: "a product",
    covers: ["post lists/:card/job"],
    then: "An agent looks again that often, within the day's budget. Nobody is contacted.",
    undo: "Ask again with null.",
    shows: (i) => (i.every ? `Look for people for the card ${words(i.card)} every ${words(i.every)}.` : `Stop looking for people for the card ${words(i.card)}.`),
    async run(i, d) {
      await d.gtm.setJob(d.space, words(i.card), i.every ? { on: true, every: i.every as "day" } : null);
      return i.every ? `It looks every ${words(i.every)} now.` : "It has stopped looking.";
    },
  },
  "check-commits": {
    label: "Check commits against the facts",
    input: Nothing,
    where: "a product",
    covers: ["post commit-check", "post /api/portfolio/commit-check"],
    then: "Each commit in the product's repo is checked first, and one that breaks a fact is stopped.",
    undo: "Delete Tract's pre-commit hook in the repo.",
    shows: () => "Check each commit in this product's repo against its facts.",
    async run(_, d) {
      if (installHook(await d.gtm.truth.repoOf(d.space)) === "no-git") throw new GtmError("This folder isn't a git repo, so there's no commit to check.", 409, "no_git");
      return "Commits are checked now.";
    },
  },
  "drop-change": {
    label: "Turn down a change to the code",
    input: z.strictObject({ change: SignalId }),
    where: "a product",
    covers: ["delete /api/changes/:id"],
    then: "It leaves what's waiting. An open pull request stays open.",
    undo: "Ask for it again.",
    shows: (i) => `Turn down change ${String(i.change)} to the product's code.`,
    check: async (i, d) => { await changeIn(d, Number(i.change)); },
    async run(i, d) {
      const c = await changeIn(d, Number(i.change));
      await d.gtm.changes.dismiss(c.id);
      return `“${c.title}” is turned down.`;
    },
  },

  // ---- standing authority, ending it, and who's left alone (./authority.ts)
  ...AUTHORITY_ACTS,

  // ---- a yes given ahead (docs/adr/0037): an authority over one act, so many times a day

  allow: {
    label: "Allow it ahead, within limits",
    input: AllowIn,
    where: "a product",
    ahead: false,
    then: "Inside the limits it happens without asking again. Past them, it asks.",
    undo: "Ask to stop allowing it. What was already done stays done.",
    shows(i, by, packs) {
      const a = AllowIn.parse(i);
      return `${by.is === "agent" ? by.name : "Any agent"} may do this in this product without asking each time: ${ACTS[a.act]?.label ?? packActWords(packs, a.act)}.${a.only ? `\n\nOnly when ${Object.entries(a.only).map(([k, v]) => `${JSON.stringify(k)} is ${JSON.stringify(v)}`).join(" and ")}. Whatever else it sends with it isn't read first.` : ""}\n\nUp to ${a.times === 1 ? "once" : `${a.times} times`} in any ${a.per === "day" ? "24 hours" : "7 days"}, until ${fullDay(a.until)}. Agents on this computer are told apart by the name they give.`;
    },
    async check(i, d) {
      const { act, until, only } = AllowIn.parse(i);
      // One yes never covers everything that was ever connected.
      if (act === "do-with" && !(only?.capability && only.tool)) throw new GtmError("Say which one: `only` with its capability and its tool.", 400, "invalid");
      if (until < localDay()) throw new GtmError(`${until} has passed.`, 400, "invalid");
      const own = actOf(act);
      if (own?.ahead === false) throw new GtmError(`A person reads each “${own.label}” before it happens, so it can't be allowed ahead.`, 403, "not_allowed");
      const theirs = own ? undefined : (await d.gtm.statements.packs()).flatMap((g) => g.pack.acts ?? []).find((a) => a.id === act);
      if (!own && !theirs) throw new GtmError(`Nothing here does ${act}.`, 404, "not_found");
      if (theirs?.spends) throw new GtmError(`“${theirs.label}” spends money, so a number of times isn't enough of a limit. Hand a goal over with an amount instead.`, 403, "not_allowed");
    },
    run: async (i) => ((a) => `Allowed until ${shortDay(a.until)}.`)(AllowIn.parse(i)),
  },
  "stop-allowing": {
    label: "Stop allowing it ahead",
    input: z.strictObject({ act: ActId }),
    where: "a product",
    ahead: false,
    then: "Every agent has to ask for it again.",
    undo: "Allow it again.",
    shows: (i) => `Every agent has to ask again before: ${ACTS[String(i.act)]?.label ?? String(i.act)}.`,
    async run(i, d) {
      for (const h of await authorities(d.gtm)) if (h.form === "allow" && h.space === d.space && h.acts.includes(String(i.act))) await callOffUnder(d, markOf(h));
      return "Everyone has to ask again.";
    },
  },
};
// Work asked for on a paused or stopped approach waits, like its own searches.
Object.assign(ACTS, heldWhileAside({ work: ACTS.work as Act }));
export const needsOf = (id: string, input: Record<string, unknown>): "nothing" | "yes" => ((n) => (typeof n === "function" ? n(input) : (n ?? "yes")))(actOf(id)?.needs);

// By its own name only: "constructor" is on every object and does nothing here.
export const actOf = (id: string): Act | undefined => (Object.hasOwn(ACTS, id) ? ACTS[id] : undefined);

const schemas = new Map<string, Record<string, unknown>>();
const schemaOf = (id: string): Record<string, unknown> | undefined => {
  const a = ACTS[id];
  if (!a) return undefined;
  let s = schemas.get(id);
  if (!s) schemas.set(id, (s = z.toJSONSchema(a.form ?? a.input, { io: "input" }) as Record<string, unknown>));
  return s;
};
export const canDo = (id: string): Can => {
  const a = ACTS[id];
  const input = schemaOf(id);
  return { act: id, label: a?.label ?? id, ...(input ? { input } : {}), needs: a?.needs === "nothing" ? "nothing" : "yes", then: a?.then ?? "", undo: a?.undo ?? null };
};

// What an input has to be, for an act of Tract's or a pack's: the input as it'll be used, or why not.
export const checkInput = (act: string, pack: Record<string, unknown> | undefined, input: unknown): { ok: Record<string, unknown> } | { why: string } => {
  const own = actOf(act)?.input;
  try {
    const schema = own ?? (pack ? z.fromJSONSchema(pack) : z.strictObject({}));
    const r = schema.safeParse(input ?? {});
    return r.success ? { ok: r.data as Record<string, unknown> } : { why: r.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") };
  } catch (e) {
    return { why: `This act's input can't be checked: ${(e as Error).message}` };
  }
};
