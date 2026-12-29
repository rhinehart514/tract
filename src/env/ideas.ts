// Finding out what a business should do before it does it: goals, ideas for reaching them, what backs
// each one, and the step from an idea to something being tried. Nothing here has a table: like a pack or
// a yes given ahead, a goal is a statement somebody made, and how it stands is worked out when someone
// looks (ideakinds.ts says how they're shown). The one thing kept beside them is whether a quote is really on its page (src/signal/quotes.ts).

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { challengeAsk, enoughWords, exploreAsk, sumWords, wordsIn, type Sums } from "../core/ideas.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Address, Who } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { quoteId, type QuoteCheck } from "../signal/quotes.ts";
import { startFolder } from "../truth/start.ts";
import type { Act, Doing } from "./acts.ts";
import { callOff, readHanded } from "./handover.ts";
import type { Kept } from "./said.ts";

const Line = (max: number) => z.string().trim().min(1).max(max);
const Start = z.strictObject({ name: Line(60).describe("What to call it for now"), goal: Line(1000).optional().describe("What you want it to do, or what you're wondering about") });
const Goal = z.strictObject({ goal: Line(1000).describe("What you want to happen, in your own words") });
const Explore = z.strictObject({ looking: z.string().trim().max(1000).default("").describe("Anything to look at first, or to leave out, and how many you want"), into: z.string().max(500).optional().describe("The workspace to lay them out in") });
const Idea = z.strictObject({
  name: Line(80),
  says: Line(400).describe("What it is, in a sentence or two a stranger would understand"),
  who: Line(200).describe("Who it's for, narrow enough to go and find"),
  pays: Line(300).describe("Why they'd pay, or what they pay for today instead"),
  price: Line(80).optional().describe("What it would cost them"),
  wrong_if: Line(300).describe("What would show it's wrong, that somebody could go and check"),
});
const Evidence = z
  .strictObject({
    way: z.enum(["for", "against"]),
    says: Line(300).describe("What it shows, in your words"),
    words: Line(600).refine(enoughWords, "Quote at least four words, copied from the page").describe("Copied exactly from the page or the record"),
    url: z.url({ protocol: /^https?$/ }).max(600).optional().describe("The public page the words are on"),
    record: z.string().max(300).optional().describe("Or the address of something brought in here (an item, or its source) that has the words: your own search numbers, an audit, a sales export"),
  })
  .refine((e) => (e.url === undefined) !== (e.record === undefined), "Give a url or a record: one of the two");
const Amount = z.number().min(0).max(1_000_000_000);
const Assume = z.strictObject({
  people: Amount.describe("How many you could reach in a month"),
  buy: z.number().min(0).max(100).describe("How many of every 100 of them would buy"),
  price: Amount.describe("What each one pays, in dollars"),
  cost: Amount.describe("What reaching and serving them all costs that month, in dollars"),
  because: z.string().trim().max(600).default("").describe("Where these come from. Say which ones are guesses"),
});
const Try = z.strictObject({ find: z.string().trim().min(10).max(300).describe("Who to look for, in the words they'd use") });
const PutAway = z.strictObject({ why: Line(300) });
const Nothing = z.strictObject({});

// What somebody brought in can start one too.
const BROUGHT = new Set(["item", "source"]);

// ---- what was said, read back

export interface Base {
  seq: number;
  at: Address;
  by: Who;
  day: string;
  away: { why: string; by: string } | null;
}
export interface GoalRead extends Base {
  says: string;
  work: number[];
}
export interface EvidenceRead extends Base, z.infer<typeof Evidence> {
  idea: Address;
  // What a record it quotes is called, and who brought that in. Null when it's gone, or it's a page.
  source: { name: string; by: string } | null;
  check: QuoteCheck | null;
}
export interface IdeaRead extends Base, z.infer<typeof Idea> {
  goal: Address | null;
  from: Address | null;
  evidence: EvidenceRead[];
  sums: (Sums & { because: string; by: string }) | null;
  tried: Address | null;
  work: number[];
}
export interface Thinking {
  goals: GoalRead[];
  ideas: IdeaRead[];
}

// What an act made, by the address its receipt ends with.
export const made = (says: string, space: string, kind: string): Address | null => says.match(/\S+/g)?.map((w) => w.replace(/[.,;:]+$/, "")).find((w) => w.startsWith(`${encodeURIComponent(space)}/${kind}/`)) ?? null;
const startedAs = (says: string): string => / is started: (\S+)\.$/.exec(says)?.[1] ?? "";
const seqAt = (at: string | undefined, kind: string): number => ((p) => (p.kind === kind ? Number(p.id) : 0))(partsOfAddress(at ?? ""));

export const readThinking = async (gtm: Gtm, product: string): Promise<Thinking> => {
  const said = gtm.statements;
  const [here, starts] = await Promise.all([said.list(product, { is: ["want"] }), said.list("~", { is: ["want"] })]);
  const all = [...starts.filter((k) => k.s.is === "want" && k.s.act === "start"), ...here.filter((k) => k.s.is === "want" && (Object.hasOwn(IDEA_ACTS, k.s.act) || k.s.act === "work" || k.s.act === "round"))];
  if (!all.length) return { goals: [], ideas: [] };
  const settled = await said.settledBy(all.map((k) => k.seq));
  const done = all.flatMap((k) => { const s = settled.get(k.seq); return k.s.is === "want" && s?.yes && s.state === "done" ? [{ k, s, act: k.s.act, on: k.s.on, input: k.s.input }] : []; }).sort((a, b) => a.s.order - b.s.order);

  // The last word on each: put away, or brought back since.
  const away = new Map<string, Base["away"]>();
  const work = new Map<string, number[]>();
  const base = (k: Kept, kind: "goal" | "idea" | "evidence"): Base => ((at) => ({ seq: k.seq, at, by: k.by, day: k.day, away: null }))(addressOf(product, kind, String(k.seq)));
  const goals = new Map<number, GoalRead>();
  const ideas = new Map<number, IdeaRead>();
  const evidence = new Map<number, EvidenceRead>();
  for (const { k, s, act, on, input } of done) {
    if (act === "start") {
      const i = Start.safeParse(input);
      if (i.success && i.data.goal && startedAs(s.says) === product) goals.set(k.seq, { ...base(k, "goal"), says: i.data.goal, work: [] });
    } else if (act === "goal") {
      const i = Goal.safeParse(input);
      if (i.success) goals.set(k.seq, { ...base(k, "goal"), says: i.data.goal, work: [] });
    } else if (act === "idea") {
      const i = Idea.safeParse(input);
      const from = ideas.get(seqAt(on, "idea"));
      const goal = goals.get(seqAt(on, "goal"));
      if (i.success) ideas.set(k.seq, { ...base(k, "idea"), ...i.data, goal: goal?.at ?? from?.goal ?? null, from: from?.at ?? (on && BROUGHT.has(partsOfAddress(on).kind) ? on : null), evidence: [], sums: null, tried: null, work: [] });
    } else if (act === "evidence") {
      const i = Evidence.safeParse(input);
      const idea = ideas.get(seqAt(on, "idea"));
      if (!i.success || !idea) continue;
      const e: EvidenceRead = { ...base(k, "evidence"), ...i.data, idea: idea.at, check: null, source: null };
      evidence.set(k.seq, e);
      idea.evidence.push(e);
    } else if (act === "assume") {
      const i = Assume.safeParse(input);
      const idea = ideas.get(seqAt(on, "idea"));
      if (i.success && idea) idea.sums = { ...i.data, by: k.by.name };
    } else if (act === "try") {
      const idea = ideas.get(seqAt(on, "idea"));
      if (idea) idea.tried = made(s.says, product, "version");
    } else if (act === "put-away" && on) away.set(on, { why: typeof input?.why === "string" ? input.why : "", by: k.by.name });
    else if (act === "bring-back" && on) away.delete(on);
    const id = Number(partsOfAddress(made(s.says, product, "work") ?? "").id);
    if (on && id && ["work", "explore", "challenge", "round"].includes(act)) work.set(on, [...(work.get(on) ?? []), id]);
  }
  const checks = await gtm.quotes.of([...evidence.values()].flatMap((e) => (e.url ? [quoteId(e.url, e.words)] : [])));
  for (const e of evidence.values())
    if (e.url) e.check = checks.get(quoteId(e.url, e.words)) ?? null;
    else if (e.record) Object.assign(e, await inRecord(gtm, product, e.record, e.words));
  for (const x of [...goals.values(), ...ideas.values(), ...evidence.values()]) x.away = away.get(x.at) ?? null;
  for (const x of [...goals.values(), ...ideas.values()]) x.work = work.get(x.at) ?? [];
  const newest = <T extends Base>(m: Map<number, T>) => [...m.values()].sort((a, b) => b.seq - a.seq);
  return { goals: newest(goals), ideas: newest(ideas) };
};

// Whether words are in something brought in. It's here already, so it's looked at each time and nothing is kept.
const inRecord = async (gtm: Gtm, product: string, record: Address, words: string): Promise<Pick<EvidenceRead, "check" | "source">> => {
  const { space, kind, id } = partsOfAddress(record);
  const dot = kind === "item" ? id.lastIndexOf(".") : id.length;
  const s = space === product && BROUGHT.has(kind) ? await gtm.brought.read(product, id.slice(0, dot)) : null;
  const items = s?.items.filter((i) => kind === "source" || i.n === Number(id.slice(dot + 1))) ?? [];
  const is = (state: QuoteCheck["state"], why = "") => ({ state, why, tries: 1, at: "" });
  if (!s || !items.length) return { check: is("unread", "it was taken out"), source: null };
  return { check: is(items.some((i) => wordsIn(i.text, words)) ? "found" : "missing"), source: { name: s.name, by: s.by.name } };
};

// How many pages say so, for and against: each page once, and only the ones Tract found the words on.
// A business's own records are counted beside them, never with them: whoever brought one in could have
// written it, and nobody outside has.
export const backing = (i: Pick<IdeaRead, "evidence">): { for: number; against: number; unchecked: number; own: { for: number; against: number } } => {
  const live = i.evidence.filter((e) => !e.away);
  const found = (way: string) => live.filter((e) => e.way === way && e.check?.state === "found");
  const pages = (way: string) => new Set(found(way).flatMap((e) => (e.url ? [e.url.replace(/#.*$/, "")] : []))).size;
  const records = (way: string) => new Set(found(way).flatMap((e) => (e.record ? [e.record] : []))).size;
  return { for: pages("for"), against: pages("against"), own: { for: records("for"), against: records("against") }, unchecked: live.filter((e) => !e.check).length };
};

// ---- acts

const on = async <K extends "goal" | "idea">(d: Doing, kind: K): Promise<K extends "goal" ? GoalRead : IdeaRead> => {
  const t = await readThinking(d.gtm, d.space);
  const x = (kind === "goal" ? t.goals : t.ideas).find((y) => y.at === d.on);
  if (!x) throw new GtmError(`Say which ${kind}, in \`on\`: ${addressOf(d.space, kind, "…")}.`, 404, "not_found");
  return x as K extends "goal" ? GoalRead : IdeaRead;
};
const anyOn = async (d: Doing): Promise<Base> => {
  const t = await readThinking(d.gtm, d.space);
  const x = [...t.goals, ...t.ideas, ...t.ideas.flatMap((i) => i.evidence)].find((y) => y.at === d.on);
  if (!x) throw new GtmError("Say which goal, idea or piece of evidence, in `on`.", 404, "not_found");
  return x;
};
export const send = async (d: Doing, instruction: string, asked: string): Promise<string> => {
  const r = await d.gtm.requests.file(d.space, [], instruction, asked.slice(0, 300));
  const at = addressOf(d.space, "work", String(r.id));
  if (r.status === "running") return `Someone is already on it: ${at}.`;
  if (!d.runner) return `Saved as ${at}. No agent can start from here, so the next one that connects picks it up.`;
  await d.runner.run(r, await d.gtm.truth.repoOf(d.space));
  return `${d.runner.name} started: ${at}.`;
};
const same = (a: string, b: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() === b.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const IDEA_ACTS: Record<string, Act> = {
  start: {
    label: "Start a business",
    input: Start,
    where: "~",
    ahead: false,
    then: "It gets a place of its own here, with its files in one folder. No code is needed, and nobody hears about it.",
    undo: "Take it off Tract's list. The folder stays until you delete it.",
    shows: (i) => ((s) => [s.name, s.goal].filter(Boolean).join("\n\n"))(Start.parse(i)),
    async run(i, d) {
      const { name } = Start.parse(i);
      const dir = startFolder(name, (await d.gtm.truth.list()).map((p) => p.id));
      const { product } = await d.gtm.truth.register(dir);
      return `“${name}” is started: ${product}.`;
    },
  },
  goal: {
    label: "Set a goal",
    input: Goal,
    where: "a product",
    needs: "nothing",
    then: "It stays here until you put it away, with everything done about it. Nothing starts by itself.",
    undo: "Put it away.",
    shows: (i) => Goal.parse(i).goal,
    run: async () => "The goal is set.",
  },
  explore: {
    label: "Look for ideas",
    input: Explore,
    where: "a goal, or anything else to look around from",
    then: "An agent searches the web for different ways to do this and brings them back, with pages that back them and pages that don't. It stays within the day's budget and contacts nobody.",
    undo: "Stop it any time.",
    shows: (i) => ["Look for ideas", Explore.parse(i).looking].filter(Boolean).join("\n\n"),
    async run(i, d) {
      const x = Explore.parse(i);
      if (x.into || partsOfAddress(d.on ?? "").kind !== "goal") {
        const [{ handOff }, { intoOf }] = await Promise.all([import("./runs.ts"), import("./workspaces.ts")]);
        return handOff(d, { verb: "explore", words: x.looking, on: d.on && d.on !== d.space ? [d.on] : [], into: intoOf(d, x.into) });
      }
      const g = await on(d, "goal");
      return send(d, exploreAsk(d.space, g.at, g.says, 5, Explore.parse(i).looking), `Look for ideas: ${g.says}`);
    },
  },
  idea: {
    label: "Add an idea",
    input: Idea,
    where: "a goal, another idea it grew from, something brought in (an item or its source), or a product",
    needs: "nothing",
    then: "It's put beside the others, as a guess until something backs it.",
    undo: "Put it away.",
    shows: (i) => ((x) => `${x.name}. ${x.says}\n\nFor ${x.who}. They'd pay because: ${x.pays}\n\nWrong if: ${x.wrong_if}`)(Idea.parse(i)),
    async check(i, d) {
      const t = await readThinking(d.gtm, d.space);
      const kind = partsOfAddress(d.on ?? "").kind;
      if (kind && !BROUGHT.has(kind) && ![...t.goals, ...t.ideas].some((x) => x.at === d.on)) throw new GtmError("An idea goes on a goal, or on what it grew from: another idea, or something brought in.", 404, "not_found");
      const had = t.ideas.find((x) => same(x.name, String(i.name)));
      if (had) throw new GtmError(`There's already an idea called “${had.name}”${had.away ? `, put away: ${had.away.why}` : ""}: ${had.at}. Add evidence to it, or give a different idea a different name.`, 409, "invalid");
    },
    run: async (i) => `“${String(i.name)}” is added.`,
  },
  evidence: {
    label: "Add evidence",
    input: Evidence,
    where: "an idea",
    needs: "nothing",
    then: "Tract opens the page, or the record you brought in, and looks for the words. It counts once they're found there. Your own records are counted apart from what other people's pages say.",
    undo: "Put it away.",
    shows: (i) => ((e) => `${e.way === "for" ? "For it" : "Against it"}: ${e.says}\n\n“${e.words}”\n\n${e.url ?? e.record ?? ""}`)(Evidence.parse(i)),
    async check(i, d) {
      const e = Evidence.parse(i);
      if ((await on(d, "idea")).evidence.some((x) => x.url === e.url && x.record === e.record && same(x.words, e.words))) throw new GtmError("That's there already.", 409, "invalid");
      if (e.record === undefined) return;
      // Rows can name people, so whoever can't see them here can't ask what's in one either.
      if (!d.people) throw new GtmError("What was brought in can hold people's details, and this key can't see those.", 403, "invalid");
      const { check } = await inRecord(d.gtm, d.space, e.record, e.words);
      if (check?.state === "unread") throw new GtmError(`There's nothing brought in at ${e.record}. Look at kind "source" for what's here.`, 404, "not_found");
      if (check?.state === "missing") throw new GtmError("Those words aren't in that record. Copy them exactly as they are there.", 400, "invalid");
    },
    run: async (i) => (i.url ? "Added. Tract is checking the page." : "Added. The words are in that record."),
  },
  assume: {
    label: "Change its numbers",
    input: Assume,
    where: "an idea",
    needs: "nothing",
    then: "They take the place of the ones before, with who set them. They're guesses, and say so.",
    undo: "Set them back.",
    shows: (i) => ((s) => [sumWords(s), s.because].filter(Boolean).join("\n\n"))(Assume.parse(i)),
    check: async (_, d) => { await on(d, "idea"); },
    run: async (i) => sumWords(Assume.parse(i)),
  },
  challenge: {
    label: "Try to prove it wrong",
    input: Nothing,
    where: "an idea",
    then: "An agent goes looking for what's against it: who does it already, who tried and stopped, who wouldn't pay. It stays within the day's budget and contacts nobody.",
    undo: "Stop it any time.",
    shows: () => "Try to prove it wrong",
    check: async (_, d) => { await on(d, "idea"); },
    async run(_, d) {
      const x = await on(d, "idea");
      return send(d, challengeAsk(d.space, x.at, x.name, x.says, x.wrong_if), `Try to prove it wrong: ${x.name}`);
    },
  },
  try: {
    label: "Try it for real",
    input: Try,
    where: "an idea",
    then: "It becomes a version of its own, with its buyer, promise and price, and Tract looks for people for it each day, within the day's budget. Nobody is contacted.",
    undo: "Drop the version. The idea stays.",
    shows: (i) => `Try it for real\n\n${Try.parse(i).find}`,
    async check(_, d) {
      const x = await on(d, "idea");
      if (x.away) throw new GtmError("It was put away. Bring it back first.", 409, "invalid");
      if (await triedNow(d.gtm, d.space, x)) throw new GtmError(`It's being tried already: ${x.tried ?? ""}.`, 409, "invalid");
    },
    async run(i, d) {
      const x = await on(d, "idea");
      const b = await d.gtm.truth.startBranch(d.space, { name: x.name.slice(0, 60), version: x.says, promise: x.says.slice(0, 200), buyer: x.who.slice(0, 120), ...(x.price ? { price: x.price } : {}), find: Try.parse(i).find });
      await d.gtm.activity.record(d.space, { page: b.page, who: d.by.is === "person" ? "you" : d.by.name, kind: "page", said: `Started trying “${x.name}”`, cards: [] });
      await d.gtm.setJob(d.space, b.card, { on: true, every: "day" });
      return `“${x.name}” is being tried: ${addressOf(d.space, "version", b.page)}.`;
    },
  },
  "put-away": {
    label: "Put it away",
    input: PutAway,
    where: "a goal, an idea, or a piece of evidence",
    then: "It leaves what's in front of you and stops counting. It's kept, with why, so nobody brings it up again as new.",
    undo: "Bring it back.",
    shows: (i) => `Put it away\n\n${PutAway.parse(i).why}`,
    check: async (_, d) => { await anyOn(d); },
    async run(_, d) {
      // A goal put away has nobody working on it.
      const g = (await readThinking(d.gtm, d.space)).goals.find((x) => x.at === d.on);
      const h = g && (await readHanded(d.gtm, d.space, [g])).get(g.at);
      if (h) await callOff(d, h);
      return "Put away.";
    },
  },
  "bring-back": {
    label: "Bring it back",
    input: Nothing,
    where: "a goal, an idea, or a piece of evidence that was put away",
    then: "It's with the others again, as it was.",
    undo: "Put it away again.",
    shows: () => "Bring it back",
    check: async (_, d) => { await anyOn(d); },
    run: async () => "It's back.",
  },
};
// Being tried now: the version it became can have been dropped since.
const triedNow = async (gtm: Gtm, product: string, x: IdeaRead): Promise<boolean> => {
  const id = partsOfAddress(x.tried ?? "").id;
  return id !== "" && (await gtm.branches(product)).some((b) => b.id === id);
};

// ---- the pages themselves

const AGAIN = 24 * 3_600_000;
const TRIES = 3;
const AT_ONCE = 4;
// Opens every page nobody has looked at yet, and the ones that didn't open again a day later, three
// times at most. Says how many it looked at.
export const checkEvidence = async (gtm: Gtm, now = Date.now()): Promise<number> => {
  const due = new Map<string, { url: string; words: string }>();
  for (const p of await gtm.truth.list())
    for (const i of (await readThinking(gtm, p.id)).ideas)
      for (const e of i.evidence)
        if (e.url && !e.away && (!e.check || (e.check.state === "unread" && e.check.tries < TRIES && now - Date.parse(e.check.at) > AGAIN))) due.set(quoteId(e.url, e.words), { url: e.url, words: e.words });
  const left = [...due.values()];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let e = left.shift(); e; e = left.shift()) await gtm.quotes.check(e.url, e.words);
  }));
  return due.size;
};
// While Tract is open: now, whenever something is said, and each hour for the ones to try again.
export const watchEvidence = async (gtm: Gtm): Promise<() => Promise<void>> => {
  let running: Promise<unknown> | null = null;
  let again = false;
  let stopped = false;
  const look = (): void => {
    if (stopped) return;
    if (running) return void (again = true);
    running = checkEvidence(gtm).catch(() => undefined).finally(() => {
      running = null;
      if (again) {
        again = false;
        look();
      }
    });
  };
  const off = await gtm.store.changes((table) => {
    if (table === "env_settled" || table === "*") look();
  });
  const hourly = setInterval(look, 3_600_000);
  hourly.unref();
  look();
  return async () => {
    stopped = true;
    clearInterval(hourly);
    await off();
    await (running ?? Promise.resolve());
  };
};
