// A goal's bets, each with what it said it would show and what it may use (docs/adr/0058). Three things
// are said: what a bet has to show (set-terms), what the person puts in (give-resources), and who works
// on what (take-turn, end-turn). The rest is worked out from what happened: how far each got, what each
// used, and who's next (src/core/terms.ts, src/core/allocate.ts).

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { amountWords, NONE, SCARCE, SCARCE_WORDS, split, type Amounts, type Bet, type Scarce, type Share, type Split } from "../core/allocate.ts";
import { localDay, realDay, shortDay } from "../core/dates.ts";
import { countOf, atMs, MONEY_KINDS, OUTCOME_KINDS, type Outcome } from "../core/outcomes.ts";
import { judge, OWN, termsWords, type Counts, type Judged, type Terms } from "../core/terms.ts";
import { heldOf } from "../core/whose.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Address, State } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { canDo, needsOf, type Act, type Doing } from "./acts.ts";
import { askOf, decide } from "./authority.ts";
import { costOf, MAY } from "./handover.ts";
import { lifeAt, turnsIn } from "./forks.ts";
import { backing, readThinking, type GoalRead, type IdeaRead } from "./ideas.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { names, plainAddress, saidAt, type Kept, type Settled } from "./said.ts";
import { someonesIn } from "./whose.ts";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day is YYYY-MM-DD").refine(realDay, "not a real day");
const Amount = z.number().min(0).max(1_000_000_000);
const Of = z.string().trim().min(1).max(80).regex(/^[\p{L}\p{N}_./ -]+$/u).describe(`What's counted: ${OUTCOME_KINDS.slice(0, 11).join(", ")}; ${Object.entries(OWN).map(([k, v]) => `${k} (${v})`).join(", ")}; a number read here (clicks, impressions); or a tool's own event by name`);
const TestIn = z
  .strictObject({
    of: Of,
    at_least: Amount.optional(),
    at_most: Amount.optional(),
    page: z.string().regex(/^\/\S*$/, "a page is its path: /prices").max(300).optional().describe("Only on this page, for a number read from a site"),
    out_of: z.strictObject({ of: Of, at_least: z.number().int().min(1).max(1_000_000_000).describe("How many of these there have to be before it says anything") }).optional().describe("Then the number is how many in every 100 of these"),
    each_under: Amount.optional().describe("What each may cost at most, in dollars, all the bet's spending counted"),
  })
  .refine((t) => (t.at_least === undefined) !== (t.at_most === undefined), "Give `at_least` or `at_most`: one of the two");
const TermsIn = z
  .strictObject({
    steps: z.array(z.strictObject({ if: z.array(TestIn).min(1).max(5).describe("All of these"), by: Day })).min(1).max(5).describe("What it has to show to go on, in order. Each one shown doubles what it may use. Start with something cheap and soon"),
    stop: z.array(TestIn).max(5).default([]).describe("Any one of these ends it"),
  })
  .refine((t) => t.steps.every((s, i) => i === 0 || (t.steps[i - 1]?.by ?? "") <= s.by), "Each step's day is on or after the one before")
  .refine((t) => t.steps.every((s) => s.if.every((x) => x.at_least !== undefined || x.out_of)), "A step asks for something to have happened: give `at_least`, or a share `out_of` enough of them")
  .refine((t) => t.stop.every((x) => x.at_least !== undefined || x.out_of), "“At most” is true before anything has begun. To stop on too few, say `out_of` how many");
const PoolIn = z.strictObject({
  work: z.number().min(0.5).max(100_000).describe("Dollars of agents' work, for all the bets together").meta({ title: "Agents' work, in dollars" }),
  money: z.number().min(0).max(1_000_000).default(0).describe("Dollars they may ask to spend on anything else").meta({ title: "Money to spend" }),
  decisions: z.number().int().min(0).max(1000).default(5).describe("How many times they may ask you something").meta({ title: "Your decisions" }),
  people: z.number().int().min(0).max(100_000).default(0).describe("How many people may be written to").meta({ title: "People to write to" }),
  at_once: z.number().int().min(1).max(50).default(3).describe("The most bets worked on at the same moment").meta({ title: "At the same time" }),
  until: Day.describe("The last day any of it may be used").meta({ title: "Last day" }),
});
const TakeTurn = z.strictObject({ minutes: z.number().int().min(5).max(1440).default(60).describe("How long you'll need") });
const EndTurn = z.strictObject({ spent: z.number().min(0).max(100_000).optional().describe("What your work on it cost, in dollars. Left out, it counts as all you were given"), note: z.string().trim().max(1000).default("").describe("What the next one on it should know") });

// ---- what was said, read back

interface Turn {
  seq: number;
  by: string;
  key: string;
  since: string;
  until: number;
  gave: number;
  spent: number | null;
  note: string;
  ended: boolean;
}
export interface BetRead {
  idea: IdeaRead;
  terms: (Terms & { by: string; day: string; at: string; late: boolean }) | null;
  judged: Judged | null;
  turns: Turn[];
  bet: Bet;
  share: Share;
}
export interface Portfolio {
  goal: GoalRead;
  pool: z.infer<typeof PoolIn> & { by: string; since: string };
  bets: BetRead[];
  split: Split;
}
type Want = Kept & { s: Extract<Kept["s"], { is: "want" }> };
type Done = { k: Want; s: Settled };
const SAYS = ["set-terms", "give-resources", "take-turn", "end-turn"];
const YOURS = /^Yours: (\S+), with \$(\d+(?:\.\d+)?)/;

export const termsOf = async (gtm: Gtm, product: string): Promise<Map<Address, NonNullable<BetRead["terms"]>>> => read(await said(gtm, product, null)).terms;
const said = async (gtm: Gtm, product: string, mine: number | null): Promise<Done[]> => {
  const wants = await gtm.statements.wants(product, SAYS);
  const settled = await gtm.statements.settledBy(wants.map((k) => k.seq));
  const order = mine === null ? 0 : (settled.get(mine)?.order ?? 0);
  return wants.flatMap((k) => ((s) => (k.s.is === "want" && s?.yes && (s.state === "done" || (mine !== null && s.state === "started" && s.order <= order)) ? [{ k: k as Want, s }] : []))(settled.get(k.seq))).sort((a, b) => a.s.order - b.s.order);
};
// What a goal shares out is the goal's own: said on either, it's the same.
const goalAt = (on: Address | null | undefined): Address => plainAddress(on ?? "").replace(/^([^/]+)\/share\//, "$1/goal/");
const read = (all: Done[]) => {
  const terms = new Map<Address, NonNullable<BetRead["terms"]>>();
  const pools = new Map<Address, Portfolio["pool"]>();
  const turns = new Map<Address, Turn[]>();
  for (const { k, s } of all) {
    const on = k.s.on === undefined ? "" : plainAddress(k.s.on);
    if (k.s.act === "set-terms") {
      const i = TermsIn.safeParse(k.s.input);
      if (i.success) terms.set(on, { ...i.data, by: k.by.name, day: k.day, at: s.at, late: (turns.get(on)?.length ?? 0) > 0 });
    } else if (k.s.act === "give-resources") {
      const i = PoolIn.safeParse(k.s.input);
      if (i.success) pools.set(goalAt(k.s.on), { ...i.data, by: s.by, since: s.at });
    } else if (k.s.act === "take-turn") {
      const m = YOURS.exec(s.says);
      const i = TakeTurn.safeParse(k.s.input ?? {});
      if (m?.[1] && i.success) turns.set(m[1], [...(turns.get(m[1]) ?? []), { seq: k.seq, by: k.by.name, key: k.key, since: s.at, until: atMs(s.at) + i.data.minutes * 60_000, gave: Number(m[2]), spent: null, note: "", ended: false }]);
    } else {
      const i = EndTurn.safeParse(k.s.input ?? {});
      const t = turns.get(on)?.findLast((x) => !x.ended);
      if (i.success && t) Object.assign(t, { ended: true, spent: i.data.spent ?? null, note: i.data.note });
    }
  }
  return { terms, pools, turns };
};

// ---- what each has used, and what came of it

// A yes or no a person gave to this very ask, and not one given ahead.
const ASKED = /^sha256:/;
export const refOfBet = (x: Pick<IdeaRead, "seq">): string => `idea-${x.seq}`;

interface Facts {
  product: string;
  wants: Want[];
  settled: Map<number, Settled>;
  requests: Awaited<ReturnType<Gtm["requests"]["list"]>>;
  assets: Awaited<ReturnType<Gtm["assets"]["list"]>>;
  outcomes: Outcome[];
  named: Kept[];
  people: Awaited<ReturnType<typeof someonesIn>>;
}
const gather = async (gtm: Gtm, product: string): Promise<Facts> => {
  const [all, requests, assets, outcomes, named, people] = await Promise.all([gtm.statements.list(product, { is: ["want"] }), gtm.requests.list(product), gtm.assets.list(product), gtm.outcomes.list(product), gtm.statements.list(product, { is: ["saw"], named: true }), someonesIn(gtm, product)]);
  // Only what was asked about an idea or the version it's tried as: whose it is follows from that.
  const wants = all.filter((k): k is Want => k.s.is === "want" && !SAYS.includes(k.s.act) && [k.s.on, k.s.for].some((a) => a !== undefined && /\/(idea|version)\//.test(a)));
  return { product, wants, settled: await gtm.statements.settledBy(wants.map((k) => k.seq)), requests, assets, outcomes, named, people };
};
const isOn = (k: Want, idea: IdeaRead): boolean => [k.s.on, k.s.for].some((a) => a !== undefined && (plainAddress(a) === idea.at || (idea.tried !== null && plainAddress(a) === idea.tried)));
const cents = (n: number): number => Math.round(n * 100) / 100;

const usedBy = async (gtm: Gtm, f: Facts, idea: IdeaRead, turns: Turn[]): Promise<Amounts> => {
  const used = { ...NONE };
  const version = idea.tried ? partsOfAddress(idea.tried).id : null;
  for (const r of f.requests) if (idea.work.includes(r.id) || names(r.instruction, idea.at) || (idea.tried && names(r.instruction, idea.tried))) used.work += r.costUsd ?? (r.status === "running" ? (MAY.work?.most ?? 0) : 0);
  // What a turn cost, where its agent said. Going on now or never said, it's all it was given.
  for (const t of turns) used.work += t.spent ?? t.gave;
  const who = new Set<string>();
  let unnamed = 0;
  for (const k of f.wants.filter((x) => isOn(x, idea))) {
    const s = f.settled.get(k.seq);
    const input = k.s.input ?? {};
    if (k.by.is !== "person" && needsOf(k.s.act, input) === "yes" && (!s || ASKED.test(s.over))) used.decisions++;
    if (s && (!s.yes || s.state === "failed")) continue;
    const a = await askOf(gtm, { space: f.product, act: k.s.act, input, key: k.key, by: k.by.name });
    for (const t of a.reach?.to ?? []) who.add(t);
    used.money += a.reach?.cost ?? (k.s.spends === undefined ? 0 : s ? ((c) => c.holds + c.spent)(await costOf(gtm, f.product, k, s)) : k.s.spends);
  }
  if (version) for (const a of f.assets) if (a.gtm === version) unnamed += a.items.length ? a.items.filter((i) => i.delivered).length : a.delivered ? 1 : 0;
  used.people = who.size + unnamed;
  used.work = cents(used.work);
  used.money = cents(used.money);
  return used;
};
const countsFor = async (gtm: Gtm, f: Facts, idea: IdeaRead, t: NonNullable<BetRead["terms"]>, used: Amounts): Promise<Counts> => {
  const version = idea.tried ? partsOfAddress(idea.tried).id : null;
  const copy = new Set(version ? f.assets.filter((a) => a.gtm === version).map((a) => a.id) : []);
  // Only what came since it said what it would show: what was there before proves nothing about it.
  const mine = f.outcomes.filter((o) => ((o.asset !== null && copy.has(o.asset)) || o.ref === refOfBet(idea)) && o.createdAt >= t.at && o.observedAt.slice(0, 10) >= t.day);
  // Money is counted once a person or its own tool says so. Anything else an agent writes down counts when
  // it comes with that tool's own id, to look it up by, and it's told apart.
  const own = (o: Outcome) => MONEY_KINDS.includes(o.kind) || /^(you|tract)$/i.test(o.createdBy);
  const counted = mine.filter((o) => own(o) || o.sourceRef !== null);
  const total = (os: Outcome[]) => ({ n: os.reduce((n, o) => n + countOf(o), 0), word: os.filter((o) => !own(o)).reduce((n, o) => n + countOf(o), 0) });
  const b = backing(idea);
  const here = new Set(f.named.flatMap((k) => (k.s.is === "saw" && k.s.words?.about !== undefined && plainAddress(k.s.words.about) === idea.at ? [saidAt(f.product, k.seq)] : [])));
  const people = f.people.filter((p) => !p.out && heldOf(p)?.state === "found" && p.all.some((s) => here.has(s.at))).length;
  const words = [...t.steps.flatMap((s) => s.if), ...t.stop].flatMap((x) => [x, ...(x.out_of ? [{ of: x.out_of.of, page: x.page }] : [])]);
  const read = new Map<string, Awaited<ReturnType<Gtm["record"]["happened"]>>["lines"]>();
  for (const w of words)
    if (!Object.hasOwn(OWN, w.of) && !(OUTCOME_KINDS as readonly string[]).includes(w.of) && !read.has(w.page ?? "")) read.set(w.page ?? "", await gtm.record.happened({ product: f.product, ...(w.page ? { pages: [w.page] } : {}) }).then((h) => h.lines, () => []));
  const ours: Record<keyof typeof OWN, number> = {
    people,
    reached: used.people,
    for: b.for,
    against: b.against,
    earned: cents(counted.filter((o) => o.currency === "USD").reduce((n, o) => n + o.value, 0)),
    spent: cents(used.work + used.money),
  };
  return (of, page) => {
    if (Object.hasOwn(ours, of)) return { n: ours[of as keyof typeof OWN], word: 0 };
    if ((OUTCOME_KINDS as readonly string[]).includes(of)) return total(counted.filter((o) => o.kind === of));
    const events = f.outcomes.some((o) => o.event === of);
    if (events) return total(counted.filter((o) => o.event === of));
    const lines = (read.get(page ?? "") ?? []).filter((l) => l.metric.toLowerCase() === of.toLowerCase());
    return lines.length ? { n: lines.reduce((n, l) => n + l.days.filter((d) => d.day >= t.day).reduce((m, d) => m + (d.value ?? 0), 0), 0), word: 0 } : null;
  };
};

// What was asked for that nothing here has ever counted. A tool's own event may still come, so it's said and
// not refused; but until one does, the idea can't be given more.
const nobodyCounts = async (gtm: Gtm, product: string, t: Terms): Promise<string[]> => {
  const of = new Set([...t.steps.flatMap((s) => s.if), ...t.stop].flatMap((x) => [x.of, ...(x.out_of ? [x.out_of.of] : [])]));
  const odd = [...of].filter((x) => !Object.hasOwn(OWN, x) && !(OUTCOME_KINDS as readonly string[]).includes(x));
  if (!odd.length) return [];
  const [outcomes, lines] = await Promise.all([gtm.outcomes.list(product), gtm.record.happened({ product }).then((h) => h.lines, () => [])]);
  return odd.filter((x) => !outcomes.some((o) => o.event === x) && !lines.some((l) => l.metric.toLowerCase() === x.toLowerCase()));
};

const OVER: Partial<Record<Judged["is"], string>> = { stop: "It hit what it said would end it.", late: "Its day passed without what it had to show.", met: "It has shown all it set out to. Take it in, keep it running, or say what it has to show next." };
// Every goal that was given something, or the one asked for. `mine`: read by a turn being taken now.
export const readPortfolios = async (gtm: Gtm, product: string, o: { goal?: Address; mine?: number | null; today?: string; now?: number } = {}): Promise<Portfolio[]> => {
  const { terms, pools, turns } = read(await said(gtm, product, o.mine ?? null));
  if (![...pools.keys()].some((g) => o.goal === undefined || g === o.goal)) return [];
  const [t, f, life] = await Promise.all([readThinking(gtm, product), gather(gtm, product), turnsIn({ said: gtm.statements, product })]);
  const now = o.now ?? Date.now();
  const today = o.today ?? localDay();
  return Promise.all(
    t.goals.flatMap((goal) => ((pool) => (pool && (o.goal === undefined || goal.at === o.goal) ? [{ goal, pool }] : []))(pools.get(goal.at))).map(async ({ goal, pool }): Promise<Portfolio> => {
      const some = await Promise.all(
        t.ideas.filter((i) => i.goal === goal.at).reverse().map(async (idea, order): Promise<Omit<BetRead, "share">> => {
          const mine = turns.get(idea.at) ?? [];
          const used = await usedBy(gtm, f, idea, mine);
          const own = terms.get(idea.at) ?? null;
          const judged = own ? judge(own, await countsFor(gtm, f, idea, own, used), today) : null;
          const is = lifeAt(life, [idea.at, idea.tried]).is;
          const over = goal.away || goal.phase !== "open" ? "The goal isn't open." : idea.away ? `Put away: ${idea.away.why}` : is === "stopped" ? "It was stopped." : is === "paused" ? "It's paused." : is === "taken" ? "It's part of the business now." : judged ? (OVER[judged.is] ?? null) : null;
          return { idea, terms: own, judged, turns: mine, bet: { at: idea.at, level: judged ? judged.level : null, over, far: judged?.far ?? 0, used, turns: mine.length, busy: mine.some((x) => !x.ended && x.until > now), order: idea.order ?? order + 1_000_000 } };
        }),
      );
      const s = split(pool, some.map((x) => x.bet), today);
      return { goal, pool, split: s, bets: some.map((x, i) => ({ ...x, share: s.shares[i] as Share })) };
    }),
  );
};

// Why an agent's ask about a bet goes past what the bet has, or null. What's free and reaches nobody is
// never held back, and a person's own ask isn't either.
export const pastShare = async (gtm: Gtm, x: { space: string; act: string; input: Record<string, unknown>; on?: Address | undefined; for?: Address | undefined; spends?: number | undefined; key: string; by: string }, today: string): Promise<string | null> => {
  const ats = [x.on, x.for].flatMap((a) => (a === undefined ? [] : [plainAddress(a)])).filter((a) => ["idea", "version"].includes(partsOfAddress(a).kind));
  if (!ats.length || needsOf(x.act, x.input) === "nothing" || ["stop-fork", "pause-fork", "put-away"].includes(x.act)) return null;
  const b = (await readPortfolios(gtm, x.space, { today })).flatMap((p) => p.bets).find((y) => ats.includes(y.idea.at) || (y.idea.tried !== null && ats.includes(y.idea.tried)));
  if (!b) return null;
  const name = `“${b.idea.name}”`;
  if (b.bet.over || b.bet.level === null) return `${name} gets nothing more: ${b.bet.over ?? "nobody has said what it has to show. Want `set-terms` on it first."}`;
  const a = await askOf(gtm, x);
  const need: Partial<Amounts> = { work: Object.hasOwn(MAY, x.act) ? (MAY[x.act]?.most ?? 0) : 0, money: a.reach?.cost ?? x.spends ?? 0, people: a.reach?.to.length ?? 0 };
  const short = (["work", "money", "people"] as const).find((k) => (need[k] ?? 0) > b.share.left[k]);
  if (short) return `That could take ${amountWords(short, need[short] ?? 0)}, and ${name} has ${amountWords(short, b.share.left[short])} left this round. It gets more once it shows what it has to. ${b.judged?.says ?? ""}`;
  if (b.share.left.decisions < 1) {
    const covered = await decide(gtm, a, x.for === undefined ? undefined : plainAddress(x.for), today);
    if (!covered || !("mark" in covered)) return `${name} has asked the person as often as it may this round. Go as far as you can without them, or show what it has to first. ${b.judged?.says ?? ""}`;
  }
  return null;
};

// ---- acts

const ideaOn = async (d: Doing): Promise<IdeaRead> => {
  const i = (await readThinking(d.gtm, d.space)).ideas.find((x) => x.at === plainAddress(d.on ?? ""));
  if (!i) throw new GtmError(`Say which idea, in \`on\`: ${addressOf(d.space, "idea", "…")}.`, 404, "not_found");
  return i;
};
const goalOn = async (d: Doing): Promise<GoalRead> => {
  const g = (await readThinking(d.gtm, d.space)).goals.find((x) => x.at === goalAt(d.on));
  if (!g || g.away) throw new GtmError(`Say which goal, in \`on\`: ${addressOf(d.space, "goal", "…")}.`, 404, "not_found");
  return g;
};
const leftWords = (a: Amounts): string => (["money", "decisions", "people"] as Scarce[]).map((k) => amountWords(k, a[k])).join(", ");
const takeRun = async (d: Doing): Promise<string> => {
  const goal = goalAt(d.on);
  let why = "";
  // Said first, then checked: two reaching at once see each other, and the later one takes the next.
  for (let i = 0; i < 10 && d.seq !== null; i++) {
    const [p] = await readPortfolios(d.gtm, d.space, { goal, mine: d.seq });
    if (!p?.split.next) {
      why = p?.split.why ?? "";
      break;
    }
    const b = p.bets.find((x) => x.idea.at === p.split.next?.at) as BetRead;
    // A turn is part of a round, so one whose agent never says what it cost doesn't use up all of it.
    const give = cents(Math.min(b.share.left.work, Math.max(0.5, b.share.may.work / 3)));
    await d.gtm.statements.became(d.seq, "started", `Yours: ${b.idea.at}, with $${give}.`);
    const [after] = await readPortfolios(d.gtm, d.space, { goal, mine: d.seq });
    const going = after?.bets.flatMap((x) => x.turns.filter((t) => !t.ended && t.until > Date.now()).map((t) => ({ t, at: x.idea.at }))) ?? [];
    const first = going.filter((x) => x.at === b.idea.at).every((x) => x.t.seq === d.seq);
    if (!first || going.length > p.pool.at_once) {
      await d.gtm.statements.became(d.seq, "started", "");
      if (going.length > p.pool.at_once) { why = "As many as may be are being worked on."; break; }
      continue;
    }
    const last = b.turns.filter((t) => t.note).at(-1);
    return [
      `Yours: ${b.idea.at}, with $${give} of agents' work for this turn. “${b.idea.name}”: ${b.idea.says}`,
      `Why this one: ${p.split.next.why}`,
      `What it has to show: ${b.judged?.says ?? ""}`,
      `It may also use ${leftWords(b.share.left)}.`,
      ...(last ? [`Left by ${last.by}: ${last.note}`] : []),
      `Do what gets it closest to what it has to show for the least. Put ${b.idea.at} in \`for\` (or \`on\`) when you ask for anything, in \`about\` for people you find, and ${refOfBet(b.idea)} as the \`ref\` of a result. A page that backs it, or goes against it, counts only once you want \`evidence\` on it with \`way\` (for or against), \`says\`, \`url\` and \`words\` quoted from it: one you only saw doesn't. Then want \`end-turn\` on it with what it cost and what the next one should know.`,
    ].join("\n");
  }
  throw new GtmError(`There's no turn to take: ${why || "nobody has given this goal anything to work with. The person does that with `give-resources`."}`, 404, "not_found");
};
export const PORTFOLIO_ACTS: Record<string, Act> = {
  "set-terms": {
    label: "Say what it has to show",
    input: TermsIn,
    where: "an idea",
    needs: "nothing",
    then: "It gets more to work with each time it shows one of these, and nothing more once its day passes or something that ends it happens. Whether it did is worked out from the numbers.",
    undo: "Say them again. Once it has begun, only the person can.",
    shows: (i) => termsWords(TermsIn.parse(i)),
    async check(i, d) {
      const x = await ideaOn(d);
      if (x.away) throw new GtmError("It was put away. Bring it back first.", 409, "invalid");
      if ((TermsIn.parse(i).steps[0]?.by ?? "") < localDay()) throw new GtmError("Its first day has passed already.", 400, "invalid");
      if (d.person) return;
      const { terms, turns } = read(await said(d.gtm, d.space, null));
      // Moving the line once it's running is how anything passes.
      if (terms.has(x.at) && (x.tried !== null || turns.has(x.at))) throw new GtmError("It has begun, so what it has to show is set. Only the person can change it now.", 403, "not_allowed");
    },
    async run(i, d) {
      const odd = await nobodyCounts(d.gtm, d.space, TermsIn.parse(i));
      const set = "Set. Whether it's met is worked out from what comes back.";
      return odd.length ? `${set} But nothing here counts ${odd.map((x) => `“${x}”`).join(" or ")} yet, so it can't be given more on that. Counted here: ${Object.entries(OWN).map(([k, v]) => `\`${k}\` (${v})`).join(", ")}, and ${OUTCOME_KINDS.slice(0, 11).join(", ")}. Set it again with one of those, unless a tool of yours will send it.` : set;
    },
  },
  "give-resources": {
    label: "Give it something to work with",
    input: PoolIn,
    where: "a goal",
    ahead: false,
    then: "The goal's ideas share it in rounds. Each starts small and equal, and gets twice as much each time it shows what it said it would. Nothing here is spent or sent by itself.",
    undo: "Give it different amounts. What's been used stays used.",
    shows: (i) => ((p) => [`Share out, until ${shortDay(p.until)}:`, ...SCARCE.map((k) => `${SCARCE_WORDS[k]}: ${k === "work" || k === "money" ? `$${p[k]}` : p[k]}`), `at most ${p.at_once} at the same time`].join("\n"))(PoolIn.parse(i)),
    async check(i, d) {
      await goalOn(d);
      if (PoolIn.parse(i).until < localDay()) throw new GtmError("That day has passed.", 400, "invalid");
    },
    async run(_, d) {
      const g = await goalOn(d);
      const terms = await termsOf(d.gtm, d.space);
      const bare = (await readThinking(d.gtm, d.space)).ideas.filter((x) => x.goal === g.at && !x.away && !terms.has(x.at)).length;
      return `It's shared out.${bare ? ` ${bare} of its ideas ${bare === 1 ? "hasn't" : "haven't"} said what ${bare === 1 ? "it has" : "they have"} to show, so ${bare === 1 ? "it gets" : "they get"} nothing until somebody does.` : ""}`;
    },
  },
  "take-turn": {
    label: "Work on what's next",
    input: TakeTurn,
    where: "a goal that was given something to work with",
    needs: "nothing",
    then: "You're given the idea that should go next, what it has to show, and what it may use. Nobody else gets it meanwhile.",
    undo: "End the turn.",
    shows: () => "Work on what's next",
    check: async (_, d) => { await goalOn(d); },
    run: (_, d) => takeRun(d),
  },
  "end-turn": {
    label: "End the turn",
    input: EndTurn,
    where: "an idea you have a turn on",
    needs: "nothing",
    then: "What it cost is taken off, and your note goes to whoever is next.",
    undo: null,
    shows: (i) => EndTurn.parse(i).note || "End the turn",
    async check(_, d) {
      const x = await ideaOn(d);
      const t = read(await said(d.gtm, d.space, null)).turns.get(x.at)?.findLast((y) => !y.ended);
      if (!t) throw new GtmError("Nobody has a turn on that.", 409, "invalid");
      if (t.key !== d.key && !d.person) throw new GtmError(`It's ${t.by}'s turn to end.`, 403, "not_allowed");
    },
    run: async (i) => ((x) => `Ended.${x.spent === undefined ? " What it cost wasn't said, so it counts as all it was given." : ""}`)(EndTurn.parse(i)),
  },
};

// ---- as the thing every client is shown

const STATE: Record<Judged["is"], State> = {
  open: { id: "open", label: "Working towards it", tone: "wait" },
  met: { id: "met", label: "Showed all of it", tone: "good" },
  late: { id: "late", label: "Ran out of time", tone: "bad" },
  stop: { id: "stop", label: "Ended by its own terms", tone: "bad" },
  blind: { id: "blind", label: "Can't be told yet", tone: "wait" },
};
export const stateOf = (b: BetRead): State => (b.judged ? (b.judged.is === "open" && b.judged.level ? { id: "earned", label: `Showed ${b.judged.level} of ${b.judged.steps.length}`, tone: "good" } : STATE[b.judged.is]) : { id: "bare", label: "Hasn't said what it has to show", tone: "quiet" });
// Changing the amounts starts from what they are.
const again = (pool: Portfolio["pool"]) => {
  const can = canDo("give-resources");
  const fields = (can.input?.properties ?? {}) as Record<string, Record<string, unknown>>;
  return { ...can, label: "Change the amounts", ...(can.input ? { input: { ...can.input, properties: Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, k in pool ? { ...f, default: pool[k as keyof typeof pool] } : f])) } } : {}) };
};
const thing = (product: string, p: Portfolio): Draft => {
  const live = p.bets.filter((b) => !b.bet.over);
  const next = p.split.next ? p.bets.find((b) => b.idea.at === p.split.next?.at) : undefined;
  return {
    at: addressOf(product, "share", String(p.goal.seq)),
    kind: "share",
    name: p.goal.says.length > 140 ? `${p.goal.says.slice(0, 139)}…` : p.goal.says,
    says: `${live.length} of ${p.bets.length} going. ${next ? `Next: ${next.idea.name}. ${p.split.next?.why ?? ""}` : p.split.why}`,
    state: next ? { id: "ready", label: "Ready for an agent", tone: "good" } : { id: "idle", label: "Nothing to take now", tone: "quiet" },
    more: p.bets.map((b) => `${b.idea.name} (${stateOf(b).label}): used ${SCARCE.map((k) => amountWords(k, b.bet.used[k])).join(", ")}. ${b.bet.over ?? b.judged?.says ?? ""} [${b.idea.at}]`),
    values: [...SCARCE.map((k) => ({ id: k, label: `Left: ${SCARCE_WORDS[k]}`, value: p.split.left[k], ...(k === "work" || k === "money" ? { unit: "$" } : {}) })), { id: "until", label: "Last day", value: p.pool.until }],
    links: [{ as: "for", to: p.goal.at, name: p.goal.says.slice(0, 120) }],
    data: {
      pool: p.pool,
      left: p.split.left,
      next: p.split.next,
      why: p.split.why,
      bets: p.bets.map((b) => ({ at: b.idea.at, name: b.idea.name, state: stateOf(b), over: b.bet.over, used: b.bet.used, may: b.share.may, left: b.share.left, no: b.share.no, busy: b.turns.find((t) => !t.ended && t.until > Date.now())?.by ?? null, turns: b.bet.turns, judged: b.judged && { level: b.judged.level, says: b.judged.says, far: b.judged.far, steps: b.judged.steps.map((s) => ({ by: s.by, met: s.met, tests: s.tests.map((x) => ({ says: x.says, met: x.met, far: x.far })) })), stop: b.judged.stop.map((x) => ({ says: x.says, met: x.met })) }, terms: b.terms && { by: b.terms.by, late: b.terms.late } })),
    },
    can: [again(p.pool), canDo("take-turn")],
  };
};
export const SHARES: Kind = {
  id: "share",
  one: "What a goal shares out",
  many: "Who gets what",
  says: "What a goal was given to work with, and how its ideas share it: what each has shown, used and may still use, and which is next.",
  list: async (c: Ctx) => (await readPortfolios(c.gtm, c.product)).map((p) => thing(c.product, p)),
};
